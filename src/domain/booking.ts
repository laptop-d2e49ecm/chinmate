export const BOOKING_STATUSES = [
  "SUBMITTED",
  "CONFIRMED",
  "DEPOSIT_PAID",
  "BALANCE_PAID",
  "DISPUTED",
  "DISPUTE_RESOLVED",
  "COMPLETED",
  "CANCELLED",
  "REFUNDED", // Legacy read-only terminal status; no new action transitions into REFUNDED
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const ESCROW_STATUSES = [
  "NONE",
  "DEPOSIT_HELD",
  "FULL_HELD",
  "DISPUTED_FROZEN",
  "PENDING_SETTLEMENT",
  "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
  "RELEASED_TO_HOST",
  "REFUNDED",
] as const;

export type EscrowStatus = (typeof ESCROW_STATUSES)[number];

export const DISPUTE_OUTCOMES = [
  "NONE",
  "PENDING",
  "REJECTED_0_PERCENT",
  "PARTIAL_REFUND",
  "FULL_REFUND",
] as const;

export type DisputeOutcome = (typeof DISPUTE_OUTCOMES)[number];

export const CANCEL_REQUEST_STATUSES = [
  "NONE",
  "PENDING",
  "APPROVED",
  "REJECTED",
  "SUPERSEDED",
] as const;

export type CancelRequestStatus = (typeof CANCEL_REQUEST_STATUSES)[number];

export const BOOKING_STATUS_ACTIONS = [
  "HOST_ACCEPT",
  "HOST_CANCEL_UNPAID",
  "HOST_REQUEST_CANCEL",
  "ADMIN_APPROVE_HOST_CANCEL",
  "ADMIN_REJECT_HOST_CANCEL",
  "TRAVELER_SIMULATE_DEPOSIT_PAYMENT",
  "TRAVELER_SIMULATE_BALANCE_PAYMENT",
  "TRAVELER_CANCEL",
  "TRAVELER_CONFIRM_COMPLETION",
  "TRAVELER_OPEN_DISPUTE",
  "ADMIN_RESOLVE_DISPUTE",
  "ADMIN_CONFIRM_SETTLEMENT",
  "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
] as const;

export type BookingStatusAction = (typeof BOOKING_STATUS_ACTIONS)[number];

export const PG_INT4_MAX = 2_147_483_647;
export const HOURS_72_MS = 72 * 60 * 60 * 1000;
const BEIJING_UTC_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * 3-Dimensional Fulfillment State Machine (Batch 2):
 * Fulfillment status is strictly separated from dispute outcome and simulated funds/escrow status.
 * No new action writes status = REFUNDED (legacy read-only terminal only).
 */
const ALLOWED_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  SUBMITTED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["DEPOSIT_PAID", "CANCELLED"],
  DEPOSIT_PAID: ["BALANCE_PAID", "CANCELLED"],
  BALANCE_PAID: ["COMPLETED", "DISPUTED", "CANCELLED"],
  DISPUTED: ["DISPUTE_RESOLVED"],
  DISPUTE_RESOLVED: [],
  COMPLETED: [],
  CANCELLED: [],
  REFUNDED: [],
};

export function isValidBookingStatus(status: string): status is BookingStatus {
  return (BOOKING_STATUSES as readonly string[]).includes(status);
}

export function isValidBookingStatusAction(
  action: string
): action is BookingStatusAction {
  return (BOOKING_STATUS_ACTIONS as readonly string[]).includes(action);
}

export function canTransitionBooking(
  from: BookingStatus,
  to: BookingStatus
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function getAllowedNextStatuses(
  from: BookingStatus
): readonly BookingStatus[] {
  return ALLOWED_TRANSITIONS[from];
}

export function isValidPgInt(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= PG_INT4_MAX
  );
}

export function splitDepositAndBalance(
  totalCny: number,
  depositRatio = 0.3
): { depositCny: number; balanceCny: number } {
  const depositCny = Math.round(totalCny * depositRatio);
  const balanceCny = Math.max(0, totalCny - depositCny);
  return { depositCny, balanceCny };
}

/**
 * Pure integer Half-Up partial refund calculator (CNY integer yuan).
 * Enforces PG INT4 range, refundPercent in [1..99], and strict 0 < refund < paidAmountCny.
 * Never silently downgrades to 0% or upgrades to 100%.
 */
