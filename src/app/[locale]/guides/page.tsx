import React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Clock } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { Locale, normalizeLocale } from "@/lib/i18n";

export default async function GuidesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";

  const guides = await prisma.travelGuide.findMany({
    include: { city: true },
    orderBy: [{ cityId: "asc" }, { category: "asc" }],
  });

  const chinaWide = guides.filter((g) => !g.cityId);
  const cityGuides = guides.filter((g) => g.cityId);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="max-w-3xl">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF4FF] px-3 py-1 text-xs font-bold text-[#2563EB]">
          <BookOpen className="h-3.5 w-3.5" />
          {isZh ? "入境中国必读攻略库" : "Inbound China Travel Playbooks"}
        </span>
        <h1 className="mt-3 text-3xl font-black text-[#13224A] sm:text-4xl">
          {isZh
            ? "第一次来中国？先看这些高频实用攻略"
            : "Essential China Travel Guides for International Visitors"}
        </h1>
        <p className="mt-2 text-sm text-[#4B587C] sm:text-base">
          {isZh
            ? "涵盖支付宝/微信绑外卡、240 小时过境免签、eSIM 上网、高铁刷护照进站，以及热门城市本地人路线。"
            : "Practical, up-to-date walkthroughs for Alipay/WeChat Pay, 240-hour visa-free transit, eSIMs, bullet trains, and city playbooks."}
        </p>
      </div>

      {/* China-wide Essentials */}
      <section className="mt-10 space-y-5">
        <h2 className="text-xl font-extrabold text-[#13224A]">
          {isZh ? "通用入境实操指南" : "Nationwide Arrival Essentials"}
        </h2>
        <div className="grid gap-6 lg:grid-cols-3">
          {chinaWide.map((g) => (
            <article
              key={g.id}
              className="flex flex-col rounded-3xl border border-[#E8E2D9] bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="rounded-full bg-[#EEF4FF] px-2.5 py-0.5 font-bold text-[#2563EB]">
                  {g.category}
                </span>
                <span className="inline-flex items-center gap-1 text-[#4B587C]">
                  <Clock className="h-3.5 w-3.5" />
                  {g.readingMinutes} min
                </span>
              </div>
              <h3 className="mt-3 text-lg font-extrabold text-[#13224A]">
                {isZh ? g.titleZh : g.titleEn}
              </h3>
              <p className="mt-2 text-xs font-medium text-[#2563EB]">
                {isZh ? g.summaryZh : g.summaryEn}
              </p>
              <div className="mt-4 whitespace-pre-line text-xs leading-6 text-[#4B587C]">
                {isZh ? g.contentZh : g.contentEn}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* City-Specific Playbooks */}
      <section className="mt-14 space-y-5">
        <h2 className="text-xl font-extrabold text-[#13224A]">
          {isZh ? "热门城市深度玩法" : "City-Specific Local Playbooks"}
        </h2>
        <div className="grid gap-6 md:grid-cols-3">
          {cityGuides.map((g) => (
            <div
              key={g.id}
              className="flex flex-col rounded-3xl border border-[#E8E2D9] bg-white p-6 shadow-sm"
            >
              <h3 className="text-base font-extrabold text-[#13224A]">
                {isZh ? g.titleZh : g.titleEn}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#4B587C]">
                {isZh ? g.summaryZh : g.summaryEn}
              </p>
              <div className="mt-4 pt-3 border-t border-[#F1ECE4]">
                {g.city && (
                  <Link
                    href={`/${l}/cities/${g.city.slug}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#2563EB] hover:underline"
                  >
                    {isZh
                      ? `进入${g.city.nameZh}城市页（含完整攻略与向导）`
                      : `Open ${g.city.nameEn} Hub (Full Guide + Hosts)`}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
