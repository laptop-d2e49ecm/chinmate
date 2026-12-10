import React from "react";
import Link from "next/link";
import { Award, BadgeCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { isDemoAuthEnabled } from "@/lib/runtime-mode";
import { HOST_TIER_LABELS, Locale, normalizeHostTier, normalizeLocale } from "@/lib/i18n";
import { HostDashboardClient } from "@/components/HostDashboardClient";

export default async function HostDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";
  const user = await getCurrentUser();
  const demoAuthEnabled = isDemoAuthEnabled();

  if (!user || user.role !== "HOST") {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-black text-[#13224A]">
          {isZh ? "请使用向导身份登录工作台" : "Sign in as a Host to open Host Workspace"}
        </h1>
        <p className="mt-2 text-sm text-[#4B587C]">
          {demoAuthEnabled
            ? isZh
              ? "在登录页点击「向导 · Claire」体验接单确认、查看平台模拟托管资金以及站内直接与游客沟通行程。"
              : "Use the demo Host option on the login page to accept incoming bookings, chat safely with travelers, and track simulated escrowed payouts."
            : isZh
            ? "请使用已认证的本地 Host 账号登录，以处理游客预约、站内沟通及查看托管状态。"
            : "Sign in with your Host account to manage incoming traveler requests, chat on-platform, and review escrow status."}
        </p>
        <Link
          href={`/${l}/login?next=/${l}/host-dashboard`}
          className="mt-6 inline-block rounded-full bg-amber-600 px-6 py-3 text-sm font-bold text-white"
        >
          {demoAuthEnabled
            ? isZh
              ? "前往登录（演示环境支持向导切换）"
              : "Go to Log in (Demo Host Available)"
            : isZh
            ? "前往向导登录"
            : "Log in as Host"}
        </Link>
      </div>
    );
  }

  const hostProfile = await prisma.hostProfile.findUnique({
    where: { userId: user.id },
    include: { city: true },
  });

  const bookings = hostProfile
    ? await prisma.bookingRequest.findMany({
        where: { hostId: hostProfile.id },
        include: {
          traveler: { select: { preferredName: true, email: true } },
          messages: {
            include: { sender: { select: { preferredName: true } } },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      })
    : [];

  const normalizedTier = normalizeHostTier(hostProfile?.hostTier);
  const tierMeta = HOST_TIER_LABELS[normalizedTier];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-bold text-amber-900">
            {normalizedTier === "CULTURAL_COMPANION" ? (
              <Award className="h-3.5 w-3.5" />
            ) : (
              <BadgeCheck className="h-3.5 w-3.5" />
            )}
            {tierMeta[l]} ·{" "}
            {hostProfile
              ? isZh
                ? hostProfile.city.nameZh
                : hostProfile.city.nameEn
              : ""}
          </span>
          <h1 className="mt-2 text-3xl font-black text-[#13224A]">
            {isZh
              ? `向导工作台 · ${user.preferredName}`
              : `Host Workspace · ${user.preferredName}`}
          </h1>
          <p className="mt-1 text-sm text-[#4B587C]">
            {isZh
              ? "直接确认/婉拒游客预约请求，在站内安全沟通行程细节，实时查看平台担保托管资金。"
              : "Accept or decline incoming traveler requests, chat directly on-platform, and track escrowed payouts."}
          </p>
        </div>

        <Link
          href={`/${l}/login`}
          className="rounded-full border border-[#E8E2D9] bg-white px-4 py-2 text-xs font-bold text-[#13224A] hover:border-[#2563EB]"
        >
          {isZh ? "切换游客 / 管理员视角" : "Switch Role"}
        </Link>
      </div>

      <HostDashboardClient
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
          refundAmountCny: b.refundAmountCny,
          paidAmountBackfillUncertain: b.paidAmountBackfillUncertain,
          notes: b.notes,
          status: b.status,
          escrowStatus: b.escrowStatus,
          disputeOutcome: b.disputeOutcome,
          cancelRequestStatus: b.cancelRequestStatus,
          cancelRequestReason: b.cancelRequestReason,
          cancelReviewNote: b.cancelReviewNote,
          settledAt: b.settledAt ? b.settledAt.toISOString() : null,
          traveler: b.traveler,
          messages: b.messages.map((m) => ({
            ...m,
            createdAt: m.createdAt.toISOString(),
          })),
        }))}
      />
    </div>
  );
}
