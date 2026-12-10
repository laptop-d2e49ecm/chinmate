import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  BookingStatus,
  BookingStatusAction,
  buildDefaultTaxiCard,
  calculatePartialRefundCny,
  CancelPolicyResult,
  evaluateCancelPolicy,
  isValidPgInt,
  PG_INT4_MAX,
  validateIdempotencyKey,
} from "@/domain/booking";
import { isPrismaUniqueError } from "@/lib/booking-service";

export type ActorRole = "TRAVELER" | "HOST" | "ADMIN";

export interface BookingActor {
  id: string;
  role: ActorRole;
}

export interface StatusActionPayload {
  disputeReason?: string;
  cancelRequestReason?: string;
  refundPercent?: number;
  resolutionNote?: string;
  reviewNote?: string;
  reassignmentRequired?: boolean;
  settlementNote?: string;
  verifiedPaidAmountCny?: number;
  reconciliationNote?: string;
}

export interface FundsNotice {
  isSimulated: true;
  paidAmountCny: number;
  refundAmountCny: number;
  remainingAmountCny: number;
  message: string;
}

export interface AuditEventDraft {
  eventType: string;
  dimension:
    | "FULFILLMENT"
    | "FUNDS"
    | "DISPUTE"
    | "CANCEL_REQUEST"
    | "RECONCILIATION";
  fromValue: string;
  toValue: string;
  amountCny?: number;
  isSimulatedFunds: boolean;
  note?: string;
}

export interface TransitionResponseBody {
  booking: Record<string, unknown>;
  operationId: string;
  replayed: boolean;
  cancelPolicy?: CancelPolicyResult;
  fundsNotice: FundsNotice;
  auditEvents: Array<Record<string, unknown>>;
}

export interface TransitionResult {
  status: number;
  replayed: boolean;
  body: TransitionResponseBody;
}

function buildTransitionResult(
  status: number,
  bodySnapshot: TransitionResponseBody,
  replayed: boolean
): TransitionResult {
  return {
    status,
    replayed,
    body: {
      ...bodySnapshot,
      replayed,
    },
  };
}

export class BookingStatusHttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const SIMULATED_FUNDS_DISCLAIMER =
  "Simulated server ledger record only; no real payment gateway charge, bank transfer, or third-party refund has been executed.";

function canonicalizeForHash(
  action: BookingStatusAction,
  payload: StatusActionPayload
): string {
  const normalized: Record<string, unknown> = { action };
  if (payload.disputeReason !== undefined) {
    normalized.disputeReason = payload.disputeReason.trim();
  }
  if (payload.cancelRequestReason !== undefined) {
    normalized.cancelRequestReason = payload.cancelRequestReason.trim();
  }
  if (payload.refundPercent !== undefined) {
    normalized.refundPercent = payload.refundPercent;
  }
  if (payload.resolutionNote !== undefined) {
    normalized.resolutionNote = payload.resolutionNote.trim();
  }
  if (payload.reviewNote !== undefined) {
    normalized.reviewNote = payload.reviewNote.trim();
  }
  if (payload.reassignmentRequired !== undefined) {
    normalized.reassignmentRequired = Boolean(payload.reassignmentRequired);
  }
  if (payload.settlementNote !== undefined) {
    normalized.settlementNote = payload.settlementNote.trim();
  }
  if (payload.verifiedPaidAmountCny !== undefined) {
    normalized.verifiedPaidAmountCny = payload.verifiedPaidAmountCny;
  }
  if (payload.reconciliationNote !== undefined) {
    normalized.reconciliationNote = payload.reconciliationNote.trim();
  }
  const sorted = Object.keys(normalized)
    .sort()
    .reduce<Record<string, unknown>>((acc, key) => {
      acc[key] = normalized[key];
      return acc;
    }, {});
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(sorted))
    .digest("hex");
}

function buildFundsNotice(paidAmountCny: number, refundAmountCny: number): FundsNotice {
  return {
    isSimulated: true,
    paidAmountCny,
    refundAmountCny,
    remainingAmountCny: Math.max(0, paidAmountCny - refundAmountCny),
    message: SIMULATED_FUNDS_DISCLAIMER,
  };
}

function isUnsettled(booking: {
  settledBy: string | null;
  settledAt: Date | null;
  escrowStatus: string;
}): boolean {
  return (
    booking.settledBy === null &&
    booking.settledAt === null &&
    booking.escrowStatus !== "RELEASED_TO_HOST"
  );
}

function assertAmountSplitConsistent(booking: {
  totalCny: number;
  depositCny: number;
  balanceCny: number;
  paidAmountCny: number;
  refundAmountCny: number;
}) {
  if (
    !isValidPgInt(booking.totalCny) ||
    !isValidPgInt(booking.depositCny) ||
    !isValidPgInt(booking.balanceCny) ||
    !isValidPgInt(booking.paidAmountCny) ||
    !isValidPgInt(booking.refundAmountCny) ||
    booking.totalCny !== booking.depositCny + booking.balanceCny ||
    booking.paidAmountCny > booking.totalCny ||
    booking.refundAmountCny > booking.paidAmountCny
  ) {
    throw new BookingStatusHttpError(
      409,
      "Booking amount fields are inconsistent and require manual review.",
      "BOOKING_STATE_INCONSISTENT"
    );
  }
}

function assertPositivePaymentBreakdown(booking: {
  totalCny: number;
  depositCny: number;
  balanceCny: number;
}) {
  if (
    !isValidPgInt(booking.totalCny) ||
    !isValidPgInt(booking.depositCny) ||
    !isValidPgInt(booking.balanceCny) ||
    booking.totalCny <= 0 ||
    booking.depositCny <= 0 ||
    booking.balanceCny <= 0 ||
    booking.totalCny !== booking.depositCny + booking.balanceCny
  ) {
    throw new BookingStatusHttpError(
      409,
      "Booking must have strictly positive totalCny, depositCny, and balanceCny matching totalCny = depositCny + balanceCny.",
      "BOOKING_AMOUNT_INVALID"
    );
  }
}

function isPaidActiveCombo(booking: {
  status: string;
  escrowStatus: string;
  paidAmountCny: number;
  depositCny: number;
  totalCny: number;
  refundAmountCny: number;
  disputeOutcome: string;
  settledBy: string | null;
  settledAt: Date | null;
}): boolean {
  if (
    booking.refundAmountCny !== 0 ||
    booking.disputeOutcome !== "NONE" ||
    !isUnsettled(booking)
  ) {
    return false;
  }
  const comboA =
    booking.status === "DEPOSIT_PAID" &&
    booking.escrowStatus === "DEPOSIT_HELD" &&
    booking.depositCny > 0 &&
    booking.paidAmountCny === booking.depositCny;
  const comboB =
    booking.status === "BALANCE_PAID" &&
    booking.escrowStatus === "FULL_HELD" &&
    booking.totalCny > 0 &&
    booking.paidAmountCny === booking.totalCny;
  return comboA || comboB;
}

