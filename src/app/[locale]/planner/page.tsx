import React from "react";
import { Locale, normalizeLocale } from "@/lib/i18n";
import { queryCitiesWithCounts } from "@/lib/queries";
import { AiPlannerClient } from "@/components/AiPlannerClient";

export default async function PlannerPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ city?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";

  const cities = await queryCitiesWithCounts();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 max-w-3xl">
        <h1 className="text-3xl font-black text-[#13224A] sm:text-4xl">
          {isZh
            ? "AI 智能向导匹配与行程规划器"
            : "AI Trip & Local Host Matcher"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#4B587C] sm:text-base">
          {isZh
            ? "输入目的地、天数、预算和偏好，系统结合多维度可解释匹配算法与自然语言意图提取，为你推荐最契合的 Top 3 认证向导并生成逐日轻量行程。"
            : "Share your destination, days, budget, and vibe. Our explainable matching engine ranks the Top 3 vetted local Hosts with clear reasoning and builds a day-by-day local plan."}
        </p>
      </div>

      <AiPlannerClient
        locale={l}
        cities={cities}
        defaultCity={sp.city || "changsha"}
      />
    </div>
  );
}
