import { describe, expect, it } from "vitest";
import {
  canTransitionBooking,
  evaluateCancelPolicy,
  hasSlotConflict,
  splitDepositAndBalance,
} from "@/domain/booking";
import { convertFromCny, formatPriceFromCny } from "@/domain/currency";
import {
  extractInterestsFromText,
  rankHostsForTrip,
  HostCandidate,
} from "@/domain/planner";

describe("v1.2 Deposit & Escrow State Machine", () => {
  it("allows valid deposit + escrow lifecycle transitions", () => {
    expect(canTransitionBooking("SUBMITTED", "CONFIRMED")).toBe(true);
    expect(canTransitionBooking("CONFIRMED", "DEPOSIT_PAID")).toBe(true);
    expect(canTransitionBooking("DEPOSIT_PAID", "BALANCE_PAID")).toBe(true);
    expect(canTransitionBooking("BALANCE_PAID", "COMPLETED")).toBe(true);
    expect(canTransitionBooking("BALANCE_PAID", "DISPUTED")).toBe(true);
    expect(canTransitionBooking("DISPUTED", "REFUNDED")).toBe(true);
  });

  it("blocks illegal transitions and terminal reversals", () => {
    expect(canTransitionBooking("SUBMITTED", "DEPOSIT_PAID")).toBe(false);
    expect(canTransitionBooking("COMPLETED", "REFUNDED")).toBe(false);
    expect(canTransitionBooking("CANCELLED", "CONFIRMED")).toBe(false);
  });

  it("splits 30% deposit and 70% balance cleanly with exact CNY sum", () => {
    const split = splitDepositAndBalance(640, 0.3);
    expect(split.depositCny).toBe(192);
    expect(split.balanceCny).toBe(448);
    expect(split.depositCny + split.balanceCny).toBe(640);
  });
});

describe("Simplified 72-Hour 2-Tier Cancellation Policy (BR-05)", () => {
  const fixedNow = new Date("2026-12-10T09:00:00+08:00");

  it("cancels free before deposit is paid", () => {
    const res = evaluateCancelPolicy({
      status: "CONFIRMED",
      totalCny: 640,
      depositCny: 192,
      serviceDate: "2026-12-12",
      startTime: "09:00",
      now: fixedNow,
    });
    expect(res.ruleCode).toBe("BR-05-FREE");
    expect(res.refundAmountCny).toBe(0);
    expect(res.targetStatus).toBe("CANCELLED");
  });

  it("refunds 100% deposit when cancelled >= 72h ahead", () => {
    const res = evaluateCancelPolicy({
      status: "DEPOSIT_PAID",
      totalCny: 640,
      depositCny: 192,
      serviceDate: "2026-12-15",
      startTime: "09:00",
      now: fixedNow,
    });
    expect(res.ruleCode).toBe("BR-05-FULL_DEPOSIT");
    expect(res.refundAmountCny).toBe(192);
    expect(res.targetStatus).toBe("REFUNDED");
    expect(res.freeRescheduleEligible).toBe(true);
  });

  it("keeps deposit and waives balance when cancelled < 72h ahead", () => {
    const res = evaluateCancelPolicy({
      status: "DEPOSIT_PAID",
      totalCny: 640,
      depositCny: 192,
      serviceDate: "2026-12-12",
      startTime: "09:00",
      now: fixedNow,
    });
    expect(res.ruleCode).toBe("BR-05-NO_DEPOSIT_REFUND");
    expect(res.refundAmountCny).toBe(0);
    expect(res.targetStatus).toBe("CANCELLED");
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