/**
 * Validates multidimensional compatibility for ADMIN_RECONCILE_HISTORICAL_PAYMENT
 * (Batch 2 v4.4 + amendment: DISPUTED & DISPUTE_RESOLVED strictly require verifiedPaid = totalCny).
 * Never mutates status, escrowStatus, disputeOutcome, cancelRequestStatus, or refundAmountCny.
 */
function isReconciliationCompatible(
  booking: {
    status: string;
    escrowStatus: string;
    disputeOutcome: string;
    cancelRequestStatus: string;
    totalCny: number;
    depositCny: number;
    balanceCny: number;
    refundAmountCny: number;
    settledBy: string | null;
    settledAt: Date | null;
  },
  verifiedPaid: number
): boolean {
  if (
    !isValidPgInt(verifiedPaid) ||
    verifiedPaid > booking.totalCny ||
    verifiedPaid < booking.refundAmountCny ||
    booking.totalCny !== booking.depositCny + booking.balanceCny
  ) {
    return false;
  }

  const unsettledNulls =
    booking.settledBy === null && booking.settledAt === null;

  switch (booking.status) {
    case "SUBMITTED":
    case "CONFIRMED":
      return (
        booking.escrowStatus === "NONE" &&
        booking.disputeOutcome === "NONE" &&
        booking.cancelRequestStatus === "NONE" &&
        booking.refundAmountCny === 0 &&
        unsettledNulls &&
        verifiedPaid === 0
      );

    case "DEPOSIT_PAID":
      return (
        booking.escrowStatus === "DEPOSIT_HELD" &&
        booking.disputeOutcome === "NONE" &&
        ["NONE", "PENDING", "REJECTED"].includes(booking.cancelRequestStatus) &&
        booking.refundAmountCny === 0 &&
        unsettledNulls &&
        booking.depositCny > 0 &&
        booking.balanceCny > 0 &&
        verifiedPaid === booking.depositCny
      );

    case "BALANCE_PAID":
      return (
        booking.escrowStatus === "FULL_HELD" &&
        booking.disputeOutcome === "NONE" &&
        ["NONE", "PENDING", "REJECTED"].includes(booking.cancelRequestStatus) &&
        booking.refundAmountCny === 0 &&
        unsettledNulls &&
        booking.depositCny > 0 &&
        booking.balanceCny > 0 &&
        booking.totalCny > 0 &&
        verifiedPaid === booking.totalCny
      );

    case "COMPLETED":
      return (
        booking.escrowStatus === "RELEASED_TO_HOST" &&
        booking.disputeOutcome === "NONE" &&
        ["NONE", "REJECTED"].includes(booking.cancelRequestStatus) &&
        booking.refundAmountCny === 0 &&
        booking.totalCny > 0 &&
        verifiedPaid === booking.totalCny
      );

    case "DISPUTED":
      return (
        booking.escrowStatus === "DISPUTED_FROZEN" &&
        booking.disputeOutcome === "PENDING" &&
        ["NONE", "REJECTED"].includes(booking.cancelRequestStatus) &&
        booking.refundAmountCny === 0 &&
        unsettledNulls &&
        booking.totalCny > 0 &&
        verifiedPaid === booking.totalCny
      );

    case "DISPUTE_RESOLVED": {
      if (!["NONE", "REJECTED"].includes(booking.cancelRequestStatus)) {
        return false;
      }
      if (booking.totalCny <= 0 || verifiedPaid !== booking.totalCny) {
        return false;
      }
      if (booking.disputeOutcome === "REJECTED_0_PERCENT") {
        if (booking.refundAmountCny !== 0) return false;
        if (booking.escrowStatus === "PENDING_SETTLEMENT") {
          return unsettledNulls;
        }
        return booking.escrowStatus === "RELEASED_TO_HOST";
      }
      if (booking.disputeOutcome === "PARTIAL_REFUND") {
        if (
          booking.refundAmountCny <= 0 ||
          booking.refundAmountCny >= verifiedPaid
        ) {
          return false;
        }
        if (booking.escrowStatus === "PARTIALLY_REFUNDED_PENDING_SETTLEMENT") {
          return unsettledNulls;
        }
        return booking.escrowStatus === "RELEASED_TO_HOST";
      }
      if (booking.disputeOutcome === "FULL_REFUND") {
        return (
          booking.escrowStatus === "REFUNDED" &&
          booking.refundAmountCny === verifiedPaid &&
          unsettledNulls
        );
      }
      // disputeOutcome === "NONE" or "PENDING" -> cannot reconcile unknown historical ruling
      return false;
    }

    case "CANCELLED": {
      if (booking.disputeOutcome !== "NONE") return false;
      const src = booking.cancelRequestStatus;
      if (src === "PENDING") return false;

      // Source 1 & 3 (unpaid): NONE + NONE + paid=0 + refund=0
      if (
        src === "NONE" &&
        booking.escrowStatus === "NONE" &&
        booking.refundAmountCny === 0 &&
        unsettledNulls &&
        verifiedPaid === 0
      ) {
        return true;
      }

      // Source 2: Host paid cancel approved -> APPROVED + REFUNDED + refund === verifiedPaid
      if (src === "APPROVED") {
        return (
          booking.escrowStatus === "REFUNDED" &&
          booking.refundAmountCny > 0 &&
          verifiedPaid === booking.refundAmountCny &&
          (verifiedPaid === booking.depositCny ||
            verifiedPaid === booking.totalCny) &&
          unsettledNulls
        );
      }

      // Sources 3/4/5: Traveler paid cancel (NONE / REJECTED / SUPERSEDED)
      // Note: REJECTED and SUPERSEDED can NEVER match NONE + paid=0 (already excluded above)
      if (src === "NONE" || src === "REJECTED" || src === "SUPERSEDED") {
        // >= 72h full simulated refund
        if (booking.escrowStatus === "REFUNDED") {
          return (
            booking.refundAmountCny > 0 &&
            verifiedPaid === booking.refundAmountCny &&
            (verifiedPaid === booking.depositCny ||
              verifiedPaid === booking.totalCny) &&
            unsettledNulls
          );
        }
        // DEPOSIT_PAID < 72h (deposit retained)
        if (
          booking.escrowStatus === "PENDING_SETTLEMENT" ||
          booking.escrowStatus === "RELEASED_TO_HOST"
        ) {
          if (booking.escrowStatus === "PENDING_SETTLEMENT" && !unsettledNulls) {
            return false;
          }
          return (
            booking.refundAmountCny === 0 &&
            booking.depositCny > 0 &&
            verifiedPaid === booking.depositCny
          );
        }
        // BALANCE_PAID < 72h (Q1-B: balance refunded, deposit retained)
        if (booking.escrowStatus === "PARTIALLY_REFUNDED_PENDING_SETTLEMENT") {
          return (
            unsettledNulls &&
            booking.depositCny > 0 &&
            booking.balanceCny > 0 &&
            booking.refundAmountCny === booking.balanceCny &&
            verifiedPaid === booking.totalCny &&
            booking.refundAmountCny > 0 &&
            booking.refundAmountCny < verifiedPaid
          );
        }
      }
      return false;
    }

    case "REFUNDED":
      // Legacy read-only terminal status
      return (
        booking.escrowStatus === "REFUNDED" &&
        booking.cancelRequestStatus !== "PENDING" &&
        unsettledNulls &&
        booking.refundAmountCny > 0 &&
        verifiedPaid >= booking.refundAmountCny &&
        (verifiedPaid === booking.depositCny ||
          verifiedPaid === booking.totalCny)
      );

    default:
      return false;
  }
}

