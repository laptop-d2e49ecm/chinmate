import { describe, expect, it } from "vitest";
import {
  calculatePartialRefundCny,
  canTransitionBooking,
  evaluateCancelPolicy,
  hasSlotConflict,
  parseBeijingServiceStartUtcMs,
  PG_INT4_MAX,
  splitDepositAndBalance,
} from "@/domain/booking";
import { convertFromCny, formatPriceFromCny } from "@/domain/currency";
import {
  extractInterestsFromText,
  rankHostsForTrip,
  HostCandidate,
} from "@/domain/planner";

describe("v2 3-Dimensional Deposit, Escrow & Dispute State Machine", () => {
  it("allows valid fulfillment lifecycle transitions and decouples REFUNDED from fulfillment status", () => {
    expect(canTransitionBooking("SUBMITTED", "CONFIRMED")).toBe(true);
    expect(canTransitionBooking("CONFIRMED", "DEPOSIT_PAID")).toBe(true);
    expect(canTransitionBooking("DEPOSIT_PAID", "BALANCE_PAID")).toBe(true);
    expect(canTransitionBooking("BALANCE_PAID", "COMPLETED")).toBe(true);
    expect(canTransitionBooking("BALANCE_PAID", "DISPUTED")).toBe(true);
    expect(canTransitionBooking("BALANCE_PAID", "CANCELLED")).toBe(true);
    expect(canTransitionBooking("DISPUTED", "DISPUTE_RESOLVED")).toBe(true);
    expect(canTransitionBooking("DISPUTED", "COMPLETED")).toBe(false);
    expect(canTransitionBooking("DISPUTED", "REFUNDED")).toBe(false);
  });

  it("blocks illegal transitions and terminal reversals", () => {
    expect(canTransitionBooking("SUBMITTED", "DEPOSIT_PAID")).toBe(false);
    expect(canTransitionBooking("COMPLETED", "REFUNDED")).toBe(false);
    expect(canTransitionBooking("CANCELLED", "CONFIRMED")).toBe(false);
    expect(canTransitionBooking("DISPUTE_RESOLVED", "COMPLETED")).toBe(false);
  });

  it("splits 30% deposit and 70% balance cleanly with exact CNY sum", () => {
    const split = splitDepositAndBalance(640, 0.3);
    expect(split.depositCny).toBe(192);
    expect(split.balanceCny).toBe(448);
    expect(split.depositCny + split.balanceCny).toBe(640);
  });

  it("calculates pure integer Half-Up partial refunds and rejects boundary/out-of-range results", () => {
    expect(calculatePartialRefundCny(800, 50, 800)).toEqual({
      ok: true,
      refundAmountCny: 400,
    });
    // Half-Up check: 101 * 50 = 5050 -> (5050 + 50) / 100 = 51
    expect(calculatePartialRefundCny(101, 50, 101)).toEqual({
      ok: true,
      refundAmountCny: 51,
    });
    // PG INT4 max boundary (no overflow)
    expect(calculatePartialRefundCny(PG_INT4_MAX, 50, PG_INT4_MAX)).toEqual({
      ok: true,
      refundAmountCny: Math.floor((PG_INT4_MAX * 50 + 50) / 100),
    });
    // Rounding to 0 or full paidAmountCny MUST fail (never auto-convert to 0% or 100%)
    expect(calculatePartialRefundCny(10, 1, 10)).toEqual({
      ok: false,
      reason: "INVALID_PARTIAL_REFUND_AMOUNT",
    });
    expect(calculatePartialRefundCny(10, 99, 10)).toEqual({
      ok: false,
      reason: "INVALID_PARTIAL_REFUND_AMOUNT",
    });
    expect(calculatePartialRefundCny(PG_INT4_MAX + 1, 50)).toEqual({
      ok: false,
      reason: "INVALID_PAID_AMOUNT",
    });
    expect(calculatePartialRefundCny(500, 0, 500)).toEqual({
      ok: false,
      reason: "INVALID_REFUND_PERCENT",
    });
    expect(calculatePartialRefundCny(500, 100, 500)).toEqual({
      ok: false,
      reason: "INVALID_REFUND_PERCENT",
    });
  });
});

