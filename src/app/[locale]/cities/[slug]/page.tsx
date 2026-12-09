import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BookOpen, CheckCircle2, Sparkles } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { Locale, normalizeLocale } from "@/lib/i18n";
import { queryHosts } from "@/lib/queries";
import { HostCard } from "@/components/HostCard";

export default async function CityHubPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";

  const city = await prisma.city.findUnique({
    where: { slug },
    include: { guides: true },
  });

  if (!city) {
    notFound();
  }

  const hosts = await queryHosts({ citySlug: slug });
  const highlights = JSON.parse(
    isZh ? city.highlightsZh : city.highlightsEn
  ) as string[];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* City Hero Banner */}
      <div className="grid items-center gap-8 overflow-hidden rounded-[2rem] border border-[#E8E2D9] bg-white p-6 shadow-sm lg:grid-cols-12 lg:p-8">
        <div className="lg:col-span-7">
          <span className="rounded-full bg-[#EEF4FF] px-3 py-1 text-xs font-bold text-[#2563EB]">
            {city.region} · {isZh ? "一站式城市向导与攻略" : "Unified City Hub"}
          </span>
          <h1 className="mt-3 text-3xl font-black text-[#13224A] sm:text-4xl">
            {isZh ? `${city.nameZh} · ${city.nameEn}` : `${city.nameEn} Local Hosts & Guide`}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#4B587C] sm:text-base">
            {isZh ? city.summaryZh : city.summaryEn}
          </p>

          <ul className="mt-5 space-y-2">
            {highlights.map((hl) => (
              <li
                key={hl}
                className="flex items-center gap-2 text-sm font-medium text-[#13224A]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2563EB]" />
                {hl}
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href={`/${l}/planner?city=${city.slug}`}
              className="inline-flex items-center gap-2 rounded-full bg-[#2563EB] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#1D4ED8]"
            >
              <Sparkles className="h-4 w-4" />
              {isZh
                ? `用 AI 规划我的${city.nameZh}行程`
                : `Plan my ${city.nameEn} trip with AI`}
            </Link>
            <Link
              href={`/${l}/guides`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E8E2D9] px-5 py-2.5 text-xs font-bold text-[#13224A] hover:border-[#2563EB]"
            >
              <BookOpen className="h-4 w-4 text-[#2563EB]" />
              {isZh ? "通用入境指南" : "China Entry Essentials"}
            </Link>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#E8E2D9] lg:col-span-5">
          <img
            src={city.heroImage}
            alt={isZh ? city.nameZh : city.nameEn}
            className="aspect-[3/2] w-full object-cover"
          />
        </div>
      </div>

      {/* Hosts in this City */}
      <section className="mt-12">
        <h2 className="text-2xl font-extrabold text-[#13224A]">
          {isZh
            ? `${city.nameZh}本地认证向导 (${hosts.length})`
            : `Vetted Local Hosts in ${city.nameEn} (${hosts.length})`}
        </h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {hosts.map((h) => (
            <HostCard key={h.id} host={h} locale={l} />
          ))}
        </div>
      </section>

      {/* Integrated City Travel Guide */}
      {city.guides.length > 0 && (
        <section className="mt-14">
          <h2 className="text-2xl font-extrabold text-[#13224A]">
            {isZh ? `${city.nameZh}本地人实用攻略` : `${city.nameEn} Practical Local Guide`}
          </h2>
          <div className="mt-5 space-y-4">
            {city.guides.map((g) => (
              <article
                key={g.id}
                className="rounded-3xl border border-[#E8E2D9] bg-white p-6 shadow-sm sm:p-8"
              >
                <h3 className="text-xl font-extrabold text-[#13224A]">
                  {isZh ? g.titleZh : g.titleEn}
                </h3>
                <p className="mt-2 text-sm font-medium text-[#2563EB]">
                  {isZh ? g.summaryZh : g.summaryEn}
                </p>
                <div className="mt-4 whitespace-pre-line text-sm leading-7 text-[#4B587C]">
                  {isZh ? g.contentZh : g.contentEn}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <div className="mt-10 text-center">
        <Link
          href={`/${l}/hosts`}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-[#2563EB] hover:underline"
        >
          {isZh ? "探索更多中国城市向导" : "Explore Hosts in other China cities"}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
