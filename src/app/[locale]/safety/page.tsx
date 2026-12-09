import React from "react";
import { BadgeCheck, Lock, ShieldCheck } from "lucide-react";
import { Locale, normalizeLocale } from "@/lib/i18n";

export default async function SafetyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-black text-[#13224A]">
        {isZh ? "安全、隐私与合规边界说明" : "Safety, Privacy & Platform Transparency"}
      </h1>

      <div className="mt-8 space-y-5">
        <div className="rounded-3xl border border-[#E8E2D9] bg-white p-6">
          <div className="flex items-center gap-2 text-lg font-extrabold text-[#13224A]">
            <BadgeCheck className="h-5 w-5 text-[#2563EB]" />
            {isZh ? "1. 本地向导人工筛选与实名审核" : "1. Manual Host Screening & Identity Review"}
          </div>
          <p className="mt-2 text-sm leading-7 text-[#4B587C]">
            {isZh
              ? "ChinMate 不开放向导自助直接上架。每位本地向导均需通过身份实名核验、外语沟通测试及平台人工面试，并在后台审核通过（APPROVED）后才可对外展示。"
              : "Self-registration directly as a Host is disabled. Every Host completes identity verification, language checks, and manual onboarding review before appearing publicly."}
          </p>
        </div>

        <div className="rounded-3xl border border-[#E8E2D9] bg-white p-6">
          <div className="flex items-center gap-2 text-lg font-extrabold text-[#13224A]">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            {isZh ? "2. 平台合规角色声明（非持牌旅行社）" : "2. Platform Role Clarification"}
          </div>
          <p className="mt-2 text-sm leading-7 text-[#4B587C]">
            {isZh
              ? "ChinMate 是独立的预约与撮合协调平台，并非持牌旅行社；平台上的本地向导（Local Host）作为城市文化与生活陪伴者提供个性化陪同，不一定持有国家导游资格证。"
              : "ChinMate operates as an independent booking and coordination platform, not a licensed travel agency. Local Hosts offer personal cultural companionship and local logistics help and do not necessarily hold official tour guide licenses."}
          </p>
        </div>

        <div className="rounded-3xl border border-[#E8E2D9] bg-white p-6">
          <div className="flex items-center gap-2 text-lg font-extrabold text-[#13224A]">
            <Lock className="h-5 w-5 text-amber-600" />
            {isZh ? "3. 站内沟通与隐私保护" : "3. Privacy & On-Platform Protection"}
          </div>
          <p className="mt-2 text-sm leading-7 text-[#4B587C]">
            {isZh
              ? "在预约请求经双方确认并锁定之前，平台不会公开暴露向导与游客的私人手机号或微信账号，所有行前咨询与档期变更均留痕可追溯。"
              : "Private phone numbers and messaging handles remain protected until a booking is formally confirmed, ensuring traceable coordination and safety for both sides."}
          </p>
        </div>
      </div>
    </div>
  );
}
