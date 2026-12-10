import { CancelPolicyResult, PG_INT4_MAX } from "@/domain/booking";
import { parseApiResponseJson } from "@/lib/idempotency-client";

export type BookingCancelPolicyPreview = CancelPolicyResult & {
  reconciliationRequired?: boolean;
  staleAfterPayment?: boolean;
};

/**
 * Fail-closed fallback preview used after a simulated payment succeeds until
 * authoritative server data is refreshed from GET /api/bookings. Ensures stale
 * pre-payment policies (e.g. BR-05-FREE) are NEVER retained or used for cancel.
 */
export function buildStaleCancelPolicyAfterPayment(): BookingCancelPolicyPreview {
  return {
    validSchedule: false,
    cancellable: false,
    ruleCode: "BR-05-INVALID_SCHEDULE",
    diffMs: null,
    hoursBeforeService: 0,
    refundAmountCny: 0,
    retainedAmountCny: 0,
    targetStatus: "CANCELLED",
    targetEscrowStatus: "NONE",
    freeRescheduleEligible: false,
    staleAfterPayment: true,
    summaryEn:
      "Latest cancellation & refund policy could not be refreshed from the server after payment. Please reload the page before cancelling.",
    summaryZh:
      "支付成功后未能从服务端刷新最新退改规则，请先刷新页面同步权威退改政策后再操作取消。",
  };
}

export interface UiBannerMessage {
  tone: "success" | "error" | "info";
  text: string;
}

export interface HostBookingPreconditionsInput {
  status: string;
  escrowStatus: string;
  totalCny: number;
  depositCny: number;
  paidAmountCny: number;
  refundAmountCny: number;
  paidAmountBackfillUncertain: boolean;
  disputeOutcome: string;
  cancelRequestStatus: string;
  settledAt: string | null;
}

export interface AdminSettlementPreconditionsInput {
  status: string;
  escrowStatus: string;
  totalCny: number;
  depositCny: number;
  balanceCny: number;
  paidAmountCny: number;
  refundAmountCny: number;
  paidAmountBackfillUncertain: boolean;
  disputeOutcome: string;
  cancelRequestStatus: string;
  settledBy: string | null;
  settledAt: string | null;
}

/**
 * Mirrors backend HOST_CANCEL_UNPAID preconditions in src/lib/booking-status-service.ts.
 */
export function isHostUnpaidBooking(b: HostBookingPreconditionsInput): boolean {
  return (
    !b.paidAmountBackfillUncertain &&
    (b.status === "SUBMITTED" || b.status === "CONFIRMED") &&
    b.escrowStatus === "NONE" &&
    b.paidAmountCny === 0 &&
    b.refundAmountCny === 0 &&
    b.cancelRequestStatus === "NONE" &&
    b.disputeOutcome === "NONE" &&
    b.settledAt === null
  );
}

/**
 * Mirrors backend HOST_REQUEST_CANCEL + isPaidActiveCombo preconditions in
 * src/lib/booking-status-service.ts (lines 215-244, 728-731).
 */
export function isHostPaidActiveForCancelRequest(
  b: HostBookingPreconditionsInput
): boolean {
  if (
    b.paidAmountBackfillUncertain ||
    b.refundAmountCny !== 0 ||
    b.disputeOutcome !== "NONE" ||
    b.settledAt !== null ||
    b.escrowStatus === "RELEASED_TO_HOST"
  ) {
    return false;
  }

  if (
    b.cancelRequestStatus !== "NONE" &&
    b.cancelRequestStatus !== "REJECTED"
  ) {
    return false;
  }

  const comboA =
    b.status === "DEPOSIT_PAID" &&
    b.escrowStatus === "DEPOSIT_HELD" &&
    b.depositCny > 0 &&
    b.paidAmountCny === b.depositCny;

  const comboB =
    b.status === "BALANCE_PAID" &&
    b.escrowStatus === "FULL_HELD" &&
    b.totalCny > 0 &&
    b.paidAmountCny === b.totalCny;

  return comboA || comboB;
}

/**
 * Exact 1:1 mirror of backend ADMIN_CONFIRM_SETTLEMENT preconditions and the 4 allowed
 * pending-settlement combinations in src/lib/booking-status-service.ts (lines 1408-1465).
 */
