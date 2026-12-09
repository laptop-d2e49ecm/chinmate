import React from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { Locale, normalizeLocale } from "@/lib/i18n";
import { BookingStatus, evaluateCancelPolicy } from "@/domain/booking";
import { BookingsClient } from "@/components/BookingsClient";

export default async function BookingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";
  const user = await getCurrentUser();

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-black text-[#13224A]">
          {isZh ? "请先登录查看我的预约" : "Log in to view your bookings"}
        </h1>
        <p className="mt-2 text-sm text-[#4B587C]">
          {isZh
            ? "登录后可体验 30% 定金锁档、解锁双语打车卡、支付 70% 担保托管尾款、站内向导聊天以及体验不符争议申诉。"
            : "Sign in to pay 30% deposit, unlock your bilingual Taxi Card, chat with your Host, and test Platform Escrow protection."}
        </p>
        <Link
          href={`/${l}/login?next=/${l}/bookings`}
          className="mt-6 inline-block rounded-full bg-[#2563EB] px-6 py-3 text-sm font-bold text-white"
        >
          {isZh ? "前往登录（支持一键 3 身份切换）" : "Go to Log in (One-Click 3-Role Switcher)"}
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
    displayCurrency: r.displayCurrency,
    notes: r.notes,
    status: r.status,
    escrowStatus: r.escrowStatus,
    meetingPointEn: r.meetingPointEn,
    meetingPointZh: r.meetingPointZh,
    driverNoteZh: r.driverNoteZh,
    disputeReason: r.disputeReason,
    refundAmountCny: r.refundAmountCny,
    host: {
      id: r.host.id,
      displayName: r.host.displayName,
      avatarUrl: r.host.avatarUrl,
      city: { nameEn: r.host.city.nameEn, nameZh: r.host.city.nameZh },
    },
    cancelPolicy: evaluateCancelPolicy({
      status: r.status as BookingStatus,
      totalCny: r.totalCny,
      depositCny: r.depositCny,
      serviceDate: r.date,
      startTime: r.startTime,
    }),
    messages: r.messages.map((m) => ({
      ...m,
      createdAt: m.createdAt.toISOString(),
    })),
  }));

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-[#13224A]">
            {isZh ? "我的预约 · 定金锁档与担保托管" : "My Bookings & Platform Escrow"}
          </h1>
          <p className="mt-1.5 text-sm text-[#4B587C]">
            {isZh
              ? `当前登录：${user.preferredName}（下方已预置 4 个不同阶段的演示单，可直接点按钮体验全链路！）`
              : `Signed in as ${user.preferredName} (demo bookings across every lifecycle stage are preloaded below!)`}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/${l}/login`}
            className="rounded-full border border-[#E8E2D9] bg-white px-4 py-2 text-xs font-bold text-[#13224A]"
          >
            {isZh ? "切向导 / 管理员视角" : "Switch Role"}
          </Link>
          <Link
            href={`/${l}/hosts`}
            className="rounded-full bg-[#2563EB] px-5 py-2 text-xs font-bold text-white"
          >
            {isZh ? "+ 预约新向导" : "+ Find Another Host"}
          </Link>
        </div>
      </div>

      <BookingsClient locale={l} initialBookings={hydrated} />
    </div>
  );
}