describe("72-Hour Beijing Time Cancellation Policy (Q1-B & Exact UTC Boundary)", () => {
  const fixedNow = new Date("2026-12-10T09:00:00+08:00");

  it("parses Beijing Time purely numerically and rejects non-strings or invalid dates/times", () => {
    expect(parseBeijingServiceStartUtcMs("2026-12-13", "09:00")).toBe(
      Date.UTC(2026, 11, 13, 1, 0, 0, 0)
    );
    expect(parseBeijingServiceStartUtcMs("2026-02-31", "09:00")).toBeNull();
    expect(parseBeijingServiceStartUtcMs("2026-12-13", "25:99")).toBeNull();
    expect(parseBeijingServiceStartUtcMs(null, "09:00")).toBeNull();
    expect(parseBeijingServiceStartUtcMs(new Date(), "09:00")).toBeNull();
  });

  it("cancels free before deposit is paid", () => {
    const res = evaluateCancelPolicy({
      status: "CONFIRMED",
      totalCny: 640,
      depositCny: 192,
      balanceCny: 448,
      paidAmountCny: 0,
      serviceDate: "2026-12-12",
      startTime: "09:00",
      now: fixedNow,
    });
    expect(res.ruleCode).toBe("BR-05-FREE");
    expect(res.refundAmountCny).toBe(0);
    expect(res.targetStatus).toBe("CANCELLED");
    expect(res.targetEscrowStatus).toBe("NONE");
  });

  it("refunds 100% deposit at exact 72h00m00s and keeps deposit at 71h59m59s", () => {
    const exact72h = evaluateCancelPolicy({
      status: "DEPOSIT_PAID",
      totalCny: 640,
      depositCny: 192,
      balanceCny: 448,
      paidAmountCny: 192,
      serviceDate: "2026-12-13",
      startTime: "09:00",
      now: fixedNow,
    });
    expect(exact72h.ruleCode).toBe("BR-05-FULL_DEPOSIT");
    expect(exact72h.refundAmountCny).toBe(192);
    expect(exact72h.targetStatus).toBe("CANCELLED");
    expect(exact72h.targetEscrowStatus).toBe("REFUNDED");

    const oneSecShort = evaluateCancelPolicy({
      status: "DEPOSIT_PAID",
      totalCny: 640,
      depositCny: 192,
      balanceCny: 448,
      paidAmountCny: 192,
      serviceDate: "2026-12-13",
      startTime: "09:00",
      now: new Date(fixedNow.getTime() + 1000),
    });
    expect(oneSecShort.ruleCode).toBe("BR-05-NO_DEPOSIT_REFUND");
    expect(oneSecShort.refundAmountCny).toBe(0);
    expect(oneSecShort.targetStatus).toBe("CANCELLED");
    expect(oneSecShort.targetEscrowStatus).toBe("PENDING_SETTLEMENT");
  });

  it("applies Q1-B for BALANCE_PAID < 72h (refund balanceCny, retain depositCny) and full refund at >= 72h", () => {
    const fullPaid72h = evaluateCancelPolicy({
      status: "BALANCE_PAID",
      totalCny: 800,
      depositCny: 240,
      balanceCny: 560,
      paidAmountCny: 800,
      serviceDate: "2026-12-13",
      startTime: "09:00",
      now: fixedNow,
    });
    expect(fullPaid72h.ruleCode).toBe("BR-05-FULL_PAID_REFUND");
    expect(fullPaid72h.refundAmountCny).toBe(800);
    expect(fullPaid72h.targetStatus).toBe("CANCELLED");
    expect(fullPaid72h.targetEscrowStatus).toBe("REFUNDED");

    const under72hQ1B = evaluateCancelPolicy({
      status: "BALANCE_PAID",
      totalCny: 800,
      depositCny: 240,
      balanceCny: 560,
      paidAmountCny: 800,
      serviceDate: "2026-12-12",
      startTime: "09:00",
      now: fixedNow,
    });
    expect(under72hQ1B.ruleCode).toBe("BR-05-BALANCE_REFUND_KEEP_DEPOSIT");
    expect(under72hQ1B.refundAmountCny).toBe(560);
    expect(under72hQ1B.retainedAmountCny).toBe(240);
    expect(under72hQ1B.targetStatus).toBe("CANCELLED");
    expect(under72hQ1B.targetEscrowStatus).toBe(
      "PARTIALLY_REFUNDED_PENDING_SETTLEMENT"
    );
  });

  it("blocks automatic refund policy when schedule is invalid", () => {
    const invalid = evaluateCancelPolicy({
      status: "DEPOSIT_PAID",
      totalCny: 640,
      depositCny: 192,
      balanceCny: 448,
      paidAmountCny: 192,
      serviceDate: "2026-02-31",
      startTime: "09:00",
      now: fixedNow,
    });
    expect(invalid.validSchedule).toBe(false);
    expect(invalid.cancellable).toBe(false);
    expect(invalid.ruleCode).toBe("BR-05-INVALID_SCHEDULE");
  });

  it("blocks paid self-cancellation once service start time is reached or passed (diffMs <= 0)", () => {
    const atExactStart = evaluateCancelPolicy({
      status: "BALANCE_PAID",
      totalCny: 800,
      depositCny: 240,
      balanceCny: 560,
      paidAmountCny: 800,
      serviceDate: "2026-12-10",
      startTime: "09:00",
      now: fixedNow,
    });
    expect(atExactStart.validSchedule).toBe(true);
    expect(atExactStart.cancellable).toBe(false);
    expect(atExactStart.ruleCode).toBe("BR-05-SERVICE_ALREADY_STARTED");
    expect(atExactStart.refundAmountCny).toBe(0);

    const afterStart = evaluateCancelPolicy({
      status: "DEPOSIT_PAID",
      totalCny: 640,
      depositCny: 192,
      balanceCny: 448,
      paidAmountCny: 192,
      serviceDate: "2026-12-10",
      startTime: "08:59",
      now: fixedNow,
    });
    expect(afterStart.validSchedule).toBe(true);
    expect(afterStart.cancellable).toBe(false);
    expect(afterStart.ruleCode).toBe("BR-05-SERVICE_ALREADY_STARTED");
    expect(afterStart.refundAmountCny).toBe(0);
  });

  it("fails closed for non-cancellable statuses and invalid Q1-B zero-balance splits", () => {
    for (const terminalStatus of [
      "DISPUTED",
      "DISPUTE_RESOLVED",
      "COMPLETED",
      "CANCELLED",
      "REFUNDED",
    ] as const) {
      const res = evaluateCancelPolicy({
        status: terminalStatus,
        totalCny: 640,
        depositCny: 192,
        balanceCny: 448,
        paidAmountCny: 640,
        serviceDate: "2026-12-20",
        startTime: "09:00",
        now: fixedNow,
      });
      expect(res.cancellable, terminalStatus).toBe(false);
      expect(res.ruleCode, terminalStatus).toBe("BR-05-NOT_CANCELLABLE");
      expect(res.refundAmountCny, terminalStatus).toBe(0);
    }

    const zeroBalance = evaluateCancelPolicy({
      status: "BALANCE_PAID",
      totalCny: 640,
      depositCny: 640,
      balanceCny: 0,
      paidAmountCny: 640,
      serviceDate: "2026-12-12",
      startTime: "09:00",
      now: fixedNow,
    });
    expect(zeroBalance.cancellable).toBe(false);
    expect(zeroBalance.ruleCode).toBe("BR-05-INVALID_AMOUNTS");
    expect(zeroBalance.targetEscrowStatus).not.toBe(
      "PARTIALLY_REFUNDED_PENDING_SETTLEMENT"
    );
  });
});

