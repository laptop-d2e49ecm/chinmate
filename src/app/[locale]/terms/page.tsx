import React from "react";
import Link from "next/link";
import { FileText, ShieldCheck, Wallet, Scale } from "lucide-react";
import { Locale, normalizeLocale } from "@/lib/i18n";

export default async function TermsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF4FF] px-3 py-1 text-xs font-bold text-[#2563EB]">
        <FileText className="h-3.5 w-3.5" />
        {isZh ? "合规与服务条款 · 2026-12 更新" : "Terms of Service · Updated Dec 2026"}
      </div>
      <h1 className="mt-3 text-3xl font-black text-[#13224A]">
        {isZh ? "ChinMate 服务条款与业务边界声明" : "ChinMate Terms of Service"}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-[#4B587C]">
        {isZh
          ? "使用 ChinMate（同行中国）前，请阅读以下核心服务边界、费用分离规则与平台担保托管条款。"
          : "Please review how ChinMate operates, what Local Hosts do (and do not do), and how deposit/escrow rules protect both parties."}
      </p>

      <div className="mt-8 space-y-5">
        <section className="rounded-3xl border border-[#E8E2D9] bg-white p-6">
          <div className="flex items-center gap-2 text-lg font-extrabold text-[#13224A]">
            <Scale className="h-5 w-5 text-[#2563EB]" />
            {isZh
              ? "1. 平台性质：仅信息撮合与本地陪同（非旅行社）"
              : "1. Platform Nature: Information Matching Only (Not a Travel Agency)"}
          </div>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-[#4B587C]">
            <li>
              {isZh
                ? "ChinMate 是独立的信息撮合与预约协调平台，并非持牌旅行社，不组织跟团游、不包车、不代订机票或酒店。"
                : "ChinMate is an independent information-matching platform connecting travelers with vetted Local Hosts and Cultural Companions. We are not a travel agency and do not organize group tours or book flights/hotels."}
            </li>
            <li>
              {isZh
                ? "平台上的「深度人文同行者（Cultural Companion）」与「城市生活玩家（City Life Host）」均为独立本地居民，提供私人城市漫步、文化交流、美食寻味与语言沟通陪同，并非国家持证导游服务。"
                : "Cultural Companions and City Life Hosts are independent local residents providing personal city walks, dining assistance, translation, and everyday logistics—not official licensed tour guide services."}
            </li>
            <li>
              {isZh
                ? "进入故宫、国家/省级博物馆等实行讲解资质管控的场馆时，本地 Host 仅提供陪行、翻译与协助租用景区官方语音导览器或预约景区官方讲解员。"
                : "Inside regulated monuments or museums, Local Hosts provide personal accompaniment and help arrange official museum audio guides or on-site official docents."}
            </li>
          </ul>
        </section>

        <section className="rounded-3xl border border-[#E8E2D9] bg-white p-6">
          <div className="flex items-center gap-2 text-lg font-extrabold text-[#13224A]">
            <Wallet className="h-5 w-5 text-emerald-600" />
            {isZh
              ? "2. 费用彻底分离与零购物回扣承诺"
              : "2. Unbundled Pricing & Zero-Kickback Policy"}
          </div>
          <p className="mt-2.5 text-sm leading-7 text-[#4B587C]">
            {isZh
              ? "您在 ChinMate 线上支付的费用仅包含本地 Host 的陪同时间费（按小时核算，底层统一以人民币 CNY 结算）。景点门票、餐饮、地铁及打车费用均由游客按当地实际原价直接向商家支付。严禁任何本地 Host 诱导购物或收取回扣，一经查实立即永久清退并全额退还订单款项。"
              : "Online fees cover Host companionship time only (settled transparently in CNY). Tickets, meals, and transit are paid directly by the traveler at actual local prices. Shopping commissions or kickbacks are strictly prohibited and result in permanent Host removal and a full refund."}
          </p>
        </section>

        <section className="rounded-3xl border border-[#E8E2D9] bg-white p-6">
          <div className="flex items-center gap-2 text-lg font-extrabold text-[#13224A]">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            {isZh
              ? "3. 30% 定金 + 70% 平台担保托管与退改"
              : "3. 30% Deposit, 70% Platform Escrow & Cancellation"}
          </div>
          <p className="mt-2.5 text-sm leading-7 text-[#4B587C]">
            {isZh
              ? "提交预约意向不收取任何费用；本地 Host 接单后支付 30% 定金锁档，行前 24 小时将 70% 尾款付至平台担保托管。行程结束 24 小时无异议再放款给 Host；如遇严重体验不符或爽约，可在 24 小时内发起争议冻结托管款。完整取消退款比例请见"
              : "Submitting a booking request is $0. After Host confirmation, a 30% deposit locks your slot, and the remaining 70% enters Platform Escrow 24h prior. Funds are released only after your outing with a 24h dispute window. Full cancellation rules are detailed in our "}
            <Link
              href={`/${l}/refund-policy`}
              className="ml-1 font-bold text-[#2563EB] hover:underline"
            >
              {isZh ? "72h 取消与退款政策" : "72h Cancellation & Refund Policy"}
            </Link>
            {isZh ? "。" : "."}
          </p>
        </section>
      </div>
    </div>
  );
}