export function calculatePartialRefundCny(
  paidAmountCny: number,
  refundPercent: number,
  totalCny?: number
): { ok: true; refundAmountCny: number } | { ok: false; reason: string } {
  if (
    !Number.isInteger(paidAmountCny) ||
    paidAmountCny <= 0 ||
    paidAmountCny > PG_INT4_MAX
  ) {
    return { ok: false, reason: "INVALID_PAID_AMOUNT" };
  }
  if (
    totalCny !== undefined &&
    (!Number.isInteger(totalCny) ||
      totalCny <= 0 ||
      totalCny > PG_INT4_MAX ||
      paidAmountCny > totalCny)
  ) {
    return { ok: false, reason: "PAID_AMOUNT_EXCEEDS_TOTAL" };
  }
  if (
    !Number.isInteger(refundPercent) ||
    refundPercent < 1 ||
    refundPercent > 99
  ) {
    return { ok: false, reason: "INVALID_REFUND_PERCENT" };
  }

  const refundAmountCny = Math.floor((paidAmountCny * refundPercent + 50) / 100);
  if (
    !Number.isInteger(refundAmountCny) ||
    refundAmountCny <= 0 ||
    refundAmountCny >= paidAmountCny ||
    refundAmountCny > PG_INT4_MAX
  ) {
    return { ok: false, reason: "INVALID_PARTIAL_REFUND_AMOUNT" };
  }

  return { ok: true, refundAmountCny };
}

/**
 * Parses BookingRequest.date (YYYY-MM-DD) and startTime (HH:mm) into exact UTC
 * epoch milliseconds for Beijing Time (UTC+8, no DST) using pure numeric Date.UTC
 * arithmetic. Fails closed (returns null) on non-strings, invalid calendar dates,
 * or invalid clock times.
 */
export function parseBeijingServiceStartUtcMs(
  dateRaw: unknown,
  startTimeRaw: unknown
): number | null {
  if (typeof dateRaw !== "string" || typeof startTimeRaw !== "string") {
    return null;
  }
  const dateStr = dateRaw.trim();
  const timeStr = startTimeRaw.trim();
  if (!isValidCalendarDate(dateStr) || !isValidClockTime(timeStr)) {
    return null;
  }

  const [year, month, day] = dateStr.split("-").map(Number);
  const [hour, minute] = timeStr.split(":").map(Number);
  const utcMs =
    Date.UTC(year, month - 1, day, hour, minute, 0, 0) - BEIJING_UTC_OFFSET_MS;
  return Number.isFinite(utcMs) ? utcMs : null;
}

export interface CancelPolicyResult {
  validSchedule: boolean;
  cancellable: boolean;
  ruleCode:
    | "BR-05-FREE"
    | "BR-05-FULL_DEPOSIT"
    | "BR-05-NO_DEPOSIT_REFUND"
    | "BR-05-FULL_PAID_REFUND"
    | "BR-05-BALANCE_REFUND_KEEP_DEPOSIT"
    | "BR-05-SERVICE_ALREADY_STARTED"
    | "BR-05-NOT_CANCELLABLE"
    | "BR-05-INVALID_AMOUNTS"
    | "BR-05-INVALID_SCHEDULE";
  diffMs: number | null;
  hoursBeforeService: number;
  refundAmountCny: number;
  retainedAmountCny: number;
  targetStatus: "CANCELLED";
  targetEscrowStatus:
    | "NONE"
    | "REFUNDED"
    | "PENDING_SETTLEMENT"
    | "PARTIALLY_REFUNDED_PENDING_SETTLEMENT";
  freeRescheduleEligible: boolean;
  summaryEn: string;
  summaryZh: string;
}

/**
 * 72-hour Beijing Time (UTC+8) cancellation rule (Q1-B compliant):
 * - SUBMITTED / CONFIRMED (unpaid): free cancel, refund = 0, escrow = NONE
 * - Non-cancellable / terminal statuses: fail-closed (cancellable = false)
 * - DEPOSIT_PAID / BALANCE_PAID with diffMs <= 0: blocked (service already started)
 * - DEPOSIT_PAID >= 72h: simulated full deposit refund, escrow = REFUNDED
 * - DEPOSIT_PAID < 72h (0 < diffMs < 72h): deposit retained pending settlement (refund = 0, NEVER fallback to deposit)
 * - BALANCE_PAID >= 72h: simulated full paid refund, escrow = REFUNDED
 * - BALANCE_PAID < 72h (0 < diffMs < 72h, Q1-B): deposit retained pending settlement, balanceCny simulated refund
 */