export function canAdminConfirmIndependentSettlement(
  b: AdminSettlementPreconditionsInput
): boolean {
  if (b.paidAmountBackfillUncertain) {
    return false;
  }
  const unsettled =
    b.settledBy === null &&
    b.settledAt === null &&
    b.escrowStatus !== "RELEASED_TO_HOST";
  if (!unsettled) {
    return false;
  }

  const remainingCny = b.paidAmountCny - b.refundAmountCny;
  if (remainingCny <= 0) {
    return false;
  }

  const combo1 =
    b.status === "DISPUTE_RESOLVED" &&
    b.disputeOutcome === "REJECTED_0_PERCENT" &&
    b.escrowStatus === "PENDING_SETTLEMENT" &&
    b.refundAmountCny === 0 &&
    b.totalCny > 0 &&
    b.paidAmountCny === b.totalCny;

  const combo2 =
    b.status === "DISPUTE_RESOLVED" &&
    b.disputeOutcome === "PARTIAL_REFUND" &&
    b.escrowStatus === "PARTIALLY_REFUNDED_PENDING_SETTLEMENT" &&
    b.totalCny > 0 &&
    b.paidAmountCny === b.totalCny &&
    b.refundAmountCny > 0 &&
    b.refundAmountCny < b.totalCny;

  const combo3 =
    b.status === "CANCELLED" &&
    b.disputeOutcome === "NONE" &&
    b.escrowStatus === "PENDING_SETTLEMENT" &&
    b.refundAmountCny === 0 &&
    b.depositCny > 0 &&
    b.paidAmountCny === b.depositCny &&
    ["NONE", "REJECTED", "SUPERSEDED"].includes(b.cancelRequestStatus);

  const combo4 =
    b.status === "CANCELLED" &&
    b.disputeOutcome === "NONE" &&
    b.escrowStatus === "PARTIALLY_REFUNDED_PENDING_SETTLEMENT" &&
    b.depositCny > 0 &&
    b.balanceCny > 0 &&
    b.refundAmountCny === b.balanceCny &&
    b.paidAmountCny === b.totalCny &&
    b.refundAmountCny > 0 &&
    b.refundAmountCny < b.paidAmountCny &&
    ["NONE", "REJECTED", "SUPERSEDED"].includes(b.cancelRequestStatus);

  return combo1 || combo2 || combo3 || combo4;
}

export function parseReconcileAmountInput(
  raw: string,
  totalCny: number
): { valid: true; amount: number } | { valid: false; reason: "EMPTY" | "NOT_INTEGER" | "OUT_OF_RANGE" } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, reason: "EMPTY" };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { valid: false, reason: "NOT_INTEGER" };
  }
  const amount = Number(trimmed);
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    amount > totalCny ||
    amount > PG_INT4_MAX
  ) {
    return { valid: false, reason: "OUT_OF_RANGE" };
  }
  return { valid: true, amount };
}

export function parseCustomDisputeRefundPercent(
  raw: string
): { valid: true; percent: number } | { valid: false; reason: "EMPTY" | "INVALID_PERCENT" } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, reason: "EMPTY" };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { valid: false, reason: "INVALID_PERCENT" };
  }
  const percent = Number(trimmed);
  if (!Number.isInteger(percent) || percent < 1 || percent > 99) {
    return { valid: false, reason: "INVALID_PERCENT" };
  }
  return { valid: true, percent };
}

export interface TravelerCancelButtonState {
  visible: boolean;
  disabled: boolean;
  label: string;
}

/**
 * Computes Traveler cancel button visibility, disabled state, and accurate rule-aligned label.
 * Never falls back to misleading "<72h" labels when cancellable === false or historical
 * paid amount reconciliation is required.
 */
