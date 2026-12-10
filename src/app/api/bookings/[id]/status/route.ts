import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { isDemoPaymentsEnabled } from "@/lib/runtime-mode";
import {
  BookingStatus,
  BookingStatusAction,
  isValidBookingStatus,
  isValidBookingStatusAction,
  PG_INT4_MAX,
  validateIdempotencyKey,
} from "@/domain/booking";
import {
  ActorRole,
  BookingStatusHttpError,
  StatusActionPayload,
  transitionBookingStatus,
} from "@/lib/booking-status-service";
import {
  isPlainObject,
  isValidBookingIdParam,
  serializeAuditEventsForRole,
  serializeBookingForRole,
} from "@/lib/booking-api-serializer";

const ALLOWED_ROLES: ReadonlySet<string> = new Set([
  "TRAVELER",
  "HOST",
  "ADMIN",
]);

const SIMULATED_PAYMENT_ACTIONS: ReadonlySet<BookingStatusAction> = new Set([
  "TRAVELER_SIMULATE_DEPOSIT_PAYMENT",
  "TRAVELER_SIMULATE_BALANCE_PAYMENT",
]);

const FORBIDDEN_CLIENT_KEYS = new Set([
  "totalCny",
  "depositCny",
  "balanceCny",
  "paidAmountCny",
  "refundAmountCny",
  "refundAmount",
  "escrowStatus",
  "disputeOutcome",
  "cancelRequestStatus",
  "paidAmountBackfillUncertain",
  "settledBy",
  "settledAt",
  "status",
  "reconciledBy",
  "reconciledAt",
  "disputeResolvedBy",
  "disputeResolvedAt",
  "cancelReviewedBy",
  "cancelReviewedAt",
  "cancelRequestedAt",
  "travelerId",
  "hostId",
  "userId",
  "actorId",
  "actorRole",
  "role",
  "bookingId",
  "bookingCode",
  "idempotencyKey",
  "operationId",
  "replayed",
]);

const TRAVELER_EXPLICIT_ACTIONS: ReadonlySet<BookingStatusAction> = new Set([
  "TRAVELER_SIMULATE_DEPOSIT_PAYMENT",
  "TRAVELER_SIMULATE_BALANCE_PAYMENT",
  "TRAVELER_CANCEL",
  "TRAVELER_CONFIRM_COMPLETION",
  "TRAVELER_OPEN_DISPUTE",
]);

const HOST_EXPLICIT_ACTIONS: ReadonlySet<BookingStatusAction> = new Set([
  "HOST_ACCEPT",
  "HOST_CANCEL_UNPAID",
  "HOST_REQUEST_CANCEL",
]);

const ADMIN_EXPLICIT_ACTIONS: ReadonlySet<BookingStatusAction> = new Set([
  "ADMIN_APPROVE_HOST_CANCEL",
  "ADMIN_REJECT_HOST_CANCEL",
  "ADMIN_RESOLVE_DISPUTE",
  "ADMIN_CONFIRM_SETTLEMENT",
  "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
]);