const OP_IDEMPOTENCY_INDEX_NAMES: ReadonlySet<string> = new Set([
  "bookingoperationidempotency_bookingid_actorid_idempotencyke_key",
  "bookingoperationidempotency_bookingid_actorid_idempotencykey_key",
]);

export function isUniqueConstraintForOperationIdempotency(err: {
  meta?: { target?: string[] | string };
}): boolean {
  const target = err.meta?.target;
  if (Array.isArray(target)) {
    const normalized = new Set(target.map((p) => String(p).toLowerCase()));
    return (
      target.length === 3 &&
      normalized.size === 3 &&
      normalized.has("bookingid") &&
      normalized.has("actorid") &&
      normalized.has("idempotencykey")
    );
  }
  if (typeof target === "string") {
    return OP_IDEMPOTENCY_INDEX_NAMES.has(target.trim().toLowerCase());
  }
  return false;
}

/**
 * Shared transactional booking status & simulated funds state machine service.
 * Enforces:
 * - PostgreSQL BookingRequest FOR UPDATE row lock
 * - Unified operation idempotency (BookingOperationIdempotency) with outside-tx P2002 recovery
 * - 12-action fail-closed guard for paidAmountBackfillUncertain=true
 * - Complete multidimensional preconditions for all 13 business actions
 * - Append-only BookingAuditEvent records linked by operationId in the same transaction
 */
