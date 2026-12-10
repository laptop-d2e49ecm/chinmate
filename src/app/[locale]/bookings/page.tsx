import React from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { Locale, normalizeLocale } from "@/lib/i18n";
import { isDemoAuthEnabled, isDemoPaymentsEnabled } from "@/lib/runtime-mode";
import { BookingStatus, evaluateCancelPolicy } from "@/domain/booking";
import { buildUncertainCancelPolicyPreview } from "@/lib/booking-api-serializer";
import { BookingsClient } from "@/components/BookingsClient";

export const dynamic = "force-dynamic";

export default async function BookingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";
  const user = await getCurrentUser();
  const demoAuthEnabled = isDemoAuthEnabled();

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-black text-[#13224A]">
          {isZh ? "请先登录查看我的预约" : "Log in to view your bookings"}
        </h1>
        <p className="mt-2 text-sm text-[#4B587C]">
          {isZh
            ? "登录后可查看预约进度、与本地 Host 站内沟通行程、了解 72 小时退改规则及争议申诉流程。"
            : "Sign in to view your booking status, chat safely with your Local Host, and review 72-hour cancellation and dispute policies."}
        </p>
        <Link
          href={`/${l}/login?next=/${l}/bookings`}
          className="mt-6 inline-block rounded-full bg-[#2563EB] px-6 py-3 text-sm font-bold text-white"
        >
          {demoAuthEnabled
            ? isZh
              ? "前往登录（演示环境支持身份切换）"
              : "Go to Log in (Demo Role Switcher Available)"
            : isZh
            ? "前往登录"
            : "Go to Log in"}
        </Link>
      </div>
    );
  }

  const rows = await prisma.bookingRequest.findMany({
    where: user.role === "ADMIN" ? {} : { travelerId: user.id },
    include: {
      host: { include: { city: true } },
      messages: {
        include: { sender: { select: { preferredName: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const hydrated = rows.map((r) => ({
    id: r.id,
    bookingCode: r.bookingCode,
    date: r.date,
    startTime: r.startTime,
    durationHours: r.durationHours,
    guests: r.guests,
    totalCny: r.totalCny,
    depositCny: r.depositCny,
    balanceCny: r.balanceCny,
    paidAmountCny: r.paidAmountCny,
    paidAmountBackfillUncertain: r.paidAmountBackfillUncertain,
    displayCurrency: r.displayCurrency,
    notes: r.notes,
    status: r.status,
    escrowStatus: r.escrowStatus,
    meetingPointEn: r.meetingPointEn,
    meetingPointZh: r.meetingPointZh,
    driverNoteZh: r.driverNoteZh,
    disputeReason: r.disputeReason,
    disputeOutcome: r.disputeOutcome,
    disputeResolutionNote: r.disputeResolutionNote,
    refundAmountCny: r.refundAmountCny,
    cancelRequestStatus: r.cancelRequestStatus,
    cancelRequestReason: r.cancelRequestReason,
    cancelReviewNote: r.cancelReviewNote,
    host: {
      id: r.host.id,
      displayName: r.host.displayName,
      avatarUrl: r.host.avatarUrl,
      city: { nameEn: r.host.city.nameEn, nameZh: r.host.city.nameZh },
    },
    cancelPolicy: r.paidAmountBackfillUncertain
      ? buildUncertainCancelPolicyPreview()
      : evaluateCancelPolicy({
          status: r.status as BookingStatus,
          totalCny: r.totalCny,
          depositCny: r.depositCny,
          balanceCny: r.balanceCny,
          paidAmountCny: r.paidAmountCny,
          serviceDate: r.date,
          startTime: r.startTime,
        }),
    messages: r.messages.map((m) => ({
      ...m,
      createdAt: m.createdAt.toISOString(),
    })),
  }));

  const demoPaymentsEnabled = isDemoPaymentsEnabled();

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-[#13224A]">
            {isZh ? "我的预约 · 定金锁档与担保托管" : "My Bookings & Platform Escrow"}
          </h1>
          <p className="mt-1.5 text-sm text-[#4B587C]">
            {isZh
              ? `当前登录：${user.preferredName}`
              : `Signed in as ${user.preferredName}`}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/${l}/hosts`}
            className="rounded-full bg-[#2563EB] px-5 py-2 text-xs font-bold text-white"
          >
            {isZh ? "+ 预约新本地 Host" : "+ Find Another Host"}
          </Link>
        </div>
      </div>

      <BookingsClient
        locale={l}
        initialBookings={hydrated}
        demoPaymentsEnabled={demoPaymentsEnabled}
      />
    </div>
  );
}
