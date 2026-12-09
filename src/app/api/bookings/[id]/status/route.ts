import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  BookingStatus,
  buildDefaultTaxiCard,
  canTransitionBooking,
  evaluateCancelPolicy,
  isValidBookingStatus,
} from "@/domain/booking";

const patchSchema = z.object({
  nextStatus: z.string(),
  disputeReason: z.string().max(500).optional(),
  refundPercent: z.number().int().min(0).max(100).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success || !isValidBookingStatus(parsed.data.nextStatus)) {
    return NextResponse.json({ error: "Invalid target status." }, { status: 400 });
  }

  const booking = await prisma.bookingRequest.findUnique({
    where: { id },
    include: { host: { include: { city: true } } },
  });
  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  const nextStatus = parsed.data.nextStatus as BookingStatus;
  const currentStatus = booking.status as BookingStatus;

  // Role-based authorization for v1.2 3-sided platform
  if (user.role === "TRAVELER") {
    if (booking.travelerId !== user.id) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    const travelerAllowed: BookingStatus[] = [
      "DEPOSIT_PAID",
      "BALANCE_PAID",
      "COMPLETED",
      "DISPUTED",
      "CANCELLED",
      "REFUNDED",
    ];
    if (!travelerAllowed.includes(nextStatus)) {
      return NextResponse.json(
        { error: "Traveler cannot perform this state transition." },
        { status: 403 }
      );
    }
  } else if (user.role === "HOST") {
    if (booking.host.userId !== user.id) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    const hostAllowed: BookingStatus[] = ["CONFIRMED", "CANCELLED"];
    if (!hostAllowed.includes(nextStatus)) {
      return NextResponse.json(
        { error: "Host can only accept (CONFIRMED) or decline (CANCELLED) incoming requests." },
        { status: 403 }
      );
    }
  }

  if (!canTransitionBooking(currentStatus, nextStatus)) {
    return NextResponse.json(
      { error: `Illegal state transition: ${currentStatus} -> ${nextStatus}` },
      { status: 409 }
    );
  }

  // Compute escrow & delivery side effects cleanly
  const updateData: Record<string, unknown> = { status: nextStatus };
  let cancelPolicy = undefined;

  if (nextStatus === "DEPOSIT_PAID") {
    const taxi = buildDefaultTaxiCard(booking.host.city.slug);
    updateData.escrowStatus = "DEPOSIT_HELD";
    updateData.meetingPointEn = taxi.meetingPointEn;
    updateData.meetingPointZh = taxi.meetingPointZh;
    updateData.driverNoteZh = taxi.driverNoteZh;
  } else if (nextStatus === "BALANCE_PAID") {
    updateData.escrowStatus = "FULL_HELD";
  } else if (nextStatus === "DISPUTED") {
    updateData.escrowStatus = "DISPUTED_FROZEN";
    updateData.disputeReason =
      parsed.data.disputeReason?.trim() || "Service quality dispute opened within 24h window.";
  } else if (nextStatus === "COMPLETED") {
    updateData.escrowStatus = "RELEASED_TO_HOST";
  } else if (nextStatus === "CANCELLED" || nextStatus === "REFUNDED") {
    cancelPolicy = evaluateCancelPolicy({
      status: currentStatus,
      totalCny: booking.totalCny,
      depositCny: booking.depositCny,
      serviceDate: booking.date,
      startTime: booking.startTime,
    });

    if (currentStatus === "DISPUTED" && user.role === "ADMIN") {
      const pct = parsed.data.refundPercent ?? 50;
      updateData.escrowStatus = "REFUNDED";
      updateData.refundAmountCny = Math.round((booking.totalCny * pct) / 100);
    } else if (nextStatus === "REFUNDED") {
      updateData.escrowStatus = "REFUNDED";
      updateData.refundAmountCny =
        cancelPolicy.refundAmountCny > 0
          ? cancelPolicy.refundAmountCny
          : booking.depositCny;
    } else {
      updateData.escrowStatus =
        currentStatus === "DEPOSIT_PAID" ? "RELEASED_TO_HOST" : "NONE";
      updateData.refundAmountCny = 0;
    }
  }

  const updated = await prisma.bookingRequest.update({
    where: { id },
    data: updateData,
  });

  return NextResponse.json({ booking: updated, cancelPolicy });
}