export async function transitionBookingStatus(
  db: PrismaClient,
  params: {
    bookingId: string;
    actor: BookingActor;
    action: BookingStatusAction;
    idempotencyKey: string | null | undefined;
    payload?: StatusActionPayload;
    now?: Date;
  }
): Promise<TransitionResult> {
  const idempotencyKey = validateIdempotencyKey(params.idempotencyKey);
  if (!idempotencyKey) {
    throw new BookingStatusHttpError(
      400,
      "A valid Idempotency-Key header (16-128 chars, A-Z/a-z/0-9/_/-) is required.",
      "INVALID_IDEMPOTENCY_KEY"
    );
  }

  const payload = params.payload ?? {};
  const requestHash = canonicalizeForHash(params.action, payload);
  const now = params.now ?? new Date();
  if (!Number.isFinite(now.getTime())) {
    throw new BookingStatusHttpError(
      500,
      "Invalid server clock.",
      "INVALID_SERVER_CLOCK"
    );
  }

  try {
    return await db.$transaction(async (tx) => {
      // 1. Serialize concurrent mutations on this exact BookingRequest row
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "BookingRequest" WHERE "id" = ${params.bookingId} FOR UPDATE
      `;
      if (!lockedRows || lockedRows.length === 0) {
        throw new BookingStatusHttpError(
          404,
          "Booking not found.",
          "BOOKING_NOT_FOUND"
        );
      }

      // 2. Unified operation idempotency lookup inside the locked transaction
      const existingOp = await tx.bookingOperationIdempotency.findUnique({
        where: {
          bookingId_actorId_idempotencyKey: {
            bookingId: params.bookingId,
            actorId: params.actor.id,
            idempotencyKey,
          },
        },
      });

      if (existingOp) {
        if (existingOp.requestHash !== requestHash) {
          throw new BookingStatusHttpError(
            409,
            "This Idempotency-Key was already used with a different action or parameters.",
            "IDEMPOTENCY_CONFLICT"
          );
        }
        const savedBody = JSON.parse(
          existingOp.responseBody
        ) as TransitionResponseBody;
        return buildTransitionResult(existingOp.responseStatus, savedBody, true);
      }

      // 3. Load latest BookingRequest snapshot under the row lock
      const booking = await tx.bookingRequest.findUnique({
        where: { id: params.bookingId },
        include: { host: { include: { city: true } } },
      });
      if (!booking) {
        throw new BookingStatusHttpError(
          404,
          "Booking not found.",
          "BOOKING_NOT_FOUND"
        );
      }

      // Normalize defaults defensively for lightweight mock objects in unit tests
      const paidAmountCny = booking.paidAmountCny ?? 0;
      const paidAmountBackfillUncertain =
        booking.paidAmountBackfillUncertain ?? false;
      const disputeOutcome = booking.disputeOutcome ?? "NONE";
      const cancelRequestStatus = booking.cancelRequestStatus ?? "NONE";
      const settledBy = booking.settledBy ?? null;
      const settledAt = booking.settledAt ?? null;
      const settlementNote = booking.settlementNote ?? "";
      const refundAmountCny = booking.refundAmountCny ?? 0;

      const normalizedBooking = {
        ...booking,
        paidAmountCny,
        paidAmountBackfillUncertain,
        disputeOutcome,
        cancelRequestStatus,
        settledBy,
        settledAt,
        settlementNote,
        refundAmountCny,
      };

      // 4. Defense-in-depth ownership check inside transaction
      if (
        params.actor.role === "TRAVELER" &&
        normalizedBooking.travelerId !== params.actor.id
      ) {
        throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
      }
      if (
        params.actor.role === "HOST" &&
        normalizedBooking.host.userId !== params.actor.id
      ) {
        throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
      }

      // 5. Universal historical uncertainty guard: block ALL 12 normal business actions
      if (
        normalizedBooking.paidAmountBackfillUncertain &&
        params.action !== "ADMIN_RECONCILE_HISTORICAL_PAYMENT"
      ) {
        throw new BookingStatusHttpError(
          409,
          "This historical booking has an unverified paid amount and requires Admin reconciliation before any business action can proceed.",
          "HISTORICAL_PAYMENT_RECONCILIATION_REQUIRED"
        );
      }

      // 6. Universal amount split integrity guard
      assertAmountSplitConsistent(normalizedBooking);

      const updateData: Record<string, unknown> = {};
      const auditDrafts: AuditEventDraft[] = [];
      let cancelPolicy: CancelPolicyResult | undefined;

      switch (params.action) {
        case "HOST_ACCEPT": {
          if (params.actor.role !== "HOST") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          if (
            normalizedBooking.status !== "SUBMITTED" ||
            normalizedBooking.escrowStatus !== "NONE" ||
            normalizedBooking.paidAmountCny !== 0 ||
            normalizedBooking.refundAmountCny !== 0 ||
            normalizedBooking.cancelRequestStatus !== "NONE" ||
            normalizedBooking.disputeOutcome !== "NONE" ||
            !isUnsettled(normalizedBooking)
          ) {
            throw new BookingStatusHttpError(
              409,
              "Booking cannot be accepted in its current multidimensional state.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }
          updateData.status = "CONFIRMED";
          auditDrafts.push({
            eventType: "HOST_ACCEPTED",
            dimension: "FULFILLMENT",
            fromValue: "SUBMITTED",
            toValue: "CONFIRMED",
            isSimulatedFunds: false,
          });
          break;
        }

        case "HOST_CANCEL_UNPAID": {
          if (params.actor.role !== "HOST") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          if (
            normalizedBooking.status === "DEPOSIT_PAID" ||
            normalizedBooking.status === "BALANCE_PAID" ||
            normalizedBooking.paidAmountCny > 0
          ) {
            throw new BookingStatusHttpError(
              403,
              "Host cannot directly cancel a paid booking. Submit a cancel request for Admin review instead.",
              "HOST_DIRECT_CANCEL_PAID_FORBIDDEN"
            );
          }
          if (
            (normalizedBooking.status !== "SUBMITTED" &&
              normalizedBooking.status !== "CONFIRMED") ||
            normalizedBooking.escrowStatus !== "NONE" ||
            normalizedBooking.paidAmountCny !== 0 ||
            normalizedBooking.refundAmountCny !== 0 ||
            normalizedBooking.cancelRequestStatus !== "NONE" ||
            normalizedBooking.disputeOutcome !== "NONE" ||
            !isUnsettled(normalizedBooking)
          ) {
            throw new BookingStatusHttpError(
              409,
              "Booking is not in a consistent unpaid cancellable state.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }
          updateData.status = "CANCELLED";
          updateData.escrowStatus = "NONE";
          updateData.refundAmountCny = 0;
          auditDrafts.push({
            eventType: "HOST_CANCELLED_UNPAID",
            dimension: "FULFILLMENT",
            fromValue: normalizedBooking.status,
            toValue: "CANCELLED",
            isSimulatedFunds: false,
          });
          break;
        }

        case "HOST_REQUEST_CANCEL": {
          if (params.actor.role !== "HOST") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          const reason = payload.cancelRequestReason?.trim() || "";
          if (!reason) {
            throw new BookingStatusHttpError(
              400,
              "cancelRequestReason is required when requesting cancellation.",
              "MISSING_CANCEL_REQUEST_REASON"
            );
          }
          if (normalizedBooking.cancelRequestStatus === "PENDING") {
            throw new BookingStatusHttpError(
              409,
              "A cancellation request is already pending Admin review.",
              "CANCEL_REQUEST_ALREADY_PENDING"
            );
          }
          if (
            !isPaidActiveCombo(normalizedBooking) ||
            !["NONE", "REJECTED"].includes(normalizedBooking.cancelRequestStatus)
          ) {
            throw new BookingStatusHttpError(
              409,
              "Host cancel requests are only allowed for unsettled paid bookings without active disputes.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }
          updateData.cancelRequestStatus = "PENDING";
          updateData.cancelRequestReason = reason;
          updateData.cancelRequestedAt = now;
          auditDrafts.push({
            eventType: "HOST_CANCEL_REQUESTED",
            dimension: "CANCEL_REQUEST",
            fromValue: normalizedBooking.cancelRequestStatus,
            toValue: "PENDING",
            isSimulatedFunds: false,
            note: reason,
          });
          break;
        }

        case "ADMIN_APPROVE_HOST_CANCEL": {
          if (params.actor.role !== "ADMIN") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          if (
            !isPaidActiveCombo(normalizedBooking) ||
            normalizedBooking.cancelRequestStatus !== "PENDING"
          ) {
            throw new BookingStatusHttpError(
              409,
              "No eligible pending Host cancel request on this unsettled paid booking.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }
          const reviewNote = payload.reviewNote?.trim() || "";
          if (!reviewNote) {
            throw new BookingStatusHttpError(
              400,
              "reviewNote is required when approving a Host cancel request.",
              "MISSING_REVIEW_NOTE"
            );
          }
          const fullSimulatedRefund = normalizedBooking.paidAmountCny;
          updateData.status = "CANCELLED";
          updateData.escrowStatus = "REFUNDED";
          updateData.refundAmountCny = fullSimulatedRefund;
          updateData.cancelRequestStatus = "APPROVED";
          updateData.cancelReviewedBy = params.actor.id;
          updateData.cancelReviewedAt = now;
          updateData.cancelReviewNote = reviewNote;
          updateData.reassignmentRequired = Boolean(
            payload.reassignmentRequired
          );

          auditDrafts.push(
            {
              eventType: "HOST_CANCEL_FULFILLMENT_CANCELLED",
              dimension: "FULFILLMENT",
              fromValue: normalizedBooking.status,
              toValue: "CANCELLED",
              isSimulatedFunds: false,
              note: reviewNote,
            },
            {
              eventType: "HOST_CANCEL_APPROVED",
              dimension: "CANCEL_REQUEST",
              fromValue: "PENDING",
              toValue: "APPROVED",
              isSimulatedFunds: false,
              note: reviewNote,
            },
            {
              eventType: "SIMULATED_REFUND_RECORDED",
              dimension: "FUNDS",
              fromValue: normalizedBooking.escrowStatus,
              toValue: "REFUNDED",
              amountCny: fullSimulatedRefund,
              isSimulatedFunds: true,
              note: `Simulated full refund upon Admin approval of Host cancel request (${reviewNote})`,
            }
          );
          break;
        }

        case "ADMIN_REJECT_HOST_CANCEL": {
          if (params.actor.role !== "ADMIN") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          if (
            !isPaidActiveCombo(normalizedBooking) ||
            normalizedBooking.cancelRequestStatus !== "PENDING"
          ) {
            throw new BookingStatusHttpError(
              409,
              "No eligible pending Host cancel request to reject on this unsettled paid booking.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }
          const reviewNote = payload.reviewNote?.trim() || "";
          if (!reviewNote) {
            throw new BookingStatusHttpError(
              400,
              "reviewNote is required when rejecting a Host cancel request.",
              "MISSING_REVIEW_NOTE"
            );
          }
          updateData.cancelRequestStatus = "REJECTED";
          updateData.cancelReviewedBy = params.actor.id;
          updateData.cancelReviewedAt = now;
          updateData.cancelReviewNote = reviewNote;
          auditDrafts.push({
            eventType: "HOST_CANCEL_REJECTED",
            dimension: "CANCEL_REQUEST",
            fromValue: "PENDING",
            toValue: "REJECTED",
            isSimulatedFunds: false,
            note: reviewNote,
          });
          break;
        }

        case "TRAVELER_SIMULATE_DEPOSIT_PAYMENT": {
          if (params.actor.role !== "TRAVELER") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          assertPositivePaymentBreakdown(normalizedBooking);
          if (
            normalizedBooking.status !== "CONFIRMED" ||
            normalizedBooking.escrowStatus !== "NONE" ||
            normalizedBooking.paidAmountCny !== 0 ||
            normalizedBooking.refundAmountCny !== 0 ||
            normalizedBooking.cancelRequestStatus !== "NONE" ||
            normalizedBooking.disputeOutcome !== "NONE" ||
            !isUnsettled(normalizedBooking)
          ) {
            throw new BookingStatusHttpError(
              409,
              "Booking is not eligible for simulated deposit payment in its current state.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }
          const taxi = buildDefaultTaxiCard(normalizedBooking.host.city.slug);
          updateData.status = "DEPOSIT_PAID";
          updateData.escrowStatus = "DEPOSIT_HELD";
          updateData.paidAmountCny = normalizedBooking.depositCny;
          updateData.meetingPointEn = taxi.meetingPointEn;
          updateData.meetingPointZh = taxi.meetingPointZh;
          updateData.driverNoteZh = taxi.driverNoteZh;
          auditDrafts.push(
            {
              eventType: "SIMULATED_DEPOSIT_PAID",
              dimension: "FULFILLMENT",
              fromValue: "CONFIRMED",
              toValue: "DEPOSIT_PAID",
              isSimulatedFunds: false,
              note: "Simulated deposit payment advanced fulfillment status",
            },
            {
              eventType: "SIMULATED_PAYMENT_RECORDED",
              dimension: "FUNDS",
              fromValue: "NONE",
              toValue: "DEPOSIT_HELD",
              amountCny: normalizedBooking.depositCny,
              isSimulatedFunds: true,
              note: "Simulated 30% deposit recorded in test/demo environment",
            }
          );
          break;
        }

        case "TRAVELER_SIMULATE_BALANCE_PAYMENT": {
          if (params.actor.role !== "TRAVELER") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          assertPositivePaymentBreakdown(normalizedBooking);
          if (
            normalizedBooking.status !== "DEPOSIT_PAID" ||
            normalizedBooking.escrowStatus !== "DEPOSIT_HELD" ||
            normalizedBooking.paidAmountCny !== normalizedBooking.depositCny ||
            normalizedBooking.refundAmountCny !== 0 ||
            !["NONE", "REJECTED"].includes(
              normalizedBooking.cancelRequestStatus
            ) ||
            normalizedBooking.disputeOutcome !== "NONE" ||
            !isUnsettled(normalizedBooking)
          ) {
            throw new BookingStatusHttpError(
              409,
              "Booking is not eligible for simulated balance payment in its current state.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }
          updateData.status = "BALANCE_PAID";
          updateData.escrowStatus = "FULL_HELD";
          updateData.paidAmountCny = normalizedBooking.totalCny;
          auditDrafts.push(
            {
              eventType: "SIMULATED_BALANCE_PAID",
              dimension: "FULFILLMENT",
              fromValue: "DEPOSIT_PAID",
              toValue: "BALANCE_PAID",
              isSimulatedFunds: false,
              note: "Simulated balance payment advanced fulfillment status",
            },
            {
              eventType: "SIMULATED_PAYMENT_RECORDED",
              dimension: "FUNDS",
              fromValue: "DEPOSIT_HELD",
              toValue: "FULL_HELD",
              amountCny: normalizedBooking.balanceCny,
              isSimulatedFunds: true,
              note: "Simulated 70% escrow balance recorded in test/demo environment",
            }
          );
          break;
        }

        case "TRAVELER_CANCEL": {
          if (params.actor.role !== "TRAVELER") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          if (
            normalizedBooking.status === "SUBMITTED" ||
            normalizedBooking.status === "CONFIRMED"
          ) {
            if (
              normalizedBooking.escrowStatus !== "NONE" ||
              normalizedBooking.paidAmountCny !== 0 ||
              normalizedBooking.refundAmountCny !== 0 ||
              normalizedBooking.cancelRequestStatus !== "NONE" ||
              normalizedBooking.disputeOutcome !== "NONE" ||
              !isUnsettled(normalizedBooking)
            ) {
              throw new BookingStatusHttpError(
                409,
                "Unpaid booking is in an inconsistent state for cancellation.",
                "BOOKING_STATE_INCONSISTENT"
              );
            }
            cancelPolicy = evaluateCancelPolicy({
              status: normalizedBooking.status as BookingStatus,
              totalCny: normalizedBooking.totalCny,
              depositCny: normalizedBooking.depositCny,
              balanceCny: normalizedBooking.balanceCny,
              paidAmountCny: 0,
              serviceDate: normalizedBooking.date,
              startTime: normalizedBooking.startTime,
              now,
            });
            updateData.status = "CANCELLED";
            updateData.escrowStatus = "NONE";
            updateData.refundAmountCny = 0;
            auditDrafts.push({
              eventType: "TRAVELER_CANCELLED",
              dimension: "FULFILLMENT",
              fromValue: normalizedBooking.status,
              toValue: "CANCELLED",
              isSimulatedFunds: false,
              note: cancelPolicy.ruleCode,
            });
            break;
          }

          if (
            !isPaidActiveCombo(normalizedBooking) ||
            !["NONE", "REJECTED", "PENDING"].includes(
              normalizedBooking.cancelRequestStatus
            )
          ) {
            throw new BookingStatusHttpError(
              409,
              "Booking cannot be cancelled by traveler in its current multidimensional state.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }

          cancelPolicy = evaluateCancelPolicy({
            status: normalizedBooking.status as BookingStatus,
            totalCny: normalizedBooking.totalCny,
            depositCny: normalizedBooking.depositCny,
            balanceCny: normalizedBooking.balanceCny,
            paidAmountCny: normalizedBooking.paidAmountCny,
            serviceDate: normalizedBooking.date,
            startTime: normalizedBooking.startTime,
            now,
          });

          if (!cancelPolicy.validSchedule) {
            throw new BookingStatusHttpError(
              409,
              "Service date or start time is missing or invalid; automatic refund calculation is blocked.",
              "INVALID_SERVICE_SCHEDULE"
            );
          }

          if (cancelPolicy.ruleCode === "BR-05-SERVICE_ALREADY_STARTED") {
            throw new BookingStatusHttpError(
              409,
              "Service start time has already been reached or passed; paid bookings cannot be self-cancelled. Use completion confirmation or open a dispute.",
              "SERVICE_ALREADY_STARTED"
            );
          }

          if (!cancelPolicy.cancellable) {
            throw new BookingStatusHttpError(
              409,
              "Paid amount or deposit/balance breakdown is inconsistent for cancellation.",
              "PAID_AMOUNT_INCONSISTENT"
            );
          }

          // Strict Q1-B relationship check for BALANCE_PAID < 72h
          if (cancelPolicy.ruleCode === "BR-05-BALANCE_REFUND_KEEP_DEPOSIT") {
            if (
              normalizedBooking.paidAmountCny !==
                normalizedBooking.depositCny + normalizedBooking.balanceCny ||
              cancelPolicy.refundAmountCny !== normalizedBooking.balanceCny ||
              cancelPolicy.refundAmountCny <= 0 ||
              cancelPolicy.refundAmountCny >= normalizedBooking.paidAmountCny
            ) {
              throw new BookingStatusHttpError(
                409,
                "Paid amount and deposit/balance split do not satisfy Q1-B refund invariants.",
                "PAID_AMOUNT_INCONSISTENT"
              );
            }
          }

          if (
            cancelPolicy.refundAmountCny < 0 ||
            cancelPolicy.refundAmountCny > normalizedBooking.paidAmountCny
          ) {
            throw new BookingStatusHttpError(
              409,
              "Computed refund exceeds cumulative simulated paid amount.",
              "PAID_AMOUNT_INCONSISTENT"
            );
          }

          updateData.status = "CANCELLED";
          updateData.escrowStatus = cancelPolicy.targetEscrowStatus;
          updateData.refundAmountCny = cancelPolicy.refundAmountCny;

          auditDrafts.push({
            eventType: "TRAVELER_CANCELLED",
            dimension: "FULFILLMENT",
            fromValue: normalizedBooking.status,
            toValue: "CANCELLED",
            isSimulatedFunds: false,
            note: cancelPolicy.ruleCode,
          });

          if (cancelPolicy.refundAmountCny > 0) {
            auditDrafts.push({
              eventType: "SIMULATED_REFUND_RECORDED",
              dimension: "FUNDS",
              fromValue: normalizedBooking.escrowStatus,
              toValue: cancelPolicy.targetEscrowStatus,
              amountCny: cancelPolicy.refundAmountCny,
              isSimulatedFunds: true,
              note: `Simulated refund under ${cancelPolicy.ruleCode}`,
            });
          } else if (
            cancelPolicy.targetEscrowStatus !== normalizedBooking.escrowStatus
          ) {
            // Explicit FUNDS audit for DEPOSIT_PAID < 72h (refund=0, deposit retained pending settlement)
            auditDrafts.push({
              eventType: "SIMULATED_FUNDS_HELD_FOR_SETTLEMENT",
              dimension: "FUNDS",
              fromValue: normalizedBooking.escrowStatus,
              toValue: cancelPolicy.targetEscrowStatus,
              amountCny: cancelPolicy.retainedAmountCny,
              isSimulatedFunds: true,
              note: `Simulated deposit retained pending settlement under ${cancelPolicy.ruleCode} (refund=0, retainedDeposit=${cancelPolicy.retainedAmountCny})`,
            });
          }

          // Atomically close pending Host cancel request so no orphaned PENDING request remains
          if (normalizedBooking.cancelRequestStatus === "PENDING") {
            updateData.cancelRequestStatus = "SUPERSEDED";
            updateData.cancelReviewedBy = null;
            updateData.cancelReviewedAt = now;
            updateData.cancelReviewNote =
              "Superseded by traveler cancellation";
            auditDrafts.push({
              eventType: "HOST_CANCEL_REQUEST_SUPERSEDED",
              dimension: "CANCEL_REQUEST",
              fromValue: "PENDING",
              toValue: "SUPERSEDED",
              isSimulatedFunds: false,
              note: "Superseded by traveler cancellation",
            });
          }
          break;
        }

        case "TRAVELER_CONFIRM_COMPLETION": {
          if (params.actor.role !== "TRAVELER") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          if (
            normalizedBooking.status !== "BALANCE_PAID" ||
            normalizedBooking.escrowStatus !== "FULL_HELD" ||
            normalizedBooking.totalCny <= 0 ||
            normalizedBooking.paidAmountCny !== normalizedBooking.totalCny ||
            normalizedBooking.refundAmountCny !== 0 ||
            normalizedBooking.disputeOutcome !== "NONE" ||
            !["NONE", "REJECTED"].includes(
              normalizedBooking.cancelRequestStatus
            ) ||
            !isUnsettled(normalizedBooking)
          ) {
            throw new BookingStatusHttpError(
              409,
              "Booking is not eligible for traveler completion confirmation in its current state.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }

          // Two separate domain operations in one transaction (NEVER write traveler ID to settledBy!)
          // Op 1: Fulfillment completion
          updateData.status = "COMPLETED";
          // Op 2: Simulated funds release to Host (settledBy/settledAt stay null, settlementNote stays "")
          updateData.escrowStatus = "RELEASED_TO_HOST";

          auditDrafts.push(
            {
              eventType: "FULFILLMENT_CONFIRMED",
              dimension: "FULFILLMENT",
              fromValue: "BALANCE_PAID",
              toValue: "COMPLETED",
              isSimulatedFunds: false,
              note: "Traveler confirmed outing completion",
            },
            {
              eventType: "SIMULATED_FUNDS_RELEASED",
              dimension: "FUNDS",
              fromValue: "FULL_HELD",
              toValue: "RELEASED_TO_HOST",
              amountCny: normalizedBooking.paidAmountCny,
              isSimulatedFunds: true,
              note: "Simulated funds release triggered upon traveler completion confirmation",
            }
          );
          break;
        }

        case "TRAVELER_OPEN_DISPUTE": {
          if (params.actor.role !== "TRAVELER") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          if (
            normalizedBooking.status !== "BALANCE_PAID" ||
            normalizedBooking.escrowStatus !== "FULL_HELD" ||
            normalizedBooking.totalCny <= 0 ||
            normalizedBooking.paidAmountCny !== normalizedBooking.totalCny ||
            normalizedBooking.refundAmountCny !== 0 ||
            normalizedBooking.disputeOutcome !== "NONE" ||
            !["NONE", "REJECTED"].includes(
              normalizedBooking.cancelRequestStatus
            ) ||
            !isUnsettled(normalizedBooking)
          ) {
            throw new BookingStatusHttpError(
              409,
              "Dispute can only be opened on an unsettled full-paid booking.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }
          const disputeReason =
            payload.disputeReason?.trim() ||
            "Service quality dispute opened within 24h window.";
          updateData.status = "DISPUTED";
          updateData.escrowStatus = "DISPUTED_FROZEN";
          updateData.disputeOutcome = "PENDING";
          updateData.disputeReason = disputeReason;
          auditDrafts.push(
            {
              eventType: "DISPUTE_FULFILLMENT_FROZEN",
              dimension: "FULFILLMENT",
              fromValue: "BALANCE_PAID",
              toValue: "DISPUTED",
              isSimulatedFunds: false,
              note: disputeReason,
            },
            {
              eventType: "DISPUTE_OPENED",
              dimension: "DISPUTE",
              fromValue: "NONE",
              toValue: "PENDING",
              isSimulatedFunds: false,
              note: disputeReason,
            },
            {
              eventType: "SIMULATED_FUNDS_FROZEN",
              dimension: "FUNDS",
              fromValue: "FULL_HELD",
              toValue: "DISPUTED_FROZEN",
              amountCny: normalizedBooking.paidAmountCny,
              isSimulatedFunds: true,
              note: `Simulated funds frozen pending dispute arbitration (${disputeReason})`,
            }
          );
          break;
        }

        case "ADMIN_RESOLVE_DISPUTE": {
          if (params.actor.role !== "ADMIN") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          if (
            normalizedBooking.status !== "DISPUTED" ||
            normalizedBooking.escrowStatus !== "DISPUTED_FROZEN" ||
            normalizedBooking.disputeOutcome !== "PENDING" ||
            !["NONE", "REJECTED"].includes(
              normalizedBooking.cancelRequestStatus
            ) ||
            normalizedBooking.totalCny <= 0 ||
            normalizedBooking.paidAmountCny !== normalizedBooking.totalCny ||
            normalizedBooking.paidAmountCny > PG_INT4_MAX ||
            normalizedBooking.refundAmountCny !== 0 ||
            !isUnsettled(normalizedBooking)
          ) {
            throw new BookingStatusHttpError(
              409,
              "Booking is not in an eligible pending dispute state for arbitration.",
              "BOOKING_STATE_INCONSISTENT"
            );
          }
          const pct = payload.refundPercent;
          if (typeof pct !== "number" || !Number.isInteger(pct) || pct < 0 || pct > 100) {
            throw new BookingStatusHttpError(
              400,
              "refundPercent must be an integer between 0 and 100.",
              "INVALID_REFUND_PERCENT"
            );
          }
          const resolutionNote = payload.resolutionNote?.trim() || "";
          if (!resolutionNote) {
            throw new BookingStatusHttpError(
              400,
              "resolutionNote is required when resolving a dispute.",
              "MISSING_RESOLUTION_NOTE"
            );
          }

          updateData.status = "DISPUTE_RESOLVED";
          updateData.disputeResolvedBy = params.actor.id;
          updateData.disputeResolvedAt = now;
          updateData.disputeResolutionNote = resolutionNote;

          if (pct === 0) {
            updateData.disputeOutcome = "REJECTED_0_PERCENT";
            updateData.escrowStatus = "PENDING_SETTLEMENT";
            updateData.refundAmountCny = 0;
            auditDrafts.push(
              {
                eventType: "DISPUTE_FULFILLMENT_RESOLVED",
                dimension: "FULFILLMENT",
                fromValue: "DISPUTED",
                toValue: "DISPUTE_RESOLVED",
                isSimulatedFunds: false,
                note: resolutionNote,
              },
              {
                eventType: "DISPUTE_RESOLVED",
                dimension: "DISPUTE",
                fromValue: "PENDING",
                toValue: "REJECTED_0_PERCENT",
                amountCny: 0,
                isSimulatedFunds: false,
                note: resolutionNote,
              },
              {
                eventType: "SIMULATED_FUNDS_HELD_FOR_SETTLEMENT",
                dimension: "FUNDS",
                fromValue: "DISPUTED_FROZEN",
                toValue: "PENDING_SETTLEMENT",
                amountCny: normalizedBooking.paidAmountCny,
                isSimulatedFunds: true,
                note: `0% dispute ruling; full simulated paid amount held pending independent settlement (${resolutionNote})`,
              }
            );
          } else if (pct === 100) {
            const fullRefund = normalizedBooking.paidAmountCny;
            updateData.disputeOutcome = "FULL_REFUND";
            updateData.escrowStatus = "REFUNDED";
            updateData.refundAmountCny = fullRefund;
            auditDrafts.push(
              {
                eventType: "DISPUTE_FULFILLMENT_RESOLVED",
                dimension: "FULFILLMENT",
                fromValue: "DISPUTED",
                toValue: "DISPUTE_RESOLVED",
                isSimulatedFunds: false,
                note: resolutionNote,
              },
              {
                eventType: "DISPUTE_RESOLVED",
                dimension: "DISPUTE",
                fromValue: "PENDING",
                toValue: "FULL_REFUND",
                amountCny: fullRefund,
                isSimulatedFunds: false,
                note: resolutionNote,
              },
              {
                eventType: "SIMULATED_REFUND_RECORDED",
                dimension: "FUNDS",
                fromValue: "DISPUTED_FROZEN",
                toValue: "REFUNDED",
                amountCny: fullRefund,
                isSimulatedFunds: true,
                note: `100% simulated dispute refund (${resolutionNote})`,
              }
            );
          } else {
            const calc = calculatePartialRefundCny(
              normalizedBooking.paidAmountCny,
              pct,
              normalizedBooking.totalCny
            );
            if (!calc.ok) {
              throw new BookingStatusHttpError(
                400,
                `Computed partial refund does not satisfy strict 0 < refund < paidAmountCny (${calc.reason}).`,
                "INVALID_PARTIAL_REFUND_AMOUNT"
              );
            }
            updateData.disputeOutcome = "PARTIAL_REFUND";
            updateData.escrowStatus = "PARTIALLY_REFUNDED_PENDING_SETTLEMENT";
            updateData.refundAmountCny = calc.refundAmountCny;
            auditDrafts.push(
              {
                eventType: "DISPUTE_FULFILLMENT_RESOLVED",
                dimension: "FULFILLMENT",
                fromValue: "DISPUTED",
                toValue: "DISPUTE_RESOLVED",
                isSimulatedFunds: false,
                note: `${pct}% partial refund: ${resolutionNote}`,
              },
              {
                eventType: "DISPUTE_RESOLVED",
                dimension: "DISPUTE",
                fromValue: "PENDING",
                toValue: "PARTIAL_REFUND",
                amountCny: calc.refundAmountCny,
                isSimulatedFunds: false,
                note: `${pct}% partial refund: ${resolutionNote}`,
              },
              {
                eventType: "SIMULATED_REFUND_RECORDED",
                dimension: "FUNDS",
                fromValue: "DISPUTED_FROZEN",
                toValue: "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
                amountCny: calc.refundAmountCny,
                isSimulatedFunds: true,
                note: `${pct}% simulated partial dispute refund (${resolutionNote})`,
              }
            );
          }
          break;
        }

        case "ADMIN_CONFIRM_SETTLEMENT": {
          if (params.actor.role !== "ADMIN") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          const settlementNote = payload.settlementNote?.trim() || "";
          if (!settlementNote) {
            throw new BookingStatusHttpError(
              400,
              "settlementNote is required for independent settlement confirmation.",
              "MISSING_SETTLEMENT_NOTE"
            );
          }
          if (!isUnsettled(normalizedBooking)) {
            throw new BookingStatusHttpError(
              409,
              "Funds have already been settled/released and cannot be settled again.",
              "ALREADY_SETTLED"
            );
          }

          const remainingCny =
            normalizedBooking.paidAmountCny - normalizedBooking.refundAmountCny;
          const combo1 =
            normalizedBooking.status === "DISPUTE_RESOLVED" &&
            normalizedBooking.disputeOutcome === "REJECTED_0_PERCENT" &&
            normalizedBooking.escrowStatus === "PENDING_SETTLEMENT" &&
            normalizedBooking.refundAmountCny === 0 &&
            normalizedBooking.totalCny > 0 &&
            normalizedBooking.paidAmountCny === normalizedBooking.totalCny;
          const combo2 =
            normalizedBooking.status === "DISPUTE_RESOLVED" &&
            normalizedBooking.disputeOutcome === "PARTIAL_REFUND" &&
            normalizedBooking.escrowStatus ===
              "PARTIALLY_REFUNDED_PENDING_SETTLEMENT" &&
            normalizedBooking.totalCny > 0 &&
            normalizedBooking.paidAmountCny === normalizedBooking.totalCny &&
            normalizedBooking.refundAmountCny > 0 &&
            normalizedBooking.refundAmountCny < normalizedBooking.totalCny;
          const combo3 =
            normalizedBooking.status === "CANCELLED" &&
            normalizedBooking.disputeOutcome === "NONE" &&
            normalizedBooking.escrowStatus === "PENDING_SETTLEMENT" &&
            normalizedBooking.refundAmountCny === 0 &&
            normalizedBooking.depositCny > 0 &&
            normalizedBooking.paidAmountCny === normalizedBooking.depositCny &&
            ["NONE", "REJECTED", "SUPERSEDED"].includes(
              normalizedBooking.cancelRequestStatus
            );
          const combo4 =
            normalizedBooking.status === "CANCELLED" &&
            normalizedBooking.disputeOutcome === "NONE" &&
            normalizedBooking.escrowStatus ===
              "PARTIALLY_REFUNDED_PENDING_SETTLEMENT" &&
            normalizedBooking.depositCny > 0 &&
            normalizedBooking.balanceCny > 0 &&
            normalizedBooking.refundAmountCny === normalizedBooking.balanceCny &&
            normalizedBooking.paidAmountCny === normalizedBooking.totalCny &&
            normalizedBooking.refundAmountCny > 0 &&
            normalizedBooking.refundAmountCny < normalizedBooking.paidAmountCny &&
            ["NONE", "REJECTED", "SUPERSEDED"].includes(
              normalizedBooking.cancelRequestStatus
            );

          if (remainingCny <= 0 || !(combo1 || combo2 || combo3 || combo4)) {
            throw new BookingStatusHttpError(
              409,
              "Booking is not in one of the 4 allowed pending-settlement combinations.",
              "SETTLEMENT_NOT_ELIGIBLE"
            );
          }

          // Strictly updates ONLY funds settlement dimension; NEVER mutates fulfillment status
          updateData.escrowStatus = "RELEASED_TO_HOST";
          updateData.settledBy = params.actor.id;
          updateData.settledAt = now;
          updateData.settlementNote = settlementNote;

          auditDrafts.push({
            eventType: "SIMULATED_SETTLEMENT_CONFIRMED",
            dimension: "FUNDS",
            fromValue: normalizedBooking.escrowStatus,
            toValue: "RELEASED_TO_HOST",
            amountCny: remainingCny,
            isSimulatedFunds: true,
            note: settlementNote,
          });
          break;
        }

        case "ADMIN_RECONCILE_HISTORICAL_PAYMENT": {
          if (params.actor.role !== "ADMIN") {
            throw new BookingStatusHttpError(403, "Forbidden.", "FORBIDDEN");
          }
          if (!normalizedBooking.paidAmountBackfillUncertain) {
            throw new BookingStatusHttpError(
              409,
              "Booking does not require historical payment reconciliation.",
              "RECONCILIATION_NOT_REQUIRED"
            );
          }
          const verifiedPaid = payload.verifiedPaidAmountCny;
          const reconciliationNote = payload.reconciliationNote?.trim() || "";
          if (typeof verifiedPaid !== "number" || !isValidPgInt(verifiedPaid)) {
            throw new BookingStatusHttpError(
              400,
              "verifiedPaidAmountCny must be a valid non-negative integer.",
              "INVALID_VERIFIED_PAID_AMOUNT"
            );
          }
          if (!reconciliationNote) {
            throw new BookingStatusHttpError(
              400,
              "reconciliationNote citing verifiable historical evidence is required.",
              "MISSING_RECONCILIATION_NOTE"
            );
          }
          if (!isReconciliationCompatible(normalizedBooking, verifiedPaid)) {
            throw new BookingStatusHttpError(
              409,
              "verifiedPaidAmountCny is incompatible with the booking's current fulfillment, dispute, cancel request, and escrow states.",
              "RECONCILIATION_STATE_CONFLICT"
            );
          }

          // Strictly updates ONLY paidAmountCny, paidAmountBackfillUncertain, and reconciliation audit fields
          updateData.paidAmountCny = verifiedPaid;
          updateData.paidAmountBackfillUncertain = false;
          updateData.reconciledBy = params.actor.id;
          updateData.reconciledAt = now;
          updateData.reconciliationNote = reconciliationNote;

          auditDrafts.push({
            eventType: "HISTORICAL_PAYMENT_RECONCILED",
            dimension: "RECONCILIATION",
            fromValue: String(normalizedBooking.paidAmountCny),
            toValue: String(verifiedPaid),
            amountCny: verifiedPaid,
            isSimulatedFunds: true,
            note: reconciliationNote,
          });
          break;
        }
      }

      const operationId = `op_${crypto.randomUUID()}`;
      const updated = await tx.bookingRequest.update({
        where: { id: params.bookingId },
        data: updateData,
      });

      const finalPaid = updated.paidAmountCny ?? paidAmountCny;
      const finalRefund = updated.refundAmountCny ?? refundAmountCny;
      const fundsNotice = buildFundsNotice(finalPaid, finalRefund);

      const createdAuditSnapshots = auditDrafts.map((d) => ({
        id: `evt_${crypto.randomUUID()}`,
        bookingId: params.bookingId,
        operationId,
        eventType: d.eventType,
        dimension: d.dimension,
        actorId: params.actor.id,
        actorRole: params.actor.role,
        fromValue: d.fromValue,
        toValue: d.toValue,
        amountCny: d.amountCny ?? null,
        isSimulatedFunds: d.isSimulatedFunds,
        note: d.note ?? "",
        createdAt: now,
      }));

      const responseBody: TransitionResponseBody = {
        booking: updated as unknown as Record<string, unknown>,
        operationId,
        replayed: false,
        ...(cancelPolicy ? { cancelPolicy } : {}),
        fundsNotice,
        auditEvents: createdAuditSnapshots.map((item) => ({
          ...item,
          createdAt: item.createdAt.toISOString(),
        })),
      };

      const serializedResponseBody = JSON.stringify(responseBody);

      // Insert operation idempotency credential FIRST (satisfies BookingAuditEvent.operationId FK)
      await tx.bookingOperationIdempotency.create({
        data: {
          bookingId: params.bookingId,
          actorId: params.actor.id,
          actorRole: params.actor.role,
          action: params.action,
          idempotencyKey,
          operationId,
          requestHash,
          responseStatus: 200,
          responseBody: serializedResponseBody,
        },
      });

      // Insert all audit events atomically inside the SAME transaction with identical pre-generated ids & timestamps
      for (const item of createdAuditSnapshots) {
        await tx.bookingAuditEvent.create({ data: item });
      }

      // Parse from the exact persisted snapshot so initial response & idempotent replay are byte-identical
      const canonicalBody = JSON.parse(
        serializedResponseBody
      ) as TransitionResponseBody;

      return buildTransitionResult(200, canonicalBody, false);
    });
  } catch (err) {
    if (
      isPrismaUniqueError(err) &&
      isUniqueConstraintForOperationIdempotency(err)
    ) {
      // Recover OUTSIDE the rolled-back transaction so PostgreSQL never hits SQLSTATE 25P02
      const concurrentOp = await db.bookingOperationIdempotency.findUnique({
        where: {
          bookingId_actorId_idempotencyKey: {
            bookingId: params.bookingId,
            actorId: params.actor.id,
            idempotencyKey,
          },
        },
      });
      if (concurrentOp) {
        if (concurrentOp.requestHash !== requestHash) {
          throw new BookingStatusHttpError(
            409,
            "This Idempotency-Key was already used with a different action or parameters.",
            "IDEMPOTENCY_CONFLICT"
          );
        }
        const savedBody = JSON.parse(
          concurrentOp.responseBody
        ) as TransitionResponseBody;
        return buildTransitionResult(concurrentOp.responseStatus, savedBody, true);
      }
    }
    throw err;
  }
}
