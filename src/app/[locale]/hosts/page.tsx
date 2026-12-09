import React from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Locale, normalizeLocale } from "@/lib/i18n";
import { queryCitiesWithCounts, queryHosts } from "@/lib/queries";
import { HostsExplorer } from "@/components/HostsExplorer";

export default async function HostsPage({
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

  const [hosts, cities] = await Promise.all([
    queryHosts(),
    queryCitiesWithCounts(),
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-black text-[#13224A]">
            {isZh ? "探索认证本地向导" : "Explore Vetted Local Hosts"}
          </h1>
          <p className="mt-1.5 text-sm text-[#4B587C]">
            {isZh
              ? "全部向导均经人工实名审核，支持多维筛选语言、主题与接待人数。"
              : "Every Host is manually screened. Filter by city, language, specialty, and group size."}
          </p>
        </div>

        <Link
          href={`/${l}/planner`}
          className="inline-flex items-center gap-2 self-start rounded-full bg-[#EEF4FF] px-4 py-2 text-xs font-bold text-[#2563EB] hover:bg-[#DBEAFE]"
        >
          <Sparkles className="h-4 w-4" />
          {isZh ? "拿不定主意？用 AI 帮我匹配" : "Unsure? Try AI Host Matcher"}
        </Link>
      </div>

      <HostsExplorer
        locale={l}
        initialHosts={hosts}
        cities={cities}
        initialCity={sp.city || ""}
      />
    </div>
  );
}
