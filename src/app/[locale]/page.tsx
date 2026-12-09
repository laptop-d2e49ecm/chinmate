import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Clock,
  Compass,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { DICT, Locale } from "@/lib/i18n";
import { queryCitiesWithCounts, queryHosts } from "@/lib/queries";
import { HeroSearchBar } from "@/components/HeroSearchBar";
import { HostCard } from "@/components/HostCard";

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l = (locale === "zh-CN" ? "zh-CN" : "en") as Locale;
  const dict = DICT[l];
  const isZh = l === "zh-CN";

  const [hosts, cities] = await Promise.all([
    queryHosts(),
    queryCitiesWithCounts(),
  ]);

  const featuredHosts = hosts.slice(0, 4);

  const useCases = isZh
    ? [
        {
          num: "01",
          title: "城市漫步与本地日常",
          desc: "避开商业化游客街区，跟着本地人钻进老弄堂、菜市场、社区咖啡馆与小众艺术空间。",
        },
        {
          num: "02",
          title: "首次来华与亲子出行",
          desc: "从支付宝/地铁扫码到博物馆预约与儿童节奏把控，让第一次来中国变得从容顺畅。",
        },
        {
          num: "03",
          title: "商务拜访与展会口译",
          desc: "支持广交会、供应商拜访与城市考察的英/日/粤/普通话灵活陪同与文化沟通。",
        },
      ]
    : [
        {
          num: "01",
          title: "City discoveries & local life",
          desc: "Go beyond tourist checklists into hidden alleys, neighborhood noodle stalls, teahouses, and indie art districts.",
        },
        {
          num: "02",
          title: "First visits & family time",
          desc: "Smooth out mobile payments, metro QR codes, museum reservations, and kid-friendly pacing from day one.",
        },
        {
          num: "03",
          title: "Business visits & interpretation",
          desc: "Bridge language and cultural nuance across Canton Fair, supplier visits, and city-level business schedules.",
        },
      ];

  const steps = isZh
    ? [
        {
          num: "01",
          title: "0 元提交预约 · 本地 Host 直接接单",
          desc: "选好深度人文同行者或城市生活玩家（或用 AI 30 秒匹配），0 元提交请求，本地 Host 在工作台直接确认档期。",
        },
        {
          num: "02",
          title: "30% 定金锁档 · 解锁双语打车卡",
          desc: "付 30% 定金锁档，立即解锁中英双语打车卡与站内安全沟通；距出行 ≥72 小时取消全额退定金。",
        },
        {
          num: "03",
          title: "70% 尾款平台托管 · 玩完再结算",
          desc: "行前 24h 尾款交平台担保托管，体验结束 24h 无异议再打款给本地 Host，严重不符可一键冻结申诉。",
        },
      ]
    : [
        {
          num: "01",
          title: "$0 Request & Direct Host Confirm",
          desc: "Pick a Cultural Companion or City Life Host (or ask AI Matcher). Your Local Host accepts directly in their workspace.",
        },
        {
          num: "02",
          title: "30% Deposit Lock & Bilingual Taxi Card",
          desc: "Pay 30% deposit to lock your slot and unlock on-platform chat + Taxi Card. Free 100% deposit refund 72h+ prior.",
        },
        {
          num: "03",
          title: "70% Escrow Balance & Protected Payout",
          desc: "Remaining 70% is held safely in Platform Escrow until after your outing—dispute within 24h if anything goes wrong.",
        },
      ];

  return (
    <div className="pb-8">
      {/* HERO SECTION */}
      <section className="mx-auto max-w-7xl px-4 pb-14 pt-10 sm:px-6 lg:px-8 lg:pt-14">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50/80 px-3.5 py-1.5 text-[11px] font-bold tracking-wider text-amber-900">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              {dict.hero.badge}
            </span>

            <h1 className="mt-5 text-4xl font-black tracking-tight text-[#13224A] sm:text-5xl lg:text-6xl lg:leading-[1.08]">
              {dict.hero.titleLine1}
              <br />
              <span className="text-[#2563EB]">{dict.hero.titleLine2}</span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#4B587C] sm:text-lg">
              {dict.hero.subtitle}
            </p>

            <div className="mt-7 max-w-2xl">
              <HeroSearchBar locale={l} cities={cities} />
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-4 text-sm">
              <Link
                href={`/${l}/planner`}
                className="inline-flex items-center gap-2 font-bold text-[#2563EB] hover:underline"
              >
                <Sparkles className="h-4 w-4" />
                {dict.hero.aiCta}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {/* Editorial Collage */}
          <div className="grid grid-cols-2 gap-3.5 lg:col-span-5">
            <div className="col-span-2 overflow-hidden rounded-3xl border border-[#E8E2D9] shadow-md">
              <img
                src="/images/hero/walk.svg"
                alt="Golden-hour local alley walk"
                className="h-48 w-full object-cover sm:h-56"
              />
            </div>
            <div className="overflow-hidden rounded-3xl border border-[#E8E2D9] shadow-sm">
              <img
                src="/images/hero/food.svg"
                alt="Local Chinese food"
                className="h-36 w-full object-cover sm:h-40"
              />
            </div>
            <Link
              href={`/${l}/planner`}
              className="group overflow-hidden rounded-3xl border border-[#E8E2D9] shadow-sm"
            >
              <img
                src="/images/hero/ai.svg"
                alt="AI Trip & Host Matcher"
                className="h-36 w-full object-cover transition duration-300 group-hover:scale-105 sm:h-40"
              />
            </Link>
          </div>
        </div>
      </section>

      {/* FEATURED HOSTS */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-extrabold text-[#13224A] sm:text-3xl">
              {dict.sections.featuredHosts}
            </h2>
            <p className="mt-1.5 text-sm text-[#4B587C]">
              {dict.sections.featuredHostsSub}
            </p>
          </div>
          <Link
            href={`/${l}/hosts`}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#2563EB] hover:underline"
          >
            {dict.sections.viewAllHosts} ({hosts.length})
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {featuredHosts.map((host) => (
            <HostCard key={host.id} host={host} locale={l} />
          ))}
        </div>
      </section>

      {/* USE CASES (SOFT BLUE BLOCK) */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-[2rem] bg-[#EEF4FF] p-8 sm:p-12">
          <div className="text-xs font-extrabold uppercase tracking-widest text-[#2563EB]">
            {dict.sections.useCasesEyebrow}
          </div>
          <h2 className="mt-2 text-2xl font-extrabold text-[#13224A] sm:text-3xl">
            {dict.sections.useCasesTitle}
          </h2>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {useCases.map((u) => (
              <div
                key={u.num}
                className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm"
              >
                <div className="text-sm font-black text-[#2563EB]">{u.num}</div>
                <h3 className="mt-2 text-lg font-extrabold text-[#13224A]">
                  {u.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#4B587C]">
                  {u.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="text-xs font-extrabold uppercase tracking-widest text-[#2563EB]">
              {dict.sections.howEyebrow}
            </div>
            <h2 className="mt-2 text-2xl font-extrabold text-[#13224A] sm:text-3xl">
              {dict.sections.howTitle}
            </h2>
          </div>
          <Link
            href={`/${l}/how-it-works`}
            className="inline-flex items-center gap-1 text-sm font-bold text-[#2563EB] hover:underline"
          >
            {isZh ? "查看完整 6 步说明" : "Read full 6-step guide"}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-7 grid gap-6 md:grid-cols-3">
          {steps.map((s) => (
            <div
              key={s.num}
              className="rounded-2xl border border-[#E8E2D9] bg-white p-6 shadow-sm"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#13224A] text-xs font-extrabold text-white">
                {s.num}
              </span>
              <h3 className="mt-4 text-lg font-extrabold text-[#13224A]">
                {s.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4B587C]">
                {s.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* CITIES HUB (UNIFIED ROUTING — AP-04 FIXED) */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="text-xs font-extrabold uppercase tracking-widest text-[#2563EB]">
              {dict.sections.citiesEyebrow}
            </div>
            <h2 className="mt-2 text-2xl font-extrabold text-[#13224A] sm:text-3xl">
              {dict.sections.citiesTitle}
            </h2>
          </div>
          <Link
            href={`/${l}/guides`}
            className="inline-flex items-center gap-1 text-sm font-bold text-[#2563EB] hover:underline"
          >
            <Compass className="h-4 w-4" />
            {isZh ? "查看通用入境指南（免签/支付/eSIM）" : "All China Travel Guides"}
          </Link>
        </div>

        <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {cities.map((c) => (
            <Link
              key={c.slug}
              href={`/${l}/cities/${c.slug}`}
              className="group overflow-hidden rounded-2xl border border-[#E8E2D9] bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-[#2563EB]/40 hover:shadow-md"
            >
              <div className="aspect-[3/2] w-full overflow-hidden">
                <img
                  src={c.heroImage}
                  alt={isZh ? c.nameZh : c.nameEn}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              </div>
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-extrabold text-[#13224A] group-hover:text-[#2563EB]">
                    {isZh ? `${c.nameZh} · ${c.nameEn}` : c.nameEn}
                  </h3>
                  <span className="rounded-full bg-[#EEF4FF] px-2.5 py-0.5 text-xs font-bold text-[#2563EB]">
                    {c.hostCount} {isZh ? "位向导" : "Hosts"}
                  </span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-[#4B587C]">
                  {isZh ? c.summaryZh : c.summaryEn}
                </p>
                <div className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#2563EB]">
                  {isZh ? "查看向导与城市攻略" : "Explore Hosts & City Guide"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* TRUST & AI CTA BANNER */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-[2rem] bg-[#13224A] p-8 text-white sm:p-12">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="text-xs font-extrabold uppercase tracking-widest text-blue-300">
                {dict.sections.trustEyebrow}
              </div>
              <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
                {dict.sections.trustTitle}
              </h2>
              <div className="mt-6 grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl bg-white/10 p-4">
                  <BadgeCheck className="h-5 w-5 text-blue-300" />
                  <div className="mt-2 text-sm font-bold">
                    {isZh ? "人工实名审核" : "Manually Vetted"}
                  </div>
                  <p className="mt-1 text-xs text-blue-100/80">
                    {isZh
                      ? "每位向导均经平台人工面试与实名核验。"
                      : "Every Host is identity-checked and interviewed."}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/10 p-4">
                  <ShieldCheck className="h-5 w-5 text-emerald-300" />
                  <div className="mt-2 text-sm font-bold">
                    {isZh ? "清晰阶梯退款" : "Clear Refunds"}
                  </div>
                  <p className="mt-1 text-xs text-blue-100/80">
                    {isZh
                      ? "提前 ≥7 天全额退，3–6 天退 50%，规则公开透明。"
                      : "100% refund 7+ days ahead, 50% for 3–6 days."}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/10 p-4">
                  <Clock className="h-5 w-5 text-amber-300" />
                  <div className="mt-2 text-sm font-bold">
                    {isZh ? "12 小时人工响应" : "12h Human Reply"}
                  </div>
                  <p className="mt-1 text-xs text-blue-100/80">
                    {isZh
                      ? "行前行程协调与突发问题均有真人客服跟进。"
                      : "Real human concierge support before and during your trip."}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-3xl bg-white/10 p-6 lg:col-span-5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/30 px-3 py-1 text-xs font-bold text-blue-100">
                <Sparkles className="h-3.5 w-3.5" />
                {isZh ? "特色功能" : "Smart Planning"}
              </span>
              <h3 className="mt-3 text-xl font-extrabold">
                {isZh
                  ? "不知道选哪位向导？30 秒生成专属匹配方案"
                  : "Not sure where to start? Match a Host in 30 seconds"}
              </h3>
              <p className="mt-2 text-sm text-blue-100/85">
                {isZh
                  ? "告诉 AI 你的城市、天数、预算和兴趣，立即获得可解释 Top 3 向导推荐和逐日行程草案。"
                  : "Tell our AI Planner your city, days, budget, and vibe to get Top 3 Host matches plus a custom itinerary."}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  href={`/${l}/planner`}
                  className="inline-flex items-center gap-2 rounded-full bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-500"
                >
                  {isZh ? "打开 AI 规划器" : "Launch AI Planner"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href={`/${l}/safety`}
                  className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 text-sm font-bold text-white hover:bg-white/10"
                >
                  {isZh ? "信任与安全机制" : "How We Build Trust"}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
