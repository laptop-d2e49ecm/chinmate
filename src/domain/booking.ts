export const BOOKING_STATUSES = [
  "SUBMITTED",
  "CONFIRMED",
  "DEPOSIT_PAID",
  "BALANCE_PAID",
  "DISPUTED",
  "COMPLETED",
  "CANCELLED",
  "REFUNDED",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/**
 * v1.2 Deposit + Platform Escrow State Machine:
 * - SUBMITTED -> CONFIRMED (Host accepts) | CANCELLED
 * - CONFIRMED -> DEPOSIT_PAID (Traveler pays 30% deposit, unlocks Taxi Card) | CANCELLED
 * - DEPOSIT_PAID -> BALANCE_PAID (Traveler pays 70% balance into Escrow) | REFUNDED (>=72h) | CANCELLED (<72h)
 * - BALANCE_PAID -> COMPLETED (Traveler confirms / releases Escrow) | DISPUTED (Traveler freezes Escrow) | REFUNDED (Host cancel/force majeure)
 * - DISPUTED -> REFUNDED (Admin partial/full refund) | COMPLETED (Admin resolves & releases to Host)
 */
const ALLOWED_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  SUBMITTED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["DEPOSIT_PAID", "CANCELLED"],
  DEPOSIT_PAID: ["BALANCE_PAID", "REFUNDED", "CANCELLED"],
  BALANCE_PAID: ["COMPLETED", "DISPUTED", "REFUNDED"],
  DISPUTED: ["REFUNDED", "COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  REFUNDED: [],
};

export function isValidBookingStatus(status: string): status is BookingStatus {
  return (BOOKING_STATUSES as readonly string[]).includes(status);
}

export function canTransitionBooking(
  from: BookingStatus,
  to: BookingStatus
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function getAllowedNextStatuses(from: BookingStatus): readonly BookingStatus[] {
  return ALLOWED_TRANSITIONS[from];
}

export function splitDepositAndBalance(
  totalCny: number,
  depositRatio = 0.3
): { depositCny: number; balanceCny: number } {
  const depositCny = Math.round(totalCny * depositRatio);
  const balanceCny = Math.max(0, totalCny - depositCny);
  return { depositCny, balanceCny };
}

export interface CancelPolicyResult {
  ruleCode: "BR-05-FREE" | "BR-05-FULL_DEPOSIT" | "BR-05-NO_DEPOSIT_REFUND";
  hoursBeforeService: number;
  refundAmountCny: number;
  targetStatus: "CANCELLED" | "REFUNDED";
  freeRescheduleEligible: boolean;
  summaryEn: string;
  summaryZh: string;
}

/**
 * Simplified 72-hour 2-tier cancellation rule (Beijing Time UTC+8):
 * - Before deposit paid: free cancel (0 charge)
 * - >= 72h before service: 100% deposit refund (or 1 free reschedule)
 * - < 72h before service: deposit non-refundable (compensates Host), balance waived
 */
export function evaluateCancelPolicy(params: {
  status: BookingStatus;
  totalCny: number;
  depositCny: number;
  serviceDate: string;
  startTime: string;
  now?: Date;
}): CancelPolicyResult {
  const now = params.now ?? new Date();
  const serviceStart = new Date(`${params.serviceDate}T${params.startTime}:00+08:00`);
  const hoursBeforeService = Math.floor(
    (serviceStart.getTime() - now.getTime()) / (1000 * 60 * 60)
  );

  if (params.status === "SUBMITTED" || params.status === "CONFIRMED") {
    return {
      ruleCode: "BR-05-FREE",
      hoursBeforeService,
      refundAmountCny: 0,
      targetStatus: "CANCELLED",
      freeRescheduleEligible: true,
      summaryEn: "No deposit paid yet — free to cancel anytime with zero fee.",
      summaryZh: "尚未支付定金 — 随时可免费取消，0 元扣费。",
    };
  }

  if (hoursBeforeService >= 72) {
    const refundable =
      params.status === "BALANCE_PAID" ? params.totalCny : params.depositCny;
    return {
      ruleCode: "BR-05-FULL_DEPOSIT",
      hoursBeforeService,
      refundAmountCny: refundable,
      targetStatus: "REFUNDED",
      freeRescheduleEligible: true,
      summaryEn:
        "72+ hours before start (Beijing Time): 100% full refund of paid deposit (or 1 free reschedule).",
      summaryZh:
        "距服务开始 ≥ 72 小时（北京时间）：100% 全额退还已付定金（或免费改期 1 次）。",
    };
  }

  return {
    ruleCode: "BR-05-NO_DEPOSIT_REFUND",
    hoursBeforeService,
    refundAmountCny: 0,
    targetStatus: "CANCELLED",
    freeRescheduleEligible: false,
    summaryEn:
      "Within 72 hours of start: 30% deposit is non-refundable (compensates Host's locked slot); remaining 70% balance is waived.",
    summaryZh:
      "距服务开始不足 72 小时：30% 定金不予退还（补偿向导锁档损失），剩余 70% 尾款免收。",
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
  if (!isValidCalendarDate(dateStr) || !isValidClockTime(startTime)) {
    return false;
  }
  const serviceStart = new Date(`${dateStr}T${startTime}:00+08:00`);
  return (
    Number.isFinite(serviceStart.getTime()) &&
    serviceStart.getTime() > now.getTime()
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
