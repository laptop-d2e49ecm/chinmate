import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Globe2,
  MapPin,
  ShieldCheck,
  Star,
  Users,
  Wallet,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  HOST_TIER_LABELS,
  Locale,
  normalizeHostTier,
  normalizeLocale,
  SPECIALTY_LABELS,
} from "@/lib/i18n";
import { BookingForm } from "@/components/BookingForm";

export default async function HostDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";

  const [host, user] = await Promise.all([
    prisma.hostProfile.findUnique({
      where: { id },
      include: {
        city: true,
        reviews: {
          include: { traveler: { select: { preferredName: true } } },
          orderBy: { createdAt: "desc" },
        },
      },
    }),
    getCurrentUser(),
  ]);

  if (!host) {
    notFound();
  }

  const languages = JSON.parse(host.languagesJson) as string[];
  const specialties = JSON.parse(host.specialtiesJson) as string[];
  const slots = JSON.parse(host.availabilitySlotsJson) as string[];
  const gallery = JSON.parse(host.galleryJson) as string[];
  const avgRating =
    host.reviews.length > 0
      ? host.reviews.reduce((s, r) => s + r.rating, 0) / host.reviews.length
      : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        href={`/${l}/hosts`}
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-bold text-[#4B587C] hover:text-[#2563EB]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {isZh ? "返回全部向导" : "Back to all Hosts"}
      </Link>

      <div className="grid gap-10 lg:grid-cols-12">
        {/* Left: Profile & Reviews */}
        <div className="space-y-8 lg:col-span-7">
          <div className="grid grid-cols-2 gap-3">
            {gallery.map((img, i) => (
              <div
                key={i}
                className="overflow-hidden rounded-3xl border border-[#E8E2D9] bg-white shadow-sm"
              >
                <img
                  src={img}
                  alt={host.displayName}
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
            ))}
          </div>

          <div className="rounded-3xl border border-[#E8E2D9] bg-white p-7 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              {host.verifiedIdentity && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF4FF] px-3 py-1 text-xs font-bold text-[#2563EB]">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  {isZh ? "平台人工实名审核" : "Manually Vetted Host"}
                </span>
              )}
              <Link
                href={`/${l}/cities/${host.city.slug}`}
                className="inline-flex items-center gap-1 rounded-full bg-[#FAF7F2] px-3 py-1 text-xs font-semibold text-[#13224A] border border-[#E8E2D9] hover:border-[#2563EB]"
              >
                <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
                {isZh ? host.city.nameZh : host.city.nameEn}
              </Link>
              {host.reviews.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  {avgRating.toFixed(1)} ({host.reviews.length})
                </span>
              )}
            </div>

            <h1 className="mt-4 text-3xl font-black text-[#13224A]">
              {host.displayName}
            </h1>
            <p className="mt-1.5 text-base font-medium text-[#2563EB]">
              {isZh ? host.taglineZh : host.taglineEn}
            </p>

            <div className="mt-5 grid gap-3 rounded-2xl bg-[#FAF7F2] p-4 text-xs text-[#4B587C] sm:grid-cols-3">
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-[#2563EB]" />
                <span>{languages.join(" · ")}</span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#2563EB]" />
                <span>
                  {isZh
                    ? `最多接待 ${host.maxGuests} 人`
                    : `Up to ${host.maxGuests} travelers`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-emerald-600" />
                <span>
                  {isZh
                    ? `平均 ${host.responseHours} 小时内回复`
                    : `Replies in ~${host.responseHours}h`}
                </span>
              </div>
            </div>

            <div className="mt-6">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#13224A]">
                {isZh ? "关于我" : "About Me"}
              </h2>
              <p className="mt-2.5 text-sm leading-7 text-[#4B587C]">
                {isZh ? host.bioZh : host.bioEn}
              </p>
            </div>

            <div className="mt-6">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#13224A]">
                {isZh ? "擅长主题" : "Specialties"}
              </h2>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {specialties.map((s) => (
                  <span
                    key={s}
                    className="rounded-full border border-[#E8E2D9] bg-[#FAF7F2] px-3 py-1 text-xs font-semibold text-[#13224A]"
                  >
                    {SPECIALTY_LABELS[s]?.[l] ?? s}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 text-xs">
                <div className="flex items-center gap-1.5 font-extrabold text-indigo-950">
                  {normalizeHostTier(host.hostTier) === "CULTURAL_COMPANION" ? (
                    <Award className="h-4 w-4 text-indigo-600" />
                  ) : (
                    <BadgeCheck className="h-4 w-4 text-amber-600" />
                  )}
                  {HOST_TIER_LABELS[normalizeHostTier(host.hostTier)][l]}
                </div>
                <p className="mt-1.5 leading-relaxed text-[#4B587C]">
                  {isZh
                    ? HOST_TIER_LABELS[normalizeHostTier(host.hostTier)].descZh
                    : HOST_TIER_LABELS[normalizeHostTier(host.hostTier)].descEn}
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4 text-xs">
                <div className="flex items-center gap-1.5 font-extrabold text-emerald-950">
                  <Wallet className="h-4 w-4 text-emerald-700" />
                  {isZh ? "费用彻底分离 · 0 购物回扣" : "Unbundled Pricing · Zero Kickbacks"}
                </div>
                <ul className="mt-1.5 space-y-1 text-[#4B587C]">
                  <li className="flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {isZh ? "线上仅含本地陪同时间 + 双语打车卡" : "Online: Local Host time + Bilingual Taxi Card"}
                  </li>
                  <li className="flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {isZh ? "门票/餐饮/打车现场按原价自付（非旅行社）" : "On-site: Tickets, meals & transit at actual cost"}
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-blue-100 bg-[#EEF4FF] p-4 text-xs leading-relaxed text-[#4B587C]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
              <span>
                {isZh
                  ? "平台担保托管与隐私保护：付 30% 定金锁档后解锁站内安全沟通与双语打车卡；70% 尾款由平台托管，体验结束 24h 无异议再打款给向导。"
                  : "Platform Escrow & Privacy: Pay 30% deposit to unlock on-platform chat & Taxi Card; 70% balance is held safely in escrow until after your outing."}
              </span>
            </div>
          </div>

          {/* Reviews */}
          <div className="rounded-3xl border border-[#E8E2D9] bg-white p-7 shadow-sm">
            <h2 className="text-lg font-extrabold text-[#13224A]">
              {isZh
                ? `游客评价 (${host.reviews.length})`
                : `Traveler Reviews (${host.reviews.length})`}
            </h2>

            {host.reviews.length === 0 ? (
              <p className="mt-3 text-sm text-[#4B587C]">
                {isZh
                  ? "该向导刚刚通过平台实名面试上架，暂未积累公开评价；预约全程受平台 12h 人工跟进与阶梯退款保障。"
                  : "Recently onboarded after manual platform review. Every booking is covered by our 12h concierge support and tiered refund policy."}
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {host.reviews.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl bg-[#FAF7F2] p-4 border border-[#F1ECE4]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#13224A]">
                        {r.traveler.preferredName}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-amber-700">
                        <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                        {r.rating}.0
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-[#4B587C]">
                      {isZh ? r.commentZh : r.commentEn}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Sticky Booking Form */}
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-24">
            <BookingForm
              locale={l}
              hostId={host.id}
              hostName={host.displayName}
              hourlyRateCny={host.hourlyRateCny}
              minHours={host.minHours}
              maxHours={host.maxHours}
              maxGuests={host.maxGuests}
              availabilitySlots={slots}
              isLoggedIn={Boolean(user)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
