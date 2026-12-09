"use client";

import React, { useMemo, useState } from "react";
import { Award, BadgeCheck, ChevronDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import { HydratedHost } from "@/lib/queries";
import { Locale, normalizeHostTier, SPECIALTY_LABELS } from "@/lib/i18n";
import { HostCard } from "@/components/HostCard";

interface CityItem {
  slug: string;
  nameEn: string;
  nameZh: string;
}

export function HostsExplorer({
  locale,
  initialHosts,
  cities,
  initialCity = "",
}: {
  locale: Locale;
  initialHosts: HydratedHost[];
  cities: CityItem[];
  initialCity?: string;
}) {
  const isZh = locale === "zh-CN";
  const [city, setCity] = useState(initialCity);
  const [tier, setTier] = useState("ALL");
  const [lang, setLang] = useState("ALL");
  const [specialty, setSpecialty] = useState("ALL");
  const [guests, setGuests] = useState(1);
  const [sort, setSort] = useState("recommended");

  const allLanguages = useMemo(() => {
    const set = new Set<string>();
    initialHosts.forEach((h) => h.languages.forEach((l) => set.add(l)));
    return Array.from(set).sort();
  }, [initialHosts]);

  const filtered = useMemo(() => {
    const list = initialHosts.filter((h) => {
      if (city && h.citySlug !== city) return false;
      if (tier !== "ALL" && normalizeHostTier(h.hostTier) !== tier) return false;
      if (lang !== "ALL" && !h.languages.includes(lang)) return false;
      if (specialty !== "ALL" && !h.specialties.includes(specialty)) return false;
      if (h.maxGuests < guests) return false;
      return true;
    });

    if (sort === "price_asc") {
      list.sort((a, b) => a.hourlyRateCny - b.hourlyRateCny);
    } else if (sort === "price_desc") {
      list.sort((a, b) => b.hourlyRateCny - a.hourlyRateCny);
    } else if (sort === "rating") {
      list.sort((a, b) => b.avgRating - a.avgRating || b.reviewCount - a.reviewCount);
    }
    return list;
  }, [initialHosts, city, tier, lang, specialty, guests, sort]);

  const reset = () => {
    setCity("");
    setTier("ALL");
    setLang("ALL");
    setSpecialty("ALL");
    setGuests(1);
    setSort("recommended");
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#E8E2D9] bg-white p-4 shadow-sm space-y-4">
        {/* Role Tier Quick Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#13224A]">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#2563EB]" />
              {isZh ? "同行风格：" : "Host Style:"}
            </span>
            <button
              type="button"
              onClick={() => setTier("ALL")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                tier === "ALL"
                  ? "bg-[#13224A] text-white"
                  : "border border-[#E8E2D9] bg-[#FAF7F2] text-[#4B587C]"
              }`}
            >
              {isZh ? `全部 (${initialHosts.length})` : `All (${initialHosts.length})`}
            </button>
            <button
              type="button"
              onClick={() => setTier("CULTURAL_COMPANION")}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                tier === "CULTURAL_COMPANION"
                  ? "bg-indigo-600 text-white"
                  : "border border-indigo-200 bg-indigo-50 text-indigo-800"
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              {isZh ? "深度人文同行者（历史街区/博物馆陪行）" : "Cultural Companion"}
            </button>
            <button
              type="button"
              onClick={() => setTier("CITY_HOST")}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                tier === "CITY_HOST"
                  ? "bg-amber-600 text-white"
                  : "border border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              <BadgeCheck className="h-3.5 w-3.5" />
              {isZh ? "城市生活玩家（漫步/美食/随行翻译）" : "City Life Host"}
            </button>
          </div>

          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {isZh ? "重置" : "Reset"}
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="clean-select w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] py-2.5 pl-3 pr-8 text-xs font-semibold text-[#13224A]"
            >
              <option value="">{isZh ? "全部 3 座城市" : "All 3 cities"}</option>
              {cities.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {isZh ? c.nameZh : c.nameEn}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4B587C]" />
          </div>

          <div className="relative">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="clean-select w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] py-2.5 pl-3 pr-8 text-xs font-semibold text-[#13224A]"
            >
              <option value="ALL">{isZh ? "全部语言" : "All languages"}</option>
              {allLanguages.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4B587C]" />
          </div>

          <div className="relative">
            <select
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="clean-select w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] py-2.5 pl-3 pr-8 text-xs font-semibold text-[#13224A]"
            >
              <option value="ALL">{isZh ? "全部主题专长" : "All specialties"}</option>
              {Object.entries(SPECIALTY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v[locale]}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4B587C]" />
          </div>

          <div className="relative">
            <select
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value))}
              className="clean-select w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] py-2.5 pl-3 pr-8 text-xs font-semibold text-[#13224A]"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {isZh ? `${n} 位出行人` : `${n} traveler${n > 1 ? "s" : ""}`}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4B587C]" />
          </div>

          <div className="relative">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="clean-select w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] py-2.5 pl-3 pr-8 text-xs font-semibold text-[#13224A]"
            >
              <option value="recommended">{isZh ? "综合推荐" : "Recommended"}</option>
              <option value="price_asc">{isZh ? "价格从低到高" : "Price: Low to High"}</option>
              <option value="price_desc">{isZh ? "价格从高到低" : "Price: High to Low"}</option>
              <option value="rating">{isZh ? "评分优先" : "Top Rated"}</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4B587C]" />
          </div>
        </div>
      </div>

      <div className="text-sm font-semibold text-[#4B587C]">
        {isZh
          ? `共找到 ${filtered.length} 位符合条件的认证向导`
          : `Showing ${filtered.length} vetted Host${filtered.length === 1 ? "" : "s"}`}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D6CEC2] bg-white p-12 text-center">
          <p className="text-base font-bold text-[#13224A]">
            {isZh ? "暂无完全符合条件的向导" : "No Hosts match all selected filters"}
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-4 rounded-full bg-[#2563EB] px-5 py-2 text-xs font-bold text-white"
          >
            {isZh ? "重置并显示全部" : "Reset Filters"}
          </button>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((host) => (
            <HostCard key={host.id} host={host} locale={locale} />
          ))}
        </div>
      )}
    </div>
  );
}