export function evaluateCancelPolicy(params: {
  status: BookingStatus;
  totalCny: number;
  depositCny: number;
  balanceCny?: number;
  paidAmountCny?: number;
  serviceDate: unknown;
  startTime: unknown;
  now?: Date;
}): CancelPolicyResult {
  const now = params.now ?? new Date();
  const balanceCny =
    params.balanceCny ?? Math.max(0, params.totalCny - params.depositCny);

  if (params.status === "SUBMITTED" || params.status === "CONFIRMED") {
    const startUtcMs = parseBeijingServiceStartUtcMs(
      params.serviceDate,
      params.startTime
    );
    const diffMs =
      startUtcMs !== null && Number.isFinite(now.getTime())
        ? startUtcMs - now.getTime()
        : null;
    return {
      validSchedule: startUtcMs !== null,
      cancellable: true,
      ruleCode: "BR-05-FREE",
      diffMs,
      hoursBeforeService:
        diffMs !== null ? Math.floor(diffMs / (60 * 60 * 1000)) : 0,
      refundAmountCny: 0,
      retainedAmountCny: 0,
      targetStatus: "CANCELLED",
      targetEscrowStatus: "NONE",
      freeRescheduleEligible: true,
      summaryEn: "No deposit paid yet — free to cancel anytime with zero fee.",
      summaryZh: "尚未支付定金 — 随时可免费取消，0 元扣费。",
    };
  }

  // Fail-closed for all non-cancellable / terminal statuses
  if (params.status !== "DEPOSIT_PAID" && params.status !== "BALANCE_PAID") {
    return {
      validSchedule: false,
      cancellable: false,
      ruleCode: "BR-05-NOT_CANCELLABLE",
      diffMs: null,
      hoursBeforeService: 0,
      refundAmountCny: 0,
      retainedAmountCny: 0,
      targetStatus: "CANCELLED",
      targetEscrowStatus: "NONE",
      freeRescheduleEligible: false,
      summaryEn:
        "Booking status is not eligible for traveler cancellation.",
      summaryZh: "当前订单状态不可由游客取消。",
    };
  }

  const serviceStartUtcMs = parseBeijingServiceStartUtcMs(
    params.serviceDate,
    params.startTime
  );
  if (serviceStartUtcMs === null || !Number.isFinite(now.getTime())) {
    return {
      validSchedule: false,
      cancellable: false,
      ruleCode: "BR-05-INVALID_SCHEDULE",
      diffMs: null,
      hoursBeforeService: 0,
      refundAmountCny: 0,
      retainedAmountCny: 0,
      targetStatus: "CANCELLED",
      targetEscrowStatus: "PENDING_SETTLEMENT",
      freeRescheduleEligible: false,
      summaryEn:
        "Service schedule is missing or invalid; automatic refund calculation is blocked.",
      summaryZh: "服务开始时间缺失或无效，系统已阻断自动退款核算。",
    };
  }

  const diffMs = serviceStartUtcMs - now.getTime();
  const hoursBeforeService = Math.floor(diffMs / (60 * 60 * 1000));

  // Block paid self-cancellation once service start time has been reached/passed
  if (diffMs <= 0) {
    const paidForDisplay =
      params.paidAmountCny ??
      (params.status === "BALANCE_PAID" ? params.totalCny : params.depositCny);
    return {
      validSchedule: true,
      cancellable: false,
      ruleCode: "BR-05-SERVICE_ALREADY_STARTED",
      diffMs,
      hoursBeforeService,
      refundAmountCny: 0,
      retainedAmountCny: Math.max(0, paidForDisplay),
      targetStatus: "CANCELLED",
      targetEscrowStatus: "PENDING_SETTLEMENT",
      freeRescheduleEligible: false,
      summaryEn:
        "Service start time has already passed; paid cancellation is no longer available. Use completion confirmation or open a dispute instead.",
      summaryZh:
        "服务开始时间已到或已过，已付款订单不可自助取消；请使用完工确认或发起争议处理。",
    };
  }

  const isAtLeast72h = diffMs >= HOURS_72_MS;

  if (params.status === "BALANCE_PAID") {
    const paid = params.paidAmountCny ?? params.totalCny;
    if (
      !isValidPgInt(params.totalCny) ||
      !isValidPgInt(params.depositCny) ||
      !isValidPgInt(balanceCny) ||
      !isValidPgInt(paid) ||
      params.totalCny <= 0 ||
      params.totalCny !== params.depositCny + balanceCny ||
      paid !== params.totalCny
    ) {
      return {
        validSchedule: true,
        cancellable: false,
        ruleCode: "BR-05-INVALID_AMOUNTS",
        diffMs,
        hoursBeforeService,
        refundAmountCny: 0,
        retainedAmountCny: 0,
        targetStatus: "CANCELLED",
        targetEscrowStatus: "PENDING_SETTLEMENT",
        freeRescheduleEligible: false,
        summaryEn:
          "Paid amount or deposit/balance split is inconsistent; automatic refund calculation is blocked.",
        summaryZh: "实付金额或定金/尾款拆分不一致，系统已阻断自动退款核算。",
      };
    }

    if (isAtLeast72h) {
      return {
        validSchedule: true,
        cancellable: true,
        ruleCode: "BR-05-FULL_PAID_REFUND",
        diffMs,
        hoursBeforeService,
        refundAmountCny: paid,
        retainedAmountCny: 0,
        targetStatus: "CANCELLED",
        targetEscrowStatus: "REFUNDED",
        freeRescheduleEligible: true,
        summaryEn:
          "72+ hours before start (Beijing Time): 100% simulated refund of cumulative paid amount (deposit + balance).",
        summaryZh:
          "距服务开始 ≥ 72 小时（北京时间）：全额模拟退还累计已付金额（定金 + 尾款，模拟台账记录）。",
      };
    }

    // Q1-B (< 72h): strictly requires positive depositCny and positive balanceCny
    if (params.depositCny <= 0 || balanceCny <= 0 || balanceCny >= paid) {
      return {
        validSchedule: true,
        cancellable: false,
        ruleCode: "BR-05-INVALID_AMOUNTS",
        diffMs,
        hoursBeforeService,
        refundAmountCny: 0,
        retainedAmountCny: 0,
        targetStatus: "CANCELLED",
        targetEscrowStatus: "PENDING_SETTLEMENT",
        freeRescheduleEligible: false,
        summaryEn:
          "Deposit and balance must both be strictly positive for Q1-B partial balance refund.",
        summaryZh: "定金与尾款均须大于 0 才可执行不足 72 小时退尾款留定金规则。",
      };
    }

    return {
      validSchedule: true,
      cancellable: true,
      ruleCode: "BR-05-BALANCE_REFUND_KEEP_DEPOSIT",
      diffMs,
      hoursBeforeService,
      refundAmountCny: balanceCny,
      retainedAmountCny: params.depositCny,
      targetStatus: "CANCELLED",
      targetEscrowStatus: "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
      freeRescheduleEligible: false,
      summaryEn:
        "Within 72 hours of start (Q1-B): 70% escrow balance is recorded as simulated refund; 30% deposit is retained pending settlement confirmation.",
      summaryZh:
        "距服务开始不足 72 小时：退还 70% 已付尾款（模拟退款记录），保留 30% 定金待平台独立结算确认。",
    };
  }

  // DEPOSIT_PAID
  const depositPaid = params.paidAmountCny ?? params.depositCny;
  if (
    !isValidPgInt(params.totalCny) ||
    !isValidPgInt(params.depositCny) ||
    !isValidPgInt(balanceCny) ||
    !isValidPgInt(depositPaid) ||
    params.depositCny <= 0 ||
    params.totalCny !== params.depositCny + balanceCny ||
    depositPaid !== params.depositCny
  ) {
    return {
      validSchedule: true,
      cancellable: false,
      ruleCode: "BR-05-INVALID_AMOUNTS",
      diffMs,
      hoursBeforeService,
      refundAmountCny: 0,
      retainedAmountCny: 0,
      targetStatus: "CANCELLED",
      targetEscrowStatus: "PENDING_SETTLEMENT",
      freeRescheduleEligible: false,
      summaryEn:
        "Deposit payment amount is inconsistent; automatic refund calculation is blocked.",
      summaryZh: "定金实付金额不一致，系统已阻断自动退款核算。",
    };
  }

  if (isAtLeast72h) {
    return {
      validSchedule: true,
      cancellable: true,
      ruleCode: "BR-05-FULL_DEPOSIT",
      diffMs,
      hoursBeforeService,
      refundAmountCny: depositPaid,
      retainedAmountCny: 0,
      targetStatus: "CANCELLED",
      targetEscrowStatus: "REFUNDED",
      freeRescheduleEligible: true,
      summaryEn:
        "72+ hours before start (Beijing Time): 100% simulated refund of paid deposit (or 1 free reschedule).",
      summaryZh:
        "距服务开始 ≥ 72 小时（北京时间）：100% 模拟退还已付定金（模拟台账记录，或免费改期 1 次）。",
    };
  }

  return {
    validSchedule: true,
    cancellable: true,
    ruleCode: "BR-05-NO_DEPOSIT_REFUND",
    diffMs,
    hoursBeforeService,
    refundAmountCny: 0,
    retainedAmountCny: depositPaid,
    targetStatus: "CANCELLED",
    targetEscrowStatus: "PENDING_SETTLEMENT",
    freeRescheduleEligible: false,
    summaryEn:
      "Within 72 hours of start: 30% deposit is non-refundable (retained pending settlement confirmation); remaining 70% balance is waived.",
    summaryZh:
      "距服务开始不足 72 小时：30% 定金不予退还（待平台独立结算确认），剩余 70% 尾款免收。",
  };
}

