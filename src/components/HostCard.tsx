"use client";

import React from "react";
import Link from "next/link";
import { Award, BadgeCheck, Clock, Globe2, MapPin, Star } from "lucide-react";
import { HydratedHost } from "@/lib/queries";
import { HOST_TIER_LABELS, Locale, normalizeHostTier, SPECIALTY_LABELS } from "@/lib/i18n";
import { useCurrency } from "@/components/CurrencyProvider";

export function HostCard({
  host,
  locale,
}: {
  host: HydratedHost;
  locale: Locale;
}) {
  const { formatPrice } = useCurrency();
  const isZh = locale === "zh-CN";
  const normalizedTier = normalizeHostTier(host.hostTier);
  const tierMeta = HOST_TIER_LABELS[normalizedTier];

  return (
    <Link
      href={`/${locale}/hosts/${host.id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-[#E8E2D9] bg-white transition hover:-translate-y-0.5 hover:border-[#2563EB]/40 hover:shadow-lg"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EEF4FF]">
        <img
          src={host.avatarUrl}
          alt={host.displayName}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />
        <span
          className={`absolute left-3 top-3 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold shadow-sm backdrop-blur-sm ${
            normalizedTier === "CULTURAL_COMPANION"
              ? "border-indigo-200 bg-indigo-600/95 text-white"
              : "border-white/80 bg-white/95 text-[#13224A]"
          }`}
        >
          {normalizedTier === "CULTURAL_COMPANION" ? (
            <Award className="h-3.5 w-3.5 text-amber-300" />
          ) : (
            <BadgeCheck className="h-3.5 w-3.5 text-[#2563EB]" />
          )}
          {tierMeta[locale]}
        </span>
        <span className="absolute bottom-3 right-3 rounded-full bg-[#13224A]/90 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">
          {formatPrice(host.hourlyRateCny)}
          <span className="font-normal opacity-80">{isZh ? "/小时" : "/hr"}</span>
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#13224A] group-hover:text-[#2563EB]">
              {host.displayName}
            </h3>
            <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-[#4B587C]">
              <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
              {isZh ? host.cityNameZh : host.cityNameEn}
            </p>
          </div>
          {host.reviewCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
              <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
              {host.avgRating.toFixed(1)} ({host.reviewCount})
            </span>
          ) : (
            <span className="rounded-full bg-[#EEF4FF] px-2 py-0.5 text-[11px] font-semibold text-[#2563EB]">
              {isZh ? "零回扣认证" : "Zero Kickback"}
            </span>
          )}
        </div>

        <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-[#4B587C]">
          {isZh ? host.taglineZh : host.taglineEn}
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {host.specialties.slice(0, 3).map((sp) => (
            <span
              key={sp}
              className="rounded-full border border-[#E8E2D9] bg-[#FAF7F2] px-2.5 py-0.5 text-[11px] font-medium text-[#4B587C]"
            >
              {SPECIALTY_LABELS[sp]?.[locale] ?? sp}
            </span>
          ))}
        </div>

        <div className="mt-auto flex items-center justify-between border-t border-[#F1ECE4] pt-3 text-xs text-[#4B587C]">
          <span className="flex items-center gap-1 truncate">
            <Globe2 className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
            <span className="truncate">{host.languages.join(" · ")}</span>
          </span>
          <span className="ml-2 flex shrink-0 items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-emerald-600" />
            {isZh ? `${host.responseHours}h内回复` : `${host.responseHours}h reply`}
          </span>
        </div>
      </div>
    </Link>
  );
}
