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
            {isZh ? "2. 平台合规角色声明（仅信息撮合与本地陪同，非旅行社）" : "2. Platform Role Clarification (Not a Travel Agency)"}
          </div>
          <p className="mt-2 text-sm leading-7 text-[#4B587C]">
            {isZh
              ? "ChinMate 仅提供信息撮合与本地生活/文化陪同对接服务，并非旅行社，不组织跟团游、不代订机票酒店，也不提供持证导游或景区商业讲解服务。进入故宫、博物馆等重点场馆时，本地同行者（Local Host / Cultural Companion）仅提供陪行、翻译及协助租用官方语音导览器/预约景区官方讲解。"
              : "ChinMate operates strictly as an independent information-matching and local companionship platform—not a travel agency. We do not organize group tours, book flights/hotels, or sell licensed tour guide services. When visiting regulated monuments or museums, Local Hosts and Cultural Companions provide personal accompaniment, translation, and help arranging official museum audio guides or on-site official docents."}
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