describe("Slot Conflict Prevention", () => {
  const existing = [
    { date: "2026-12-22", startTime: "09:00", durationHours: 4, status: "DEPOSIT_PAID" },
    { date: "2026-12-22", startTime: "15:00", durationHours: 3, status: "CANCELLED" },
  ];

  it("detects overlapping active bookings and ignores cancelled slots", () => {
    expect(
      hasSlotConflict(existing, { date: "2026-12-22", startTime: "11:00", durationHours: 3 })
    ).toBe(true);
    expect(
      hasSlotConflict(existing, { date: "2026-12-22", startTime: "15:00", durationHours: 3 })
    ).toBe(false);
  });
});

describe("Currency Conversion", () => {
  it("preserves integer CNY and converts USD cleanly", () => {
    expect(convertFromCny(160, "CNY")).toBe(160);
    expect(formatPriceFromCny(1000, "USD")).toBe("$138");
  });
});

describe("AI Trip & Host Matcher (3 Cities + Cultural Companion Boost)", () => {
  const hosts: HostCandidate[] = [
    {
      id: "h-owen-cs",
      displayName: "Owen Chen",
      hostTier: "CULTURAL_COMPANION",
      citySlug: "changsha",
      cityNameEn: "Changsha",
      cityNameZh: "长沙",
      taglineEn: "Chu-Han walks & Hunan Museum prep",
      taglineZh: "楚汉人文漫步与湘博陪行协助",
      languages: ["English", "Mandarin"],
      specialties: ["history", "culture", "family"],
      hourlyRateCny: 155,
      maxGuests: 5,
      responseHours: 4,
      avatarUrl: "/images/hosts/host-8.svg",
      avgRating: 5,
      reviewCount: 2,
    },
    {
      id: "h-claire-sh",
      displayName: "Claire Lin",
      hostTier: "CITY_HOST",
      citySlug: "shanghai",
      cityNameEn: "Shanghai",
      cityNameZh: "上海",
      taglineEn: "Art Deco lanes",
      taglineZh: "老弄堂建筑",
      languages: ["English", "Mandarin"],
      specialties: ["architecture", "food"],
      hourlyRateCny: 160,
      maxGuests: 4,
      responseHours: 4,
      avatarUrl: "/images/hosts/host-1.svg",
      avgRating: 5,
      reviewCount: 1,
    },
  ];

  it("detects Changsha museum history intent and prioritizes Cultural Companion", () => {
    expect(extractInterestsFromText("我想去长沙看马王堆博物馆和吃湘菜")).toContain("history");
    const ranked = rankHostsForTrip(hosts, {
      citySlug: "changsha",
      days: 2,
      guests: 3,
      budgetPerHourCny: 180,
      languages: ["English"],
      interests: ["history", "family"],
      freeText: "Hunan Museum Mawangdui",
      locale: "zh-CN",
    });
    expect(ranked[0].host.id).toBe("h-owen-cs");
    expect(ranked[0].reasons.some((r) => r.includes("深度人文同行者"))).toBe(true);
  });
});
