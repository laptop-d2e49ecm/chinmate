import React from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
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

  if (!user || user.role !== "ADMIN") {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-black text-[#13224A]">
          {isZh ? "需要管理员权限访问运营后台" : "Admin Access Required"}
        </h1>
        <p className="mt-2 text-sm text-[#4B587C]">
          {isZh
            ? "请在登录页点击“运营后台登录”一键体验预约状态机流转、向导上下架和人工咨询工单。"
            : "Use the one-click Demo Admin button on the login page to manage booking state transitions, host screening, and concierge inquiries."}
        </p>
        <Link
          href={`/${l}/login?next=/${l}/admin`}
          className="mt-6 inline-block rounded-full bg-[#13224A] px-6 py-3 text-sm font-bold text-white"
        >
          {isZh ? "前往管理员登录" : "Log in as Demo Admin"}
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
            ? "在这里可以演练完整的双边预约状态机流转（SUBMITTED → REVIEWING → CONFIRMED → PAID → COMPLETED）、管理向导审核状态并处理游客咨询。"
            : "Drive the booking state machine end-to-end, manage Host approval status, and review incoming concierge inquiries."}
        </p>
      </div>

      <AdminConsoleClient
        locale={l}
        initialBookings={bookings}
        initialHosts={hosts}
        initialInquiries={inquiries.map((i) => ({
          ...i,
          createdAt: i.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