export function buildDefaultTaxiCard(citySlug: string) {
  if (citySlug === "beijing") {
    return {
      meetingPointEn: "Exit B, Gulou Dajie Metro Station (Line 2/8), Beijing",
      meetingPointZh: "北京鼓楼大街地铁站 B 口（旧鼓楼大街侧）",
      driverNoteZh:
        "师傅您好，请送我去【北京鼓楼大街地铁站 B 口】，谢谢！",
    };
  }
  if (citySlug === "changsha") {
    return {
      meetingPointEn: "Exit 2, Wuyi Square Metro Station (Line 1/2), Changsha",
      meetingPointZh: "长沙五一广场地铁站 2 号口（黄兴路步行街北口）",
      driverNoteZh:
        "师傅您好，请送我去【长沙五一广场地铁站 2 号口附近】，谢谢！",
    };
  }
  return {
    meetingPointEn: "Exit 3, Changshu Road Metro Station (Line 1/7), Shanghai",
    meetingPointZh: "上海常熟路地铁站 3 号口（淮海中路侧）",
    driverNoteZh:
      "师傅您好，请送我去【上海常熟路地铁站 3 号口（淮海中路与常熟路交叉口）】，谢谢！",
  };
}

export interface SlotRecord {
  date: string;
  startTime: string;
  durationHours: number;
  status: string;
}

