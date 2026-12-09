import React from "react";
import Link from "next/link";
import { Locale, normalizeLocale } from "@/lib/i18n";

export default async function HowItWorksPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";

  const steps = isZh
    ? [
        ["01", "选定城市与出行时间", "浏览 6 大热门入境城市页，或直接启动 AI 智能行程规划器定位最适合的城市玩法。"],
        ["02", "挑选匹配的认证向导", "按语言、专长、性别和预算筛选向导，或根据 AI 匹配理由一键查看向导详情。"],
        ["03", "提交预约请求（暂不扣款）", "选择日期、开始时段与体验时长；系统实时检测档期冲突，提交请求时不预先扣费。"],
        ["04", "12 小时内人工与向导确认", "平台运营在后台与向导双重确认档期、会合地点和行程细节，避免沟通误差。"],
        ["05", "透明结算并锁定档期", "双方确认后按 CNY 基准透明锁定订单，平台解锁安全联络方式。"],
        ["06", "安心出行与事后评价", "体验完成后可发表双语评价，帮助后续来华游客建立真实口碑信任。"],
      ]
    : [
        ["01", "Pick your city & timing", "Explore unified city hubs or let our AI Trip Planner suggest the best local rhythm."],
        ["02", "Choose the right vetted Host", "Filter by language, specialty, group capacity, and rate—or review AI Top 3 matches."],
        ["03", "Send a booking request (no upfront charge)", "Select your date, start slot, and duration with automatic slot-conflict prevention."],
        ["04", "12-hour human & Host confirmation", "Our concierge confirms availability and custom preferences directly with your Host."],
        ["05", "Transparent settlement & locked slot", "Once confirmed, settle transparently in CNY and receive verified meeting details."],
        ["06", "Explore locally & leave a review", "Share your experience afterward to help future international travelers choose with confidence."],
      ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-black text-[#13224A] sm:text-4xl">
        {isZh ? "ChinMate 如何运作（6 步完整流程）" : "How ChinMate Works (6 Clear Steps)"}
      </h1>
      <p className="mt-2 text-sm text-[#4B587C]">
        {isZh
          ? "轻履约预约状态机设计，兼顾海外游客决策安心感与本地向导灵活档期。"
          : "Request-first coordination designed for clarity, safety, and flexible local scheduling."}
      </p>

      <div className="mt-8 grid gap-5 md:grid-cols-2">
        {steps.map(([num, title, desc]) => (
          <div
            key={num}
            className="rounded-2xl border border-[#E8E2D9] bg-white p-6 shadow-sm"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#2563EB] text-xs font-extrabold text-white">
              {num}
            </span>
            <h2 className="mt-3 text-lg font-extrabold text-[#13224A]">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4B587C]">{desc}</p>
          </div>
        ))}
      </div>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link
          href={`/${l}/planner`}
          className="rounded-full bg-[#2563EB] px-6 py-3 text-sm font-bold text-white"
        >
          {isZh ? "试用 AI 智能匹配" : "Try AI Host Matcher"}
        </Link>
        <Link
          href={`/${l}/hosts`}
          className="rounded-full border border-[#E8E2D9] bg-white px-6 py-3 text-sm font-bold text-[#13224A]"
        >
          {isZh ? "浏览全部向导" : "Browse All Hosts"}
        </Link>
      </div>
    </div>
  );
}
