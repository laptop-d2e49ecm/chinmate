import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  BookingStatus,
  evaluateCancelPolicy,
  generateBookingCode,
  hasSlotConflict,
  splitDepositAndBalance,
} from "@/domain/booking";
import { normalizeCurrency } from "@/domain/currency";
import { notifyOpsNewBooking } from "@/lib/notify";

const createBookingSchema = z.object({
  hostId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  durationHours: z.number().int().min(2).max(10),
  guests: z.number().int().min(1).max(10),
  displayCurrency: z.string().optional(),
  notes: z.string().max(1000).optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  }

  let where = {};
  if (user.role === "TRAVELER") {
    where = { travelerId: user.id };
  } else if (user.role === "HOST") {
    const profile = await prisma.hostProfile.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    where = profile ? { hostId: profile.id } : { id: "__none__" };
  }

  const bookings = await prisma.bookingRequest.findMany({
    where,
    include: {
      host: { include: { city: true } },
      traveler: { select: { id: true, preferredName: true, email: true } },
      messages: {
        include: { sender: { select: { preferredName: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const enriched = bookings.map((b) => ({
    ...b,
    cancelPolicy: evaluateCancelPolicy({
      status: b.status as BookingStatus,
      totalCny: b.totalCny,
      depositCny: b.depositCny,
      serviceDate: b.date,
      startTime: b.startTime,
    }),
  }));

  return NextResponse.json({ bookings: enriched });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Please log in before submitting a booking request." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const parsed = createBookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid booking fields.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const host = await prisma.hostProfile.findUnique({
      where: { id: parsed.data.hostId },
      include: {
        bookings: {
          where: {
            date: parsed.data.date,
            status: {
              in: ["SUBMITTED", "CONFIRMED", "DEPOSIT_PAID", "BALANCE_PAID"],
            },
          },
          select: { date: true, startTime: true, durationHours: true, status: true },
        },
      },
    });

    if (!host || host.status !== "APPROVED") {
      return NextResponse.json(
        { error: "Selected Host is currently unavailable." },
        { status: 404 }
      );
    }

    if (
      parsed.data.durationHours < host.minHours ||
      parsed.data.durationHours > host.maxHours
    ) {
      return NextResponse.json(
        {
          error: `Duration must be between ${host.minHours} and ${host.maxHours} hours for this Host.`,
        },
        { status: 400 }
      );
    }

    if (parsed.data.guests > host.maxGuests) {
      return NextResponse.json(
        { error: `This Host accepts up to ${host.maxGuests} travelers.` },
        { status: 400 }
      );
    }

    if (
      hasSlotConflict(host.bookings, {
        date: parsed.data.date,
        startTime: parsed.data.startTime,
        durationHours: parsed.data.durationHours,
      })
    ) {
      return NextResponse.json(
        {
          error:
            "This time slot overlaps an existing booking request. Please pick another start time or date.",
          code: "SLOT_CONFLICT",
        },
        { status: 409 }
      );
    }

    const totalCny = host.hourlyRateCny * parsed.data.durationHours;
    const { depositCny, balanceCny } = splitDepositAndBalance(totalCny, 0.3);

    const booking = await prisma.bookingRequest.create({
      data: {
        bookingCode: generateBookingCode(),
        travelerId: user.id,
        hostId: host.id,
        date: parsed.data.date,
        startTime: parsed.data.startTime,
        durationHours: parsed.data.durationHours,
        guests: parsed.data.guests,
        totalCny,
        depositCny,
        balanceCny,
        displayCurrency: normalizeCurrency(parsed.data.displayCurrency),
        notes: (parsed.data.notes || "").trim(),
        status: "SUBMITTED",
        escrowStatus: "NONE",
      },
      include: {
        host: { include: { city: true } },
      },
    });

    await notifyOpsNewBooking({
      bookingCode: booking.bookingCode,
      travelerName: user.preferredName,
      travelerEmail: user.email,
      hostName: booking.host.displayName,
      cityName: booking.host.city.nameZh,
      date: booking.date,
      startTime: booking.startTime,
      durationHours: booking.durationHours,
      guests: booking.guests,
      totalCny: booking.totalCny,
      depositCny: booking.depositCny,
      notes: booking.notes,
    });

    return NextResponse.json({ booking }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Unable to submit booking request." },
      { status: 500 }
    );
  }
}