function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function hasSlotConflict(
  existing: SlotRecord[],
  candidate: { date: string; startTime: string; durationHours: number }
): boolean {
  const activeStatuses = new Set([
    "SUBMITTED",
    "CONFIRMED",
    "DEPOSIT_PAID",
    "BALANCE_PAID",
  ]);
  const candStart = toMinutes(candidate.startTime);
  const candEnd = candStart + candidate.durationHours * 60;

  return existing.some((b) => {
    if (!activeStatuses.has(b.status)) return false;
    if (b.date !== candidate.date) return false;
    const existStart = toMinutes(b.startTime);
    const existEnd = existStart + b.durationHours * 60;
    return candStart < existEnd && existStart < candEnd;
  });
}

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
const BOOKING_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function validateIdempotencyKey(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!IDEMPOTENCY_KEY_REGEX.test(trimmed)) return null;
  return trimmed;
}

export function isValidCalendarDate(dateStr: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function isValidClockTime(timeStr: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr);
  if (!match) return false;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

export function isBookingIntervalWithinDay(
  startTime: string,
  durationHours: number
): boolean {
  if (!isValidClockTime(startTime)) return false;
  if (!Number.isInteger(durationHours) || durationHours <= 0) return false;
  const startMinutes = toMinutes(startTime);
  const endMinutes = startMinutes + durationHours * 60;
  return endMinutes <= 24 * 60;
}

export function isServiceStartInFuture(
  dateStr: string,
  startTime: string,
  now: Date = new Date()
): boolean {
  const serviceStartUtcMs = parseBeijingServiceStartUtcMs(dateStr, startTime);
  return (
    serviceStartUtcMs !== null &&
    Number.isFinite(now.getTime()) &&
    serviceStartUtcMs > now.getTime()
  );
}

export function generateBookingCode(now: Date = new Date()): string {
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < bytes.length; i++) {
    suffix += BOOKING_CODE_ALPHABET[bytes[i] % BOOKING_CODE_ALPHABET.length];
  }
  return `CM-${yyyy}${mm}${dd}-${suffix}`;
}