export function getTravelerCancelButtonState(
  booking: {
    status: string;
    paidAmountBackfillUncertain: boolean;
    cancelPolicy: BookingCancelPolicyPreview;
  },
  isZh: boolean
): TravelerCancelButtonState {
  const isActiveStage =
    booking.status === "SUBMITTED" ||
    booking.status === "CONFIRMED" ||
    booking.status === "DEPOSIT_PAID" ||
    booking.status === "BALANCE_PAID";

  if (!isActiveStage) {
    return { visible: false, disabled: true, label: "" };
  }

  if (
    booking.paidAmountBackfillUncertain ||
    booking.cancelPolicy.reconciliationRequired
  ) {
    return {
      visible: true,
      disabled: true,
      label: isZh
        ? "历史实付待人工核账（暂不可取消）"
        : "Reconciliation Required (Cancel Disabled)",
    };
  }

  if (booking.cancelPolicy.staleAfterPayment) {
    return {
      visible: true,
      disabled: true,
      label: isZh
        ? "请刷新页面同步最新退改规则"
        : "Reload Page to Sync Cancel Policy",
    };
  }

  if (!booking.cancelPolicy.cancellable) {
    if (booking.cancelPolicy.ruleCode === "BR-05-SERVICE_ALREADY_STARTED") {
      return {
        visible: true,
        disabled: true,
        label: isZh
          ? "服务时间已到/已开始（不可自助取消）"
          : "Service Started (Self-Cancel Closed)",
      };
    }
    return {
      visible: true,
      disabled: true,
      label: isZh
        ? "当前订单不可自助取消"
        : "Self-Cancel Unavailable",
    };
  }

  switch (booking.cancelPolicy.ruleCode) {
    case "BR-05-FREE":
      return {
        visible: true,
        disabled: false,
        label: isZh ? "免费取消预约请求" : "Cancel Request Free",
      };
    case "BR-05-FULL_DEPOSIT":
      return {
        visible: true,
        disabled: false,
        label: isZh
          ? "取消预约（≥72h 全额模拟退定金）"
          : "Cancel (≥72h Full Simulated Deposit Refund)",
      };
    case "BR-05-NO_DEPOSIT_REFUND":
      return {
        visible: true,
        disabled: false,
        label: isZh
          ? "取消预约（<72h 定金不退，免收尾款）"
          : "Cancel (<72h Deposit Non-refundable)",
      };
    case "BR-05-FULL_PAID_REFUND":
      return {
        visible: true,
        disabled: false,
        label: isZh
          ? "取消预约（≥72h 全额模拟退款）"
          : "Cancel (≥72h Full Simulated Refund)",
      };
    case "BR-05-BALANCE_REFUND_KEEP_DEPOSIT":
      return {
        visible: true,
        disabled: false,
        label: isZh
          ? "取消预约（<72h 退尾款、留定金待结算）"
          : "Cancel (<72h Refund Balance, Keep Deposit)",
      };
    default:
      return {
        visible: true,
        disabled: true,
        label: isZh
          ? "当前订单不可自助取消"
          : "Self-Cancel Unavailable",
      };
  }
}

/**
 * Resolves the cancelPolicy to display after a simulated payment succeeds:
 * - If authoritative server refresh succeeded, returns the fresh server cancelPolicy.
 * - If refresh failed (non-2xx, non-JSON, network error, or booking missing), returns
 *   a fail-closed non-cancellable preview so the stale pre-payment policy is NEVER retained.
 */
export function resolveCancelPolicyAfterSimulatedPayment(
  authoritative: Record<string, unknown> | null
): BookingCancelPolicyPreview {
  if (
    authoritative &&
    typeof authoritative.cancelPolicy === "object" &&
    authoritative.cancelPolicy !== null &&
    !Array.isArray(authoritative.cancelPolicy)
  ) {
    return authoritative.cancelPolicy as BookingCancelPolicyPreview;
  }
  return buildStaleCancelPolicyAfterPayment();
}

/**
 * Fetches authoritative server booking data (including fresh server-computed cancelPolicy)
 * from GET /api/bookings after a simulated payment succeeds.
 */
export async function fetchAuthoritativeBookingById(
  bookingId: string,
  fetcher: typeof fetch = fetch
): Promise<Record<string, unknown> | null> {
  try {
    const refreshRes = await fetcher("/api/bookings", { cache: "no-store" });
    if (!refreshRes.ok) {
      return null;
    }
    const { okJson, data } = await parseApiResponseJson(refreshRes);
    if (!okJson || !Array.isArray(data.bookings)) {
      return null;
    }
    const authoritative = (data.bookings as Array<Record<string, unknown>>).find(
      (item) => item.id === bookingId
    );
    if (
      !authoritative ||
      typeof authoritative.cancelPolicy !== "object" ||
      authoritative.cancelPolicy === null ||
      Array.isArray(authoritative.cancelPolicy)
    ) {
      return null;
    }
    return authoritative;
  } catch {
    return null;
  }
}

