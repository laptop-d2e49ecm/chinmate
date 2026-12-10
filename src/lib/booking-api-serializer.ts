import type { CancelPolicyResult } from "@/domain/booking";

const VALID_BOOKING_ID_REGEX = /^[^\s\x00-\x1f\x7f]{1,128}$/;

export function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

export function isValidBookingIdParam(id: unknown): id is string {
  return typeof id === "string" && VALID_BOOKING_ID_REGEX.test(id);
}

/**
 * Internal administration and cross-actor metadata fields that must never be
 * exposed to TRAVELER or HOST roles in booking API responses.
 * ADMIN retains full visibility for operations, reconciliation, and audit.
 */
export const NON_ADMIN_HIDDEN_BOOKING_FIELDS: ReadonlySet<string> = new Set([
  "idempotencyKey",
  "reconciledBy",
  "reconciledAt",
  "reconciliationNote",
  "settledBy",
  "settlementNote",
  "disputeResolvedBy",
  "cancelReviewedBy",
  "reassignmentRequired",
  "operationIdempotencies",
]);

export function serializeBookingForRole<T extends Record<string, unknown>>(
  booking: T,
  role: string
): Record<string, unknown> {
  if (role === "ADMIN") {
    return {
      ...booking,
      ...(Array.isArray(booking.auditEvents)
        ? {
            auditEvents: serializeAuditEventsForRole(
              booking.auditEvents as Array<Record<string, unknown>>,
              role
            ),
          }
        : {}),
    };
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(booking)) {
    if (NON_ADMIN_HIDDEN_BOOKING_FIELDS.has(key)) {
      continue;
    }
    if (key === "auditEvents" && Array.isArray(value)) {
      sanitized[key] = serializeAuditEventsForRole(
        value as Array<Record<string, unknown>>,
        role
      );
      continue;
    }
    sanitized[key] = value;
  }
  return sanitized;
}

export function serializeAuditEventsForRole(
  auditEvents: Array<Record<string, unknown>>,
  role: string
): Array<Record<string, unknown>> {
  if (role === "ADMIN") {
    return auditEvents.map((evt) => ({ ...evt }));
  }

  return auditEvents.map((evt) => {
    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(evt)) {
      if (key !== "actorId") {
        sanitized[key] = value;
      }
    }
    return sanitized;
  });
}

export type BlockedUncertainCancelPolicyPreview = CancelPolicyResult & {
  reconciliationRequired: true;
};

/**
 * Fail-closed cancellation preview for historical records whose simulated paid
 * amount is uncertain (paidAmountBackfillUncertain = true). Never invokes
 * evaluateCancelPolicy() or uses the temporary placeholder paidAmountCny.
 */
export function buildUncertainCancelPolicyPreview(): BlockedUncertainCancelPolicyPreview {
  return {
    validSchedule: false,
    cancellable: false,
    ruleCode: "BR-05-INVALID_AMOUNTS",
    diffMs: null,
    hoursBeforeService: 0,
    refundAmountCny: 0,
    retainedAmountCny: 0,
    targetStatus: "CANCELLED",
    targetEscrowStatus: "NONE",
    freeRescheduleEligible: false,
    reconciliationRequired: true,
    summaryEn:
      "Historical simulated payment amount requires Admin reconciliation before cancellation or refund can be evaluated.",
    summaryZh:
      "历史模拟实付金额待管理员人工核账，核实前无法计算退款或执行自助取消。",
  };
}
