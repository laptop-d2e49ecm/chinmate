"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, ChevronDown, MapPin, Search } from "lucide-react";
import { DICT, Locale } from "@/lib/i18n";

interface CityOption {
  slug: string;
  nameEn: string;
  nameZh: string;
  region: string;
}

export function HeroSearchBar({
  locale,
  cities,
}: {
  locale: Locale;
  cities: CityOption[];
}) {
  const router = useRouter();
  const dict = DICT[locale];
  const isZh = locale === "zh-CN";
  const [city, setCity] = useState("");
  const [date, setDate] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (city) params.set("city", city);
    if (date) params.set("date", date);
    const qs = params.toString();
    router.push(`/${locale}/hosts${qs ? `?${qs}` : ""}`);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 rounded-3xl border border-[#E8E2D9] bg-white p-2 shadow-lg sm:flex-row sm:items-center sm:rounded-full"
    >
      {/* City select — clean single chevron (fixes AP-01) */}
      <div className="relative flex flex-1 items-center">
        <MapPin className="pointer-events-none absolute left-4 h-4 w-4 text-[#2563EB]" />
        <select
          aria-label="City"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="clean-select w-full cursor-pointer rounded-full bg-transparent py-3 pl-10 pr-9 text-sm font-semibold text-[#13224A] focus:outline-none"
        >
          <option value="">{dict.hero.allCities}</option>
          {cities.map((c) => (
            <option key={c.slug} value={c.slug}>
              {isZh ? `${c.nameZh} (${c.nameEn})` : `${c.nameEn} · ${c.region}`}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3.5 h-4 w-4 text-[#4B587C]" />
      </div>

      <div className="hidden h-7 w-px bg-[#E8E2D9] sm:block" />

      {/* Date input */}
      <div className="relative flex flex-1 items-center">
        <Calendar className="pointer-events-none absolute left-4 h-4 w-4 text-[#2563EB]" />
        <input
          type="date"
          aria-label={dict.hero.datePlaceholder}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="w-full rounded-full bg-transparent py-3 pl-10 pr-4 text-sm font-medium text-[#13224A] focus:outline-none"
        />
      </div>

      <button
        type="submit"
        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#2563EB] px-7 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#1D4ED8]"
      >
        <Search className="h-4 w-4" />
        {dict.hero.findHost}
      </button>
    </form>
  );
}