const ACTION_SCHEMAS: Record<BookingStatusAction, z.ZodTypeAny> = {
  HOST_ACCEPT: z.object({ action: z.literal("HOST_ACCEPT") }).strict(),
  HOST_CANCEL_UNPAID: z
    .object({ action: z.literal("HOST_CANCEL_UNPAID") })
    .strict(),
  HOST_REQUEST_CANCEL: z
    .object({
      action: z.literal("HOST_REQUEST_CANCEL"),
      cancelRequestReason: z.string().trim().min(1).max(500),
    })
    .strict(),
  ADMIN_APPROVE_HOST_CANCEL: z
    .object({
      action: z.literal("ADMIN_APPROVE_HOST_CANCEL"),
      reviewNote: z.string().trim().min(1).max(500),
      reassignmentRequired: z.boolean().optional(),
    })
    .strict(),
  ADMIN_REJECT_HOST_CANCEL: z
    .object({
      action: z.literal("ADMIN_REJECT_HOST_CANCEL"),
      reviewNote: z.string().trim().min(1).max(500),
    })
    .strict(),
  TRAVELER_SIMULATE_DEPOSIT_PAYMENT: z
    .object({ action: z.literal("TRAVELER_SIMULATE_DEPOSIT_PAYMENT") })
    .strict(),
  TRAVELER_SIMULATE_BALANCE_PAYMENT: z
    .object({ action: z.literal("TRAVELER_SIMULATE_BALANCE_PAYMENT") })
    .strict(),
  TRAVELER_CANCEL: z.object({ action: z.literal("TRAVELER_CANCEL") }).strict(),
  TRAVELER_CONFIRM_COMPLETION: z
    .object({ action: z.literal("TRAVELER_CONFIRM_COMPLETION") })
    .strict(),
  TRAVELER_OPEN_DISPUTE: z
    .object({
      action: z.literal("TRAVELER_OPEN_DISPUTE"),
      disputeReason: z.string().trim().min(1).max(500).optional(),
    })
    .strict(),
  ADMIN_RESOLVE_DISPUTE: z
    .object({
      action: z.literal("ADMIN_RESOLVE_DISPUTE"),
      refundPercent: z.number().int().min(0).max(100),
      resolutionNote: z.string().trim().min(1).max(500),
    })
    .strict(),
  ADMIN_CONFIRM_SETTLEMENT: z
    .object({
      action: z.literal("ADMIN_CONFIRM_SETTLEMENT"),
      settlementNote: z.string().trim().min(1).max(500),
    })
    .strict(),
  ADMIN_RECONCILE_HISTORICAL_PAYMENT: z
    .object({
      action: z.literal("ADMIN_RECONCILE_HISTORICAL_PAYMENT"),
      verifiedPaidAmountCny: z.number().int().min(0).max(PG_INT4_MAX),
      reconciliationNote: z.string().trim().min(1).max(500),
    })
    .strict(),
};

const LEGACY_BASE_SCHEMA = z
  .object({
    nextStatus: z.string(),
  })
  .strict();

