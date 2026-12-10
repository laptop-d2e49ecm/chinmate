import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { BookingStatus, evaluateCancelPolicy } from "@/domain/booking";
import {
  BookingHttpError,
  createBookingRequest,
} from "@/lib/booking-service";
import { notifyOpsNewBooking } from "@/lib/notify";
import {
  buildUncertainCancelPolicyPreview,
  isPlainObject,
  serializeBookingForRole,
} from "@/lib/booking-api-serializer";

const FORBIDDEN_BOOKING_CREATE_KEYS = new Set([
  "id",
  "bookingCode",
  "travelerId",
  "userId",
  "role",
  "actorId",
  "actorRole",
  "totalCny",
  "depositCny",
  "balanceCny",
  "paidAmountCny",
  "paidAmountBackfillUncertain",
  "refundAmountCny",
  "refundAmount",
  "status",
  "escrowStatus",
  "disputeReason",
  "disputeOutcome",
  "disputeResolutionNote",
  "disputeResolvedBy",
  "disputeResolvedAt",
  "cancelRequestStatus",
  "cancelRequestReason",
  "cancelRequestedAt",
  "cancelReviewedBy",
  "cancelReviewedAt",
  "cancelReviewNote",
  "reassignmentRequired",
  "settledBy",
  "settledAt",
  "settlementNote",
  "reconciledBy",
  "reconciledAt",
  "reconciliationNote",
  "idempotencyKey",
  "meetingPointEn",
  "meetingPointZh",
  "driverNoteZh",
  "createdAt",
  "updatedAt",
]);

const createBookingSchema = z
  .object({
    hostId: z.string().trim().min(1).max(128),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    durationHours: z.number().int().min(2).max(10),
    guests: z.number().int().min(1).max(10),
    displayCurrency: z.string().trim().min(1).max(10).optional(),
    notes: z.string().max(1000).optional(),
  })
  .strict();

const ALLOWED_ROLES = new Set(["TRAVELER", "HOST", "ADMIN"]);

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  }
  if (!ALLOWED_ROLES.has(user.role)) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  let where: { travelerId?: string; hostId?: string } | undefined;
  if (user.role === "TRAVELER") {
    where = { travelerId: user.id };
  } else if (user.role === "HOST") {
    const profile = await prisma.hostProfile.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!profile) {
      return NextResponse.json({ bookings: [] });
    }
    where = { hostId: profile.id };
  } else if (user.role === "ADMIN") {
    where = {};
  } else {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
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
    ...serializeBookingForRole(
      b as unknown as Record<string, unknown>,
      user.role
    ),
    cancelPolicy: b.paidAmountBackfillUncertain
      ? buildUncertainCancelPolicyPreview()
      : evaluateCancelPolicy({
          status: b.status as BookingStatus,
          totalCny: b.totalCny,
          depositCny: b.depositCny,
          balanceCny: b.balanceCny,
          paidAmountCny: b.paidAmountCny,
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
  if (user.role !== "TRAVELER") {
    return NextResponse.json(
      { error: "Only traveler accounts can submit booking requests." },
      { status: 403 }
    );
  }

  const rawIdempotencyKey = req.headers.get("idempotency-key");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }
  if (!isPlainObject(body)) {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const forbiddenFound = Object.keys(body).filter((k) =>
    FORBIDDEN_BOOKING_CREATE_KEYS.has(k)
  );
  if (forbiddenFound.length > 0) {
    return NextResponse.json(
      {
        error: `Client cannot specify server-controlled fields: ${forbiddenFound.join(", ")}`,
        code: "FORBIDDEN_CLIENT_FIELDS",
      },
      { status: 400 }
    );
  }

  const parsed = createBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid booking fields.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const result = await createBookingRequest(prisma, {
      travelerId: user.id,
      idempotencyKey: rawIdempotencyKey,
      input: parsed.data,
    });

    const serializedBooking = serializeBookingForRole(
      result.booking as unknown as Record<string, unknown>,
      user.role
    );

    if (result.replayed) {
      return NextResponse.json(
        { booking: serializedBooking, replayed: true },
        { status: 200, headers: { "X-Idempotent-Replay": "true" } }
      );
    }

    await notifyOpsNewBooking({
      bookingCode: result.booking.bookingCode,
      travelerName: user.preferredName,
      travelerEmail: user.email,
      hostName: result.booking.host.displayName,
      cityName: result.booking.host.city.nameZh,
      date: result.booking.date,
      startTime: result.booking.startTime,
      durationHours: result.booking.durationHours,
      guests: result.booking.guests,
      totalCny: result.booking.totalCny,
      depositCny: result.booking.depositCny,
      notes: result.booking.notes,
    });

    return NextResponse.json(
      { booking: serializedBooking, replayed: false },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof BookingHttpError) {
      return NextResponse.json(
        { error: err.message, ...(err.code ? { code: err.code } : {}) },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to submit booking request." },
      { status: 500 }
    );
  }
}
