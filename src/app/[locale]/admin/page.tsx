import React from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { isDemoAuthEnabled } from "@/lib/runtime-mode";
import { Locale, normalizeLocale } from "@/lib/i18n";
import { AdminConsoleClient } from "@/components/AdminConsoleClient";

export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";
  const user = await getCurrentUser();
  const demoAuthEnabled = isDemoAuthEnabled();

  if (!user || user.role !== "ADMIN") {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-black text-[#13224A]">
          {isZh ? "需要管理员权限访问运营后台" : "Admin Access Required"}
        </h1>
        <p className="mt-2 text-sm text-[#4B587C]">
          {demoAuthEnabled
            ? isZh
              ? "请在登录页使用演示管理员账号登录，体验争议裁决、Host 取消审批、独立模拟结算与历史核账。"
              : "Use the Demo Admin login on the sign-in page to review disputes, Host cancel requests, independent simulated settlements, and reconciliations."
            : isZh
            ? "请使用管理员账号登录，以处理争议裁决、向导取消审批、资金核账与咨询工单。"
            : "Sign in with an administrator account to handle dispute arbitration, Host cancel reviews, reconciliations, and inquiries."}
        </p>
        <Link
          href={`/${l}/login?next=/${l}/admin`}
          className="mt-6 inline-block rounded-full bg-[#13224A] px-6 py-3 text-sm font-bold text-white"
        >
          {demoAuthEnabled
            ? isZh
              ? "前往登录（演示环境支持管理员切换）"
              : "Go to Log in (Demo Admin Available)"
            : isZh
            ? "前往管理员登录"
            : "Log in as Admin"}
        </Link>
      </div>
    );
  }

  const [bookings, hosts, inquiries] = await Promise.all([
    prisma.bookingRequest.findMany({
      include: {
        traveler: { select: { preferredName: true, email: true } },
        host: {
          select: {
            displayName: true,
            city: { select: { nameEn: true, nameZh: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.hostProfile.findMany({
      include: { city: { select: { nameEn: true, nameZh: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.conciergeInquiry.findMany({
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <span className="rounded-full bg-[#EEF4FF] px-3 py-1 text-xs font-bold text-[#2563EB]">
          {isZh ? "平台运营与状态机控制台" : "Operations & State Machine Console"}
        </span>
        <h1 className="mt-2 text-3xl font-black text-[#13224A]">
          {isZh ? "ChinMate 轻量运营后台" : "ChinMate Admin Console"}
        </h1>
        <p className="mt-1.5 text-sm text-[#4B587C]">
          {isZh
            ? "三维独立状态管理：履约状态（SUBMITTED → CONFIRMED → DEPOSIT_PAID → BALANCE_PAID → COMPLETED / DISPUTED → DISPUTE_RESOLVED / CANCELLED）、争议裁决结果与服务端模拟资金状态分离，支持 Host 取消审批、历史金额核账与独立结算确认。"
            : "3-dimensional operations console separating fulfillment status (SUBMITTED → CONFIRMED → DEPOSIT_PAID → BALANCE_PAID → COMPLETED / DISPUTED → DISPUTE_RESOLVED / CANCELLED), dispute outcome, and simulated funds state."}
        </p>
      </div>

      <AdminConsoleClient
        locale={l}
        initialBookings={bookings.map((b) => ({
          id: b.id,
          bookingCode: b.bookingCode,
          date: b.date,
          startTime: b.startTime,
          durationHours: b.durationHours,
          guests: b.guests,
          totalCny: b.totalCny,
          depositCny: b.depositCny,
          balanceCny: b.balanceCny,
          paidAmountCny: b.paidAmountCny,
          paidAmountBackfillUncertain: b.paidAmountBackfillUncertain,
          status: b.status,
          escrowStatus: b.escrowStatus,
          disputeReason: b.disputeReason,
          disputeOutcome: b.disputeOutcome,
          disputeResolutionNote: b.disputeResolutionNote,
          disputeResolvedBy: b.disputeResolvedBy,
          disputeResolvedAt: b.disputeResolvedAt
            ? b.disputeResolvedAt.toISOString()
            : null,
          refundAmountCny: b.refundAmountCny,
          cancelRequestStatus: b.cancelRequestStatus,
          cancelRequestReason: b.cancelRequestReason,
          cancelReviewedBy: b.cancelReviewedBy,
          cancelReviewedAt: b.cancelReviewedAt
            ? b.cancelReviewedAt.toISOString()
            : null,
          cancelReviewNote: b.cancelReviewNote,
          reassignmentRequired: b.reassignmentRequired,
          settledBy: b.settledBy,
          settledAt: b.settledAt ? b.settledAt.toISOString() : null,
          settlementNote: b.settlementNote,
          reconciledBy: b.reconciledBy,
          reconciledAt: b.reconciledAt ? b.reconciledAt.toISOString() : null,
          reconciliationNote: b.reconciliationNote,
          traveler: b.traveler,
          host: b.host,
        }))}
        initialHosts={hosts}
        initialInquiries={inquiries.map((i) => ({
          ...i,
          createdAt: i.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
