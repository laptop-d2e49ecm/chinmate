"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Lightbulb,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Locale, SPECIALTY_LABELS } from "@/lib/i18n";
import { PlannerResult } from "@/domain/planner";
import { useCurrency } from "@/components/CurrencyProvider";

interface CityOption {
  slug: string;
  nameEn: string;
  nameZh: string;
}

const INTEREST_OPTIONS = [
  "food",
  "history",
  "city-walk",
  "architecture",
  "family",
  "business",
  "nature",
  "photography",
  "nightlife",
];

const LANGUAGE_OPTIONS = [
  "English",
  "Mandarin",
  "Japanese",
  "French",
  "German",
  "Korean",
  "Cantonese",
  "Spanish",
];

export function AiPlannerClient({
  locale,
  cities,
  defaultCity = "changsha",
}: {
  locale: Locale;
  cities: CityOption[];
  defaultCity?: string;
}) {
  const isZh = locale === "zh-CN";
  const { formatPrice } = useCurrency();

  const [citySlug, setCitySlug] = useState(defaultCity);
  const [days, setDays] = useState(2);
  const [guests, setGuests] = useState(2);
  const [budgetPerHourCny, setBudgetPerHourCny] = useState(180);
  const [languages, setLanguages] = useState<string[]>(["English"]);
  const [interests, setInterests] = useState<string[]>(["history", "food"]);
  const [freeText, setFreeText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PlannerResult | null>(null);
  const [error, setError] = useState("");

  const toggleItem = (list: string[], setList: (v: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);
  };

  const applyPreset = (preset: "changsha" | "beijing" | "shanghai") => {
    if (preset === "changsha") {
      setCitySlug("changsha");
      setDays(2);
      setGuests(2);
      setBudgetPerHourCny(165);
      setLanguages(["English"]);
      setInterests(["history", "food", "nightlife"]);
      setFreeText(
        isZh
          ? "想去长沙看湖南省博物院马王堆汉墓（想找深度人文同行者陪行并协助预约），晚上想逛地道湘菜夜市但不太能吃重辣。"
          : "Visiting Changsha for Hunan Museum Mawangdui relics (prefer a Cultural Companion for booking & cultural context) and authentic night-market food with mild spice."
      );
    } else if (preset === "beijing") {
      setCitySlug("beijing");
      setDays(2);
      setGuests(3);
      setBudgetPerHourCny(210);
      setLanguages(["English"]);
      setInterests(["history", "family", "culture"]);
      setFreeText(
        isZh
          ? "带孩子第一次去北京，想找深度人文同行者陪逛故宫并协助租官方讲解器，再去鼓楼胡同喝茶吃烤鸭。"
          : "First Beijing family trip—want a Cultural Companion to help with Forbidden City logistics & official audio guides, plus quiet Drum Tower hutongs."
      );
    } else {
      setCitySlug("shanghai");
      setDays(2);
      setGuests(2);
      setBudgetPerHourCny(190);
      setLanguages(["English"]);
      setInterests(["architecture", "food", "city-walk"]);
      setFreeText(
        isZh
          ? "喜欢老洋房建筑和社区咖啡馆，想避开游客扎堆区，体验零购物回扣的真实上海。"
          : "Love 1930s Art Deco architecture, hidden coffee alleys, and zero-kickback authentic local Shanghai."
      );
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/planner/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          citySlug,
          days,
          guests,
          budgetPerHourCny,
          languages: languages.length ? languages : ["English"],
          interests,
          freeText,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to generate plan.");
      } else {
        setResult(data);
      }
    } catch {
      setError(isZh ? "请求失败，请重试。" : "Request failed, please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      {/* Left: Input Builder */}
      <form
        onSubmit={handleGenerate}
        className="space-y-5 rounded-3xl border border-[#E8E2D9] bg-white p-6 shadow-sm lg:col-span-5"
      >
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF4FF] px-3 py-1 text-xs font-bold text-[#2563EB]">
            <Sparkles className="h-3.5 w-3.5" />
            {isZh ? "一键示例场景" : "Quick Presets"}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => applyPreset("changsha")}
              className="rounded-full border border-[#E8E2D9] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#13224A] hover:border-[#2563EB]"
            >
              {isZh ? "🌶️ 长沙·马王堆+夜市美食" : "🌶️ Changsha Museum & Food"}
            </button>
            <button
              type="button"
              onClick={() => applyPreset("beijing")}
              className="rounded-full border border-[#E8E2D9] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#13224A] hover:border-[#2563EB]"
            >
              {isZh ? "🏛️ 北京·故宫陪行+胡同人文" : "🏛️ Beijing Culture & Hutongs"}
            </button>
            <button
              type="button"
              onClick={() => applyPreset("shanghai")}
              className="rounded-full border border-[#E8E2D9] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#13224A] hover:border-[#2563EB]"
            >
              {isZh ? "🏙️ 上海·老洋房+咖啡漫步" : "🏙️ Shanghai Lanes & Coffee"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#13224A]">
              {isZh ? "目的地城市" : "Destination City"}
            </label>
            <div className="relative">
              <select
                value={citySlug}
                onChange={(e) => setCitySlug(e.target.value)}
                className="clean-select w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] py-2.5 pl-3 pr-8 text-sm font-semibold text-[#13224A]"
              >
                {cities.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {isZh ? c.nameZh : c.nameEn}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4B587C]" />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#13224A]">
              {isZh ? "停留天数" : "Trip Days"}
            </label>
            <div className="relative">
              <select
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                className="clean-select w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] py-2.5 pl-3 pr-8 text-sm font-semibold text-[#13224A]"
              >
                {[1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>
                    {isZh ? `${d} 天` : `${d} day${d > 1 ? "s" : ""}`}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4B587C]" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#13224A]">
              {isZh ? "出行人数" : "Travelers"}
            </label>
            <input
              type="number"
              min={1}
              max={6}
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value))}
              className="w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] px-3 py-2 text-sm font-semibold text-[#13224A]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#13224A]">
              {isZh
                ? `每小时预算上限（${formatPrice(budgetPerHourCny)}）`
                : `Max Hourly Budget (${formatPrice(budgetPerHourCny)})`}
            </label>
            <input
              type="range"
              min={120}
              max={250}
              step={10}
              value={budgetPerHourCny}
              onChange={(e) => setBudgetPerHourCny(Number(e.target.value))}
              className="mt-2 w-full accent-[#2563EB]"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-[#13224A]">
            {isZh ? "沟通语言偏好" : "Preferred Languages"}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {LANGUAGE_OPTIONS.map((l) => {
              const active = languages.includes(l);
              return (
                <button
                  key={l}
                  type="button"
                  onClick={() => toggleItem(languages, setLanguages, l)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? "bg-[#13224A] text-white"
                      : "border border-[#E8E2D9] bg-[#FAF7F2] text-[#4B587C]"
                  }`}
                >
                  {l}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-[#13224A]">
            {isZh ? "兴趣主题（可多选）" : "Interests"}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {INTEREST_OPTIONS.map((tag) => {
              const active = interests.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleItem(interests, setInterests, tag)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? "bg-[#2563EB] text-white"
                      : "border border-[#E8E2D9] bg-[#FAF7F2] text-[#4B587C]"
                  }`}
                >
                  {SPECIALTY_LABELS[tag]?.[locale] ?? tag}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-[#13224A]">
            {isZh ? "补充你的自然语言需求（可选）" : "Tell us more in your own words (optional)"}
          </label>
          <textarea
            rows={3}
            value={freeText}
            onChange={(e) => setFreeText(e.target.value)}
            placeholder={
              isZh
                ? "例如：不吃太辣、希望节奏慢一点、想找懂摄影或会带孩子的向导..."
                : "e.g., Mild spice level, relaxed pace, photography-friendly or good with kids..."
            }
            className="w-full resize-none rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] px-3 py-2 text-xs text-[#13224A] focus:border-[#2563EB] focus:outline-none"
          />
        </div>

        {error && <p className="text-xs text-rose-600">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#2563EB] py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-[#1D4ED8] disabled:opacity-60"
        >
          <Wand2 className="h-4 w-4" />
          {loading
            ? isZh
              ? "正在智能匹配向导与生成行程..."
              : "Matching Hosts & Building Itinerary..."
            : isZh
            ? "生成专属向导推荐 + 行程草案"
            : "Match Local Hosts & Build Itinerary"}
        </button>
      </form>

      {/* Right: Output Panel */}
      <div className="space-y-6 lg:col-span-7">
        {!result ? (
          <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-3xl border border-dashed border-[#D6CEC2] bg-white/70 p-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EEF4FF] text-[#2563EB]">
              <Sparkles className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-lg font-extrabold text-[#13224A]">
              {isZh
                ? "AI 智能向导匹配与行程规划引擎"
                : "AI Trip & Local Host Matcher"}
            </h3>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-[#4B587C]">
              {isZh
                ? "在左侧选择城市、预算和兴趣（或点击顶部示例一键填充），系统会结合多维权重打分与自然语言关键词，给出可解释的 Top 3 向导推荐和逐日行程草案。"
                : "Pick your city, budget, and interests on the left (or tap a quick preset) to get explainable Top 3 Host matches, a day-by-day local plan, and practical China arrival tips."}
            </p>
          </div>
        ) : (
          <>
            {/* Summary Banner */}
            <div className="rounded-3xl bg-[#13224A] p-6 text-white shadow-md">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-blue-200">
                  <Sparkles className="h-3.5 w-3.5" />
                  {result.engine === "llm"
                    ? "LLM Enhanced Engine"
                    : isZh
                    ? "可解释智能匹配引擎"
                    : "Explainable Smart Matcher"}
                </span>
              </div>
              <p className="mt-3 text-base font-medium leading-relaxed">
                {result.summary}
              </p>
            </div>

            {/* Top 3 Ranked Hosts */}
            <div className="space-y-3">
              <h3 className="text-base font-extrabold text-[#13224A]">
                {isZh ? "推荐本地向导 Top 3（附匹配理由）" : "Top 3 Matched Local Hosts"}
              </h3>
              <div className="space-y-3">
                {result.recommendations.map((rec, idx) => (
                  <div
                    key={rec.host.id}
                    className="flex flex-col gap-4 rounded-2xl border border-[#E8E2D9] bg-white p-4 shadow-sm sm:flex-row sm:items-center"
                  >
                    <img
                      src={rec.host.avatarUrl}
                      alt={rec.host.displayName}
                      className="h-20 w-20 shrink-0 rounded-2xl object-cover"
                    />
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-[#EEF4FF] px-2 py-0.5 text-[11px] font-extrabold text-[#2563EB]">
                            #{idx + 1}
                          </span>
                          <span className="text-base font-bold text-[#13224A]">
                            {rec.host.displayName}
                          </span>
                          <span className="text-xs text-[#4B587C]">
                            · {isZh ? rec.host.cityNameZh : rec.host.cityNameEn}
                          </span>
                        </div>
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-extrabold text-emerald-700">
                          {isZh ? `匹配度 ${rec.score}%` : `${rec.score}% Match`}
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-[#4B587C]">
                        {isZh ? rec.host.taglineZh : rec.host.taglineEn}
                      </p>

                      <ul className="mt-2 space-y-1">
                        {rec.reasons.map((reason) => (
                          <li
                            key={reason}
                            className="flex items-start gap-1.5 text-xs text-[#13224A]"
                          >
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
                      <div className="text-right">
                        <div className="text-base font-extrabold text-[#13224A]">
                          {formatPrice(rec.host.hourlyRateCny)}
                        </div>
                        <div className="text-[11px] text-[#4B587C]">
                          {isZh ? "/小时" : "/hour"}
                        </div>
                      </div>
                      <Link
                        href={`/${locale}/hosts/${rec.host.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                      >
                        {isZh ? "去预约" : "Book"}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Day-by-Day Itinerary */}
            <div className="space-y-3">
              <h3 className="text-base font-extrabold text-[#13224A]">
                {isZh ? "推荐逐日行程草案" : "Suggested Day-by-Day Itinerary"}
              </h3>
              <div className="space-y-3">
                {result.itinerary.map((day) => (
                  <div
                    key={day.day}
                    className="rounded-2xl border border-[#E8E2D9] bg-white p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-extrabold text-[#13224A]">
                        Day {day.day} · {day.title}
                      </h4>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-semibold text-[#4B587C] border border-[#E8E2D9]">
                        <Clock className="h-3 w-3 text-[#2563EB]" />
                        {isZh
                          ? `建议预约向导 ${day.suggestedHoursWithHost} 小时`
                          : `Suggested Host time: ${day.suggestedHoursWithHost}h`}
                      </span>
                    </div>
                    <div className="mt-3 grid gap-2.5 text-xs text-[#4B587C] sm:grid-cols-3">
                      <div className="rounded-xl bg-[#FAF7F2] p-3">
                        <div className="font-bold text-[#13224A]">
                          {isZh ? "上午" : "Morning"}
                        </div>
                        <p className="mt-1 leading-relaxed">{day.morning}</p>
                      </div>
                      <div className="rounded-xl bg-[#FAF7F2] p-3">
                        <div className="font-bold text-[#13224A]">
                          {isZh ? "下午" : "Afternoon"}
                        </div>
                        <p className="mt-1 leading-relaxed">{day.afternoon}</p>
                      </div>
                      <div className="rounded-xl bg-[#FAF7F2] p-3">
                        <div className="font-bold text-[#13224A]">
                          {isZh ? "傍晚 / 夜晚" : "Evening"}
                        </div>
                        <p className="mt-1 leading-relaxed">{day.evening}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Practical China Travel Tips */}
            <div className="rounded-2xl border border-blue-100 bg-[#EEF4FF] p-5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#13224A]">
                <Lightbulb className="h-4 w-4 text-[#2563EB]" />
                {isZh ? "入境实用贴士" : "Practical China Arrival Tips"}
              </div>
              <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[#4B587C]">
                {result.travelTips.map((tip) => (
                  <li key={tip}>• {tip}</li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