const LEGACY_DISPUTE_SCHEMA = z
  .object({
    nextStatus: z.string(),
    disputeReason: z.string().trim().min(1).max(500).optional(),
  })
  .strict();

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  // Step 1: Authentication check (401)
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!isValidBookingIdParam(id)) {
    return NextResponse.json(
      { error: "Invalid booking ID.", code: "INVALID_BOOKING_ID" },
      { status: 400 }
    );
  }

  // Step 2: Minimal JSON parse & intent identification (400)
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 }
    );
  }
  if (!isPlainObject(rawBody)) {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const hasAction = "action" in rawBody && rawBody.action !== undefined;
  const hasNextStatus =
    "nextStatus" in rawBody && rawBody.nextStatus !== undefined;

  if (hasAction && hasNextStatus) {
    return NextResponse.json(
      {
        error: "Provide either 'action' or legacy 'nextStatus', not both.",
        code: "AMBIGUOUS_STATUS_REQUEST",
      },
      { status: 400 }
    );
  }
  if (!hasAction && !hasNextStatus) {
    return NextResponse.json(
      {
        error: "A valid business 'action' is required.",
        code: "MISSING_ACTION",
      },
      { status: 400 }
    );
  }

  let explicitAction: BookingStatusAction | null = null;
  let legacyNextStatus: BookingStatus | null = null;

  if (hasAction) {
    if (
      typeof rawBody.action !== "string" ||
      !isValidBookingStatusAction(rawBody.action)
    ) {
      return NextResponse.json(
        { error: "Invalid target action.", code: "INVALID_ACTION" },
        { status: 400 }
      );
    }
    explicitAction = rawBody.action;
  } else {
    if (
      typeof rawBody.nextStatus !== "string" ||
      !isValidBookingStatus(rawBody.nextStatus)
    ) {
      return NextResponse.json(
        { error: "Invalid target status." },
        { status: 400 }
      );
    }
    legacyNextStatus = rawBody.nextStatus;
  }

  const isSimulatedPaymentIntent =
    (explicitAction !== null &&
      SIMULATED_PAYMENT_ACTIONS.has(explicitAction)) ||
    legacyNextStatus === "DEPOSIT_PAID" ||
    legacyNextStatus === "BALANCE_PAID";

  // Step 3: Booking existence (404), role whitelist & object ownership (403)
  if (!ALLOWED_ROLES.has(user.role)) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const bookingMeta = await prisma.bookingRequest.findUnique({
    where: { id },
    include: { host: { include: { city: true } } },
  });
  if (!bookingMeta) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  if (user.role === "TRAVELER") {
    if (bookingMeta.travelerId !== user.id) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    if (explicitAction && !TRAVELER_EXPLICIT_ACTIONS.has(explicitAction)) {
      return NextResponse.json(
        { error: "Traveler cannot perform this business action." },
        { status: 403 }
      );
    }
    if (
      legacyNextStatus &&
      ![
        "DEPOSIT_PAID",
        "BALANCE_PAID",
        "COMPLETED",
        "DISPUTED",
        "CANCELLED",
        "REFUNDED",
      ].includes(legacyNextStatus)
    ) {
      return NextResponse.json(
        { error: "Traveler cannot perform this state transition." },
        { status: 403 }
      );
    }
  } else if (user.role === "HOST") {
    if (bookingMeta.host.userId !== user.id) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    if (explicitAction && !HOST_EXPLICIT_ACTIONS.has(explicitAction)) {
      return NextResponse.json(
        { error: "Host cannot perform this business action." },
        { status: 403 }
      );
    }
    if (
      legacyNextStatus &&
      !["CONFIRMED", "CANCELLED"].includes(legacyNextStatus)
    ) {
      return NextResponse.json(
        {
          error:
            "Host can only accept (CONFIRMED) or cancel unpaid bookings.",
        },
        { status: 403 }
      );
    }
  } else if (user.role === "ADMIN") {
    // Allow simulated payment intent to hit Step 4 PAYMENT_FORGERY_BLOCKED in prod
    if (
      explicitAction &&
      !ADMIN_EXPLICIT_ACTIONS.has(explicitAction) &&
      !isSimulatedPaymentIntent
    ) {
      return NextResponse.json(
        { error: "Admin cannot perform this traveler/host business action." },
        { status: 403 }
      );
    }
  }

  // Step 4: Batch 1 Production Simulated Payment Guard (prioritized before full Zod & Idempotency-Key)
  if (isSimulatedPaymentIntent && !isDemoPaymentsEnabled()) {
    return NextResponse.json(
      {
        error:
          "Direct payment status updates are disabled in this environment. Verified payment gateway integration is required.",
        code: "PAYMENT_FORGERY_BLOCKED",
      },
      { status: 403 }
    );
  }
  if (isSimulatedPaymentIntent && user.role !== "TRAVELER") {
    return NextResponse.json(
      { error: "Only the booking traveler can trigger simulated payments." },
      { status: 403 }
    );
  }

  // Step 5: Forbidden client fields interception + action-level strict Zod + legacy nextStatus boundary
  const presentKeys = Object.keys(rawBody);
  const forbiddenFound = presentKeys.filter(
    (k) =>
      FORBIDDEN_CLIENT_KEYS.has(k) ||
      (explicitAction === "ADMIN_APPROVE_HOST_CANCEL" && k === "refundPercent")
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

  let resolvedAction: BookingStatusAction;
  let actionPayload: StatusActionPayload = {};

  if (explicitAction) {
    const schema = ACTION_SCHEMAS[explicitAction];
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid action parameters.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }
    resolvedAction = explicitAction;
    const data = parsed.data as Record<string, unknown>;
    actionPayload = {
      disputeReason: data.disputeReason as string | undefined,
      cancelRequestReason: data.cancelRequestReason as string | undefined,
      refundPercent: data.refundPercent as number | undefined,
      resolutionNote: data.resolutionNote as string | undefined,
      reviewNote: data.reviewNote as string | undefined,
      reassignmentRequired: data.reassignmentRequired as boolean | undefined,
      settlementNote: data.settlementNote as string | undefined,
      verifiedPaidAmountCny: data.verifiedPaidAmountCny as number | undefined,
      reconciliationNote: data.reconciliationNote as string | undefined,
    };
  } else {
    // Restricted legacy nextStatus boundary
    const paidAmount = bookingMeta.paidAmountCny ?? 0;
    const isUnpaidBooking =
      (bookingMeta.status === "SUBMITTED" ||
        bookingMeta.status === "CONFIRMED") &&
      bookingMeta.escrowStatus === "NONE" &&
      paidAmount === 0 &&
      !bookingMeta.paidAmountBackfillUncertain;

    if (user.role === "HOST" && legacyNextStatus === "CANCELLED") {
      if (!isUnpaidBooking) {
        return NextResponse.json(
          {
            error:
              "Host cannot directly cancel a paid booking. Submit action 'HOST_REQUEST_CANCEL' for Admin review.",
            code: "HOST_DIRECT_CANCEL_PAID_FORBIDDEN",
          },
          { status: 403 }
        );
      }
      resolvedAction = "HOST_CANCEL_UNPAID";
    } else if (user.role === "HOST" && legacyNextStatus === "CONFIRMED") {
      resolvedAction = "HOST_ACCEPT";
    } else if (
      user.role === "TRAVELER" &&
      legacyNextStatus === "DEPOSIT_PAID"
    ) {
      resolvedAction = "TRAVELER_SIMULATE_DEPOSIT_PAYMENT";
    } else if (
      user.role === "TRAVELER" &&
      legacyNextStatus === "BALANCE_PAID"
    ) {
      resolvedAction = "TRAVELER_SIMULATE_BALANCE_PAYMENT";
    } else if (user.role === "TRAVELER" && legacyNextStatus === "DISPUTED") {
      resolvedAction = "TRAVELER_OPEN_DISPUTE";
    } else if (
      user.role === "TRAVELER" &&
      legacyNextStatus === "COMPLETED" &&
      bookingMeta.status === "BALANCE_PAID"
    ) {
      resolvedAction = "TRAVELER_CONFIRM_COMPLETION";
    } else if (
      user.role === "TRAVELER" &&
      legacyNextStatus === "CANCELLED" &&
      isUnpaidBooking
    ) {
      resolvedAction = "TRAVELER_CANCEL";
    } else {
      return NextResponse.json(
        {
          error:
            "Legacy nextStatus cannot be used for paid cancellations, refunds, dispute arbitration, or settlements. Use an explicit business 'action'.",
          code: "LEGACY_STATUS_TRANSITION_REJECTED",
        },
        { status: 400 }
      );
    }

    const legacySchema =
      resolvedAction === "TRAVELER_OPEN_DISPUTE"
        ? LEGACY_DISPUTE_SCHEMA
        : LEGACY_BASE_SCHEMA;
    const legacyParsed = legacySchema.safeParse(rawBody);
    if (!legacyParsed.success) {
      return NextResponse.json(
        {
          error: "Invalid legacy request fields.",
          details: legacyParsed.error.flatten(),
        },
        { status: 400 }
      );
    }
    if (
      resolvedAction === "TRAVELER_OPEN_DISPUTE" &&
      "disputeReason" in legacyParsed.data &&
      typeof legacyParsed.data.disputeReason === "string" &&
      legacyParsed.data.disputeReason.length > 0
    ) {
      actionPayload.disputeReason = legacyParsed.data.disputeReason;
    }
  }

  // Step 6: Unified mandatory Idempotency-Key check
  const rawIdempotencyKey = req.headers.get("idempotency-key");
  if (!validateIdempotencyKey(rawIdempotencyKey)) {
    return NextResponse.json(
      {
        error:
          "A valid Idempotency-Key header (16-128 chars, A-Z/a-z/0-9/_/-) is required for all status mutations.",
        code: "INVALID_IDEMPOTENCY_KEY",
      },
      { status: 400 }
    );
  }

  // Step 7: Execute controlled row-locked transactional state transition
  try {
    const result = await transitionBookingStatus(prisma, {
      bookingId: id,
      actor: { id: user.id, role: user.role as ActorRole },
      action: resolvedAction,
      idempotencyKey: rawIdempotencyKey,
      payload: actionPayload,
    });

    const sanitizedBody = {
      ...result.body,
      booking: serializeBookingForRole(result.body.booking, user.role),
      auditEvents: serializeAuditEventsForRole(
        result.body.auditEvents,
        user.role
      ),
    };

    return NextResponse.json(sanitizedBody, {
      status: result.status,
      headers: result.replayed ? { "X-Idempotent-Replay": "true" } : undefined,
    });
  } catch (err) {
    if (err instanceof BookingStatusHttpError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to process booking status action." },
      { status: 500 }
    );
  }
}
