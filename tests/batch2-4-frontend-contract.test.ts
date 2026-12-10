import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetCurrentUser,
  mockIsDemoAuthEnabled,
  mockIsDemoPaymentsEnabled,
  mockPrisma,
} = vi.hoisted(() => ({
  mockGetCurrentUser: vi.fn(),
  mockIsDemoAuthEnabled: vi.fn(),
  mockIsDemoPaymentsEnabled: vi.fn(),
  mockPrisma: {
    bookingRequest: { findMany: vi.fn() },
    hostProfile: { findUnique: vi.fn(), findMany: vi.fn() },
    conciergeInquiry: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mockGetCurrentUser,
}));

vi.mock("@/lib/runtime-mode", () => ({
  isDemoAuthEnabled: mockIsDemoAuthEnabled,
  isDemoPaymentsEnabled: mockIsDemoPaymentsEnabled,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/components/CurrencyProvider", () => ({
  useCurrency: () => ({
    currency: "CNY",
    setCurrency: vi.fn(),
    formatPrice: (cny: number) => `¥${cny}`,
  }),
}));

vi.mock("@/components/OrderChatBox", () => ({
  OrderChatBox: () => React.createElement("div", { "data-testid": "chat-box" }),
}));

import { buildUncertainCancelPolicyPreview } from "@/lib/booking-api-serializer";
import {
  buildStaleCancelPolicyAfterPayment,
  canAdminConfirmIndependentSettlement,
  fetchAuthoritativeBookingById,
  getTravelerCancelButtonState,
  isHostPaidActiveForCancelRequest,
  isHostUnpaidBooking,
  parseCustomDisputeRefundPercent,
  parseReconcileAmountInput,
  resolveCancelPolicyAfterSimulatedPayment,
} from "@/lib/booking-ui-helpers";
import BookingsPage from "@/app/[locale]/bookings/page";
import HostDashboardPage from "@/app/[locale]/host-dashboard/page";
import AdminPage from "@/app/[locale]/admin/page";
import { BookingsClient, BookingItem } from "@/components/BookingsClient";
import {
  HostBookingItem,
  HostDashboardClient,
} from "@/components/HostDashboardClient";
import {
  AdminBooking,
  AdminConsoleClient,
} from "@/components/AdminConsoleClient";

function makeBaseBookingItem(overrides: Partial<BookingItem> = {}): BookingItem {
  return {
    id: "bk-trav-1",
    bookingCode: "CM-20270615-AAA111",
    date: "2027-06-15",
    startTime: "09:00",
    durationHours: 4,
    guests: 2,
    totalCny: 800,
    depositCny: 240,
    balanceCny: 560,
    paidAmountCny: 800,
    paidAmountBackfillUncertain: false,
    displayCurrency: "CNY",
    notes: "",
    status: "BALANCE_PAID",
    escrowStatus: "FULL_HELD",
    meetingPointEn: "Exit 2",
    meetingPointZh: "2号口",
    driverNoteZh: "",
    disputeReason: "",
    disputeOutcome: "NONE",
    disputeResolutionNote: "",
    refundAmountCny: 0,
    cancelRequestStatus: "NONE",
    cancelRequestReason: "",
    cancelReviewNote: "",
    host: {
      id: "host-1",
      displayName: "Claire Lin",
      avatarUrl: "/avatar.png",
      city: { nameEn: "Shanghai", nameZh: "上海" },
    },
    cancelPolicy: {
      validSchedule: true,
      cancellable: true,
      ruleCode: "BR-05-FULL_PAID_REFUND",
      diffMs: 100 * 3600 * 1000,
      hoursBeforeService: 100,
      refundAmountCny: 800,
      retainedAmountCny: 0,
      targetStatus: "CANCELLED",
      targetEscrowStatus: "REFUNDED",
      freeRescheduleEligible: true,
      summaryEn: "Full simulated refund",
      summaryZh: "全额模拟退款",
    },
    messages: [],
    ...overrides,
  };
}

function makeBaseAdminBooking(
  overrides: Partial<AdminBooking> = {}
): AdminBooking {
  return {
    id: "bk-adm-1",
    bookingCode: "CM-20270615-ADM001",
    date: "2027-06-15",
    startTime: "09:00",
    durationHours: 4,
    guests: 2,
    totalCny: 800,
    depositCny: 240,
    balanceCny: 560,
    paidAmountCny: 800,
    paidAmountBackfillUncertain: false,
    status: "DISPUTE_RESOLVED",
    escrowStatus: "PENDING_SETTLEMENT",
    disputeReason: "Late arrival",
    disputeOutcome: "REJECTED_0_PERCENT",
    disputeResolutionNote: "Evidence did not show fault",
    disputeResolvedBy: "admin-1",
    disputeResolvedAt: "2026-12-10T10:00:00.000Z",
    refundAmountCny: 0,
    cancelRequestStatus: "NONE",
    cancelRequestReason: "",
    cancelReviewedBy: null,
    cancelReviewedAt: null,
    cancelReviewNote: "",
    reassignmentRequired: false,
    settledBy: null,
    settledAt: null,
    settlementNote: "",
    reconciledBy: null,
    reconciledAt: null,
    reconciliationNote: "",
    traveler: { preferredName: "Alice", email: "alice@example.com" },
    host: {
      displayName: "Claire Lin",
      city: { nameEn: "Shanghai", nameZh: "上海" },
    },
    ...overrides,
  };
}

describe("Batch 2.4 Frontend-Backend Contract Alignment Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsDemoAuthEnabled.mockReturnValue(false);
    mockIsDemoPaymentsEnabled.mockReturnValue(false);
  });

  describe("1. Traveler SSR uncertain preview block, cancel button state & post-payment refresh", () => {
    it("blocks refund preview calculation in SSR BookingsPage when paidAmountBackfillUncertain is true", async () => {
      mockGetCurrentUser.mockResolvedValue({
        id: "trav-1",
        role: "TRAVELER",
        preferredName: "Alice",
        email: "alice@example.com",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValue([
        {
          id: "bk-uncertain-1",
          bookingCode: "CM-UNCERTAIN-001",
          date: "2027-06-15",
          startTime: "09:00",
          durationHours: 4,
          guests: 2,
          totalCny: 800,
          depositCny: 240,
          balanceCny: 560,
          paidAmountCny: 800, // placeholder value that must NOT be evaluated
          paidAmountBackfillUncertain: true,
          displayCurrency: "CNY",
          notes: "",
          status: "BALANCE_PAID",
          escrowStatus: "FULL_HELD",
          meetingPointEn: "",
          meetingPointZh: "",
          driverNoteZh: "",
          disputeReason: "",
          disputeOutcome: "NONE",
          disputeResolutionNote: "",
          refundAmountCny: 0,
          cancelRequestStatus: "NONE",
          cancelRequestReason: "",
          cancelReviewNote: "",
          host: {
            id: "host-1",
            displayName: "Claire Lin",
            avatarUrl: "/avatar.png",
            city: { nameEn: "Shanghai", nameZh: "上海" },
          },
          messages: [],
        },
      ]);

      const pageElement = await BookingsPage({
        params: Promise.resolve({ locale: "zh-CN" }),
      });
      const html = renderToStaticMarkup(pageElement);

      expect(html).toContain("该历史订单实付金额尚未完成管理员人工核账");
      expect(html).toContain("历史实付待人工核账（暂不可取消）");
      expect(html).toContain("历史模拟实付金额待管理员人工核账");
      expect(html).not.toContain("≥72h 全额模拟退款");
      expect(html).not.toContain("<72h 退尾款");
    });

    it("never shows misleading <72h cancel copy when service already started or schedule invalid", () => {
      const startedStateZh = getTravelerCancelButtonState(
        {
          status: "BALANCE_PAID",
          paidAmountBackfillUncertain: false,
          cancelPolicy: {
            ...makeBaseBookingItem().cancelPolicy,
            cancellable: false,
            ruleCode: "BR-05-SERVICE_ALREADY_STARTED",
          },
        },
        true
      );
      expect(startedStateZh.visible).toBe(true);
      expect(startedStateZh.disabled).toBe(true);
      expect(startedStateZh.label).toContain("服务时间已到");
      expect(startedStateZh.label).not.toContain("72h");

      const uncertainStateEn = getTravelerCancelButtonState(
        {
          status: "DEPOSIT_PAID",
          paidAmountBackfillUncertain: true,
          cancelPolicy: buildUncertainCancelPolicyPreview(),
        },
        false
      );
      expect(uncertainStateEn.disabled).toBe(true);
      expect(uncertainStateEn.label).toContain("Reconciliation Required");
      expect(uncertainStateEn.label).not.toContain("72h");

      // Render BookingsClient and confirm cancel button is disabled and shows cancelReviewNote
      const html = renderToStaticMarkup(
        React.createElement(BookingsClient, {
          locale: "zh-CN",
          demoPaymentsEnabled: false,
          initialBookings: [
            makeBaseBookingItem({
              cancelRequestStatus: "REJECTED",
              cancelRequestReason: "Schedule conflict",
              cancelReviewNote: "Admin confirmed Host can still fulfill.",
              cancelPolicy: {
                ...makeBaseBookingItem().cancelPolicy,
                cancellable: false,
                ruleCode: "BR-05-SERVICE_ALREADY_STARTED",
              },
            }),
          ],
        })
      );
      expect(html).toContain("服务时间已到/已开始（不可自助取消）");
      expect(html).toContain("Admin confirmed Host can still fulfill.");
      expect(html).not.toContain("<72h 退尾款");
    });

    it("refreshes authoritative booking & fresh cancelPolicy from GET /api/bookings after simulated payment", async () => {
      const freshCancelPolicy = {
        validSchedule: true,
        cancellable: true,
        ruleCode: "BR-05-NO_DEPOSIT_REFUND",
        diffMs: 24 * 3600 * 1000,
        hoursBeforeService: 24,
        refundAmountCny: 0,
        retainedAmountCny: 240,
        targetStatus: "CANCELLED",
        targetEscrowStatus: "PENDING_SETTLEMENT",
        freeRescheduleEligible: false,
        summaryEn: "Within 72h deposit retained",
        summaryZh: "不足72小时定金不退",
      };
      const mockFetch = vi.fn(async () =>
        new Response(
          JSON.stringify({
            bookings: [
              {
                id: "bk-pay-1",
                status: "DEPOSIT_PAID",
                escrowStatus: "DEPOSIT_HELD",
                paidAmountCny: 240,
                cancelPolicy: freshCancelPolicy,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      ) as unknown as typeof fetch;

      const updated = await fetchAuthoritativeBookingById("bk-pay-1", mockFetch);
      expect(mockFetch).toHaveBeenCalledWith("/api/bookings", {
        cache: "no-store",
      });
      expect(updated?.status).toBe("DEPOSIT_PAID");
      expect((updated?.cancelPolicy as { ruleCode: string }).ruleCode).toBe(
        "BR-05-NO_DEPOSIT_REFUND"
      );

      // Non-200, non-JSON, network error, or missing booking ID MUST fail closed (never retain stale pre-payment cancelPolicy)
      const failedCases: Array<typeof fetch> = [
        vi.fn(
          async () => new Response("Service Unavailable", { status: 503 })
        ) as unknown as typeof fetch,
        vi.fn(
          async () =>
            new Response("<html>502 Bad Gateway</html>", {
              status: 200,
              headers: { "Content-Type": "text/html" },
            })
        ) as unknown as typeof fetch,
        vi.fn(async () => {
          throw new Error("ECONNRESET");
        }) as unknown as typeof fetch,
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({ bookings: [{ id: "other-booking", cancelPolicy: freshCancelPolicy }] }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            )
        ) as unknown as typeof fetch,
      ];

      for (const badFetch of failedCases) {
        const refreshed = await fetchAuthoritativeBookingById("bk-pay-1", badFetch);
        expect(refreshed).toBeNull();
        const fallbackPolicy = resolveCancelPolicyAfterSimulatedPayment(refreshed);
        expect(fallbackPolicy.cancellable).toBe(false);
        expect(fallbackPolicy.staleAfterPayment).toBe(true);
        expect(fallbackPolicy.refundAmountCny).toBe(0);

        const btnState = getTravelerCancelButtonState(
          {
            status: "DEPOSIT_PAID",
            paidAmountBackfillUncertain: false,
            cancelPolicy: fallbackPolicy,
          },
          true
        );
        expect(btnState.visible).toBe(true);
        expect(btnState.disabled).toBe(true);
        expect(btnState.label).toContain("请刷新页面同步最新退改规则");
        expect(btnState.label).not.toContain("72h");
        expect(btnState.label).not.toContain("免费取消");
      }

      // Render BookingsClient with staleAfterPayment policy and confirm cancel button is disabled with reload prompt
      const staleHtml = renderToStaticMarkup(
        React.createElement(BookingsClient, {
          locale: "zh-CN",
          demoPaymentsEnabled: true,
          initialBookings: [
            makeBaseBookingItem({
              status: "DEPOSIT_PAID",
              escrowStatus: "DEPOSIT_HELD",
              paidAmountCny: 240,
              cancelPolicy: buildStaleCancelPolicyAfterPayment(),
            }),
          ],
        })
      );
      expect(staleHtml).toContain("请刷新页面同步最新退改规则");
      expect(staleHtml).toContain("支付成功后未能从服务端刷新最新退改规则");
      expect(staleHtml).not.toContain("免费取消预约请求");
      expect(staleHtml).not.toContain("<72h");
    });
  });

  describe("2. Host preconditions & UI alignment", () => {
    const baseHostBooking: HostBookingItem = {
      id: "bk-host-1",
      bookingCode: "CM-HOST-001",
      date: "2027-06-15",
      startTime: "09:00",
      durationHours: 4,
      guests: 2,
      totalCny: 800,
      depositCny: 240,
      balanceCny: 560,
      paidAmountCny: 0,
      refundAmountCny: 0,
      paidAmountBackfillUncertain: false,
      notes: "City walk",
      status: "SUBMITTED",
      escrowStatus: "NONE",
      disputeOutcome: "NONE",
      cancelRequestStatus: "NONE",
      cancelRequestReason: "",
      cancelReviewNote: "",
      settledAt: null,
      traveler: { preferredName: "Alice", email: "alice@example.com" },
      messages: [],
    };

    it("enforces exact backend preconditions for isHostUnpaidBooking and isHostPaidActiveForCancelRequest", () => {
      expect(isHostUnpaidBooking(baseHostBooking)).toBe(true);
      expect(
        isHostUnpaidBooking({ ...baseHostBooking, escrowStatus: "DEPOSIT_HELD" })
      ).toBe(false);
      expect(
        isHostUnpaidBooking({
          ...baseHostBooking,
          paidAmountBackfillUncertain: true,
        })
      ).toBe(false);
      expect(
        isHostUnpaidBooking({ ...baseHostBooking, paidAmountCny: 240 })
      ).toBe(false);

      // Paid active valid combos: DEPOSIT_PAID+DEPOSIT_HELD (paid=deposit) or BALANCE_PAID+FULL_HELD (paid=total)
      const validDepositPaid: HostBookingItem = {
        ...baseHostBooking,
        status: "DEPOSIT_PAID",
        escrowStatus: "DEPOSIT_HELD",
        paidAmountCny: 240,
      };
      expect(isHostPaidActiveForCancelRequest(validDepositPaid)).toBe(true);
      expect(
        isHostPaidActiveForCancelRequest({
          ...validDepositPaid,
          cancelRequestStatus: "REJECTED",
        })
      ).toBe(true);
      // Pending, settled, disputed, mismatched escrow, uncertain, or refunded -> MUST be false
      expect(
        isHostPaidActiveForCancelRequest({
          ...validDepositPaid,
          cancelRequestStatus: "PENDING",
        })
      ).toBe(false);
      expect(
        isHostPaidActiveForCancelRequest({
          ...validDepositPaid,
          settledAt: "2026-12-10T00:00:00.000Z",
        })
      ).toBe(false);
      expect(
        isHostPaidActiveForCancelRequest({
          ...validDepositPaid,
          paidAmountBackfillUncertain: true,
        })
      ).toBe(false);
      expect(
        isHostPaidActiveForCancelRequest({
          ...validDepositPaid,
          escrowStatus: "NONE",
        })
      ).toBe(false);
      expect(
        isHostPaidActiveForCancelRequest({
          ...validDepositPaid,
          paidAmountCny: 100, // does not match depositCny
        })
      ).toBe(false);
    });

    it("renders reconciliation notice, cancelRequestReason, cancelReviewNote, and simulated refund disclaimer", () => {
      const html = renderToStaticMarkup(
        React.createElement(HostDashboardClient, {
          locale: "zh-CN",
          initialBookings: [
            {
              ...baseHostBooking,
              status: "CANCELLED",
              escrowStatus: "REFUNDED",
              paidAmountCny: 800,
              refundAmountCny: 800,
              paidAmountBackfillUncertain: true,
              cancelRequestStatus: "APPROVED",
              cancelRequestReason: "Sudden family emergency",
              cancelReviewNote: "Approved full simulated refund",
            },
          ],
        })
      );
      expect(html).toContain("历史订单实付金额尚未完成管理员人工核账");
      expect(html).toContain("Sudden family emergency");
      expect(html).toContain("Approved full simulated refund");
      expect(html).toContain("已记录模拟退款 ¥800 CNY");
      expect(html).toContain("非现实银行到账");
      expect(html).not.toContain("取消未收款预约并释放档期");
    });
  });

  describe("3. Admin reconciliation validation, settlement 4-combo preconditions & UI alignment", () => {
    it("strictly validates historical reconciliation amount as non-empty integer within 0..totalCny", () => {
      expect(parseReconcileAmountInput("", 800)).toEqual({
        valid: false,
        reason: "EMPTY",
      });
      expect(parseReconcileAmountInput("   ", 800)).toEqual({
        valid: false,
        reason: "EMPTY",
      });
      expect(parseReconcileAmountInput("120.5", 800)).toEqual({
        valid: false,
        reason: "NOT_INTEGER",
      });
      expect(parseReconcileAmountInput("-10", 800)).toEqual({
        valid: false,
        reason: "NOT_INTEGER",
      });
      expect(parseReconcileAmountInput("801", 800)).toEqual({
        valid: false,
        reason: "OUT_OF_RANGE",
      });
      expect(parseReconcileAmountInput("0", 800)).toEqual({
        valid: true,
        amount: 0,
      });
      expect(parseReconcileAmountInput("800", 800)).toEqual({
        valid: true,
        amount: 800,
      });

      // Custom dispute refund percent (1..99 integer only)
      expect(parseCustomDisputeRefundPercent("0").valid).toBe(false);
      expect(parseCustomDisputeRefundPercent("100").valid).toBe(false);
      expect(parseCustomDisputeRefundPercent("33.5").valid).toBe(false);
      expect(parseCustomDisputeRefundPercent("35")).toEqual({
        valid: true,
        percent: 35,
      });
    });

    it("matches backend ADMIN_CONFIRM_SETTLEMENT 4 allowed combinations 1:1 and rejects invalid states", () => {
      // Combo 1: DISPUTE_RESOLVED + REJECTED_0_PERCENT + PENDING_SETTLEMENT + full paid
      expect(canAdminConfirmIndependentSettlement(makeBaseAdminBooking())).toBe(
        true
      );
      // Combo 2: DISPUTE_RESOLVED + PARTIAL_REFUND + PARTIALLY_REFUNDED_PENDING_SETTLEMENT + 0 < refund < total
      expect(
        canAdminConfirmIndependentSettlement(
          makeBaseAdminBooking({
            disputeOutcome: "PARTIAL_REFUND",
            escrowStatus: "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
            refundAmountCny: 300,
          })
        )
      ).toBe(true);
      // Combo 3: CANCELLED + NONE + PENDING_SETTLEMENT + paid=deposit + cancelRequest in NONE/REJECTED/SUPERSEDED
      expect(
        canAdminConfirmIndependentSettlement(
          makeBaseAdminBooking({
            status: "CANCELLED",
            disputeOutcome: "NONE",
            escrowStatus: "PENDING_SETTLEMENT",
            paidAmountCny: 240,
            refundAmountCny: 0,
            cancelRequestStatus: "SUPERSEDED",
          })
        )
      ).toBe(true);
      // Combo 4: CANCELLED + NONE + PARTIALLY_REFUNDED_PENDING_SETTLEMENT + paid=total + refund=balance
      expect(
        canAdminConfirmIndependentSettlement(
          makeBaseAdminBooking({
            status: "CANCELLED",
            disputeOutcome: "NONE",
            escrowStatus: "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
            paidAmountCny: 800,
            refundAmountCny: 560,
            cancelRequestStatus: "NONE",
          })
        )
      ).toBe(true);

      // Invalid combinations MUST all return false
      expect(
        canAdminConfirmIndependentSettlement(
          makeBaseAdminBooking({ settledAt: "2026-12-10T11:00:00.000Z" })
        )
      ).toBe(false);
      expect(
        canAdminConfirmIndependentSettlement(
          makeBaseAdminBooking({ settledBy: "admin-1" })
        )
      ).toBe(false);
      expect(
        canAdminConfirmIndependentSettlement(
          makeBaseAdminBooking({ paidAmountBackfillUncertain: true })
        )
      ).toBe(false);
      expect(
        canAdminConfirmIndependentSettlement(
          makeBaseAdminBooking({ disputeOutcome: "NONE" }) // legacy unknown disputeOutcome
        )
      ).toBe(false);
      expect(
        canAdminConfirmIndependentSettlement(
          makeBaseAdminBooking({
            disputeOutcome: "FULL_REFUND",
            escrowStatus: "REFUNDED",
            refundAmountCny: 800,
          })
        )
      ).toBe(false);
      expect(
        canAdminConfirmIndependentSettlement(
          makeBaseAdminBooking({
            status: "CANCELLED",
            disputeOutcome: "NONE",
            escrowStatus: "PENDING_SETTLEMENT",
            paidAmountCny: 240,
            refundAmountCny: 0,
            cancelRequestStatus: "APPROVED", // Host approved cancel is NOT eligible for settlement
          })
        )
      ).toBe(false);
    });

    it("renders Admin management metadata, custom 1-99% input, and updated non-demo SSR copy", async () => {
      // Unauthenticated production SSR pages must NOT advertise demo one-click buttons
      mockGetCurrentUser.mockResolvedValue(null);
      mockIsDemoAuthEnabled.mockReturnValue(false);

      const travUnauthHtml = renderToStaticMarkup(
        await BookingsPage({ params: Promise.resolve({ locale: "zh-CN" }) })
      );
      expect(travUnauthHtml).not.toContain("一键 3 身份切换");

      const hostUnauthHtml = renderToStaticMarkup(
        await HostDashboardPage({ params: Promise.resolve({ locale: "zh-CN" }) })
      );
      expect(hostUnauthHtml).not.toContain("一键切换为演示向导");

      const adminUnauthHtml = renderToStaticMarkup(
        await AdminPage({ params: Promise.resolve({ locale: "zh-CN" }) })
      );
      expect(adminUnauthHtml).not.toContain("运营后台登录");

      // Authenticated AdminPage uses updated 3-dimensional state machine copy (no REVIEWING / PAID)
      mockGetCurrentUser.mockResolvedValue({
        id: "admin-1",
        role: "ADMIN",
        preferredName: "Ops Admin",
        email: "ops@example.com",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValue([]);
      mockPrisma.hostProfile.findMany.mockResolvedValue([]);
      mockPrisma.conciergeInquiry.findMany.mockResolvedValue([]);

      const adminAuthedHtml = renderToStaticMarkup(
        await AdminPage({ params: Promise.resolve({ locale: "zh-CN" }) })
      );
      expect(adminAuthedHtml).not.toContain("REVIEWING");
      expect(adminAuthedHtml).toContain("DISPUTE_RESOLVED");

      // AdminConsoleClient renders management audit metadata and custom 1-99% dispute input
      const consoleHtml = renderToStaticMarkup(
        React.createElement(AdminConsoleClient, {
          locale: "zh-CN",
          initialBookings: [
            makeBaseAdminBooking({
              status: "DISPUTED",
              escrowStatus: "DISPUTED_FROZEN",
              disputeOutcome: "PENDING",
              reassignmentRequired: true,
              reconciledBy: "admin-recon-1",
              reconciledAt: "2026-12-09T08:00:00.000Z",
              reconciliationNote: "Bank ref #42",
              settledBy: "admin-settle-2",
              settledAt: "2026-12-10T09:00:00.000Z",
              settlementNote: "Ledger release #99",
            }),
          ],
          initialHosts: [],
          initialInquiries: [],
        })
      );
      expect(consoleHtml).toContain("需改派向导");
      expect(consoleHtml).toContain("admin-recon-1");
      expect(consoleHtml).toContain("Bank ref #42");
      expect(consoleHtml).toContain("admin-settle-2");
      expect(consoleHtml).toContain("Ledger release #99");
      expect(consoleHtml).toContain("自定义比例 1-99 (%)");
      expect(consoleHtml).toContain("按自定义比例部分模拟退款");
    });
  });
});
