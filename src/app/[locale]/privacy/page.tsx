import React from "react";
import { Cookie, Database, Lock, Mail } from "lucide-react";
import { Locale, normalizeLocale } from "@/lib/i18n";

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
        <Lock className="h-3.5 w-3.5" />
        {isZh ? "GDPR 兼容隐私政策 · 2026-12 更新" : "GDPR-Aligned Privacy Policy · Dec 2026"}
      </div>
      <h1 className="mt-3 text-3xl font-black text-[#13224A]">
        {isZh ? "ChinMate 隐私政策与 Cookie 说明" : "Privacy Policy & Cookie Notice"}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-[#4B587C]">
        {isZh
          ? "我们高度重视海内外用户的个人数据安全，遵循数据最小化原则，面向欧盟及全球游客提供透明的数据访问与删除权利。"
          : "ChinMate follows strict data minimization and GDPR transparency principles for travelers worldwide."}
      </p>

      <div className="mt-8 space-y-5">
        <section className="rounded-3xl border border-[#E8E2D9] bg-white p-6">
          <div className="flex items-center gap-2 text-lg font-extrabold text-[#13224A]">
            <Database className="h-5 w-5 text-[#2563EB]" />
            {isZh ? "1. 我们收集哪些信息及用途" : "1. Data We Collect & Why"}
          </div>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-[#4B587C]">
            <li>
              {isZh
                ? "账号与预约信息：邮箱、称呼、出行日期/人数及行程备注，仅用于向您选定的本地 Host 发起预约撮合与订单状态同步。"
                : "Account & Booking Data: email, preferred name, trip dates, group size, and notes—used solely to coordinate your booking with your chosen Local Host."}
            </li>
            <li>
              {isZh
                ? "站内沟通记录：订单聊天记录仅对订单双方及争议仲裁客服可见，锁档前绝不对外暴露私人手机号或微信。"
                : "On-Platform Chat: visible only to the traveler, assigned Host, and dispute support. Personal phone numbers and messaging handles are never publicly exposed."}
            </li>
          </ul>
        </section>

        <section className="rounded-3xl border border-[#E8E2D9] bg-white p-6">
          <div className="flex items-center gap-2 text-lg font-extrabold text-[#13224A]">
            <Cookie className="h-5 w-5 text-amber-600" />
            {isZh ? "2. Cookie 与本地存储使用（GDPR 合规）" : "2. Cookies & Local Storage (GDPR)"}
          </div>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-[#4B587C]">
            <li>
              <strong>{isZh ? "必要 Cookie（Essential）：" : "Essential Cookies:"}</strong>{" "}
              {isZh
                ? "仅用于维持安全登录会话（HttpOnly 签名 Cookie `chinmate_session`），不含广告追踪代码。"
                : "Strictly necessary signed HttpOnly session cookie (chinmate_session) for secure login. Zero third-party ad trackers."}
            </li>
            <li>
              <strong>{isZh ? "偏好存储（Preferences）：" : "Preference Storage:"}</strong>{" "}
              {isZh
                ? "在您点击同意后，用于记住您选择的展示币种（如 USD / EUR / CNY）与 Cookie 同意状态；您可随时选择「仅保留必要 Cookie」。"
                : "With your consent, stores your preferred display currency (e.g., USD / EUR / CNY) and consent choice. You may choose Essential Only at any time."}
            </li>
          </ul>
        </section>

        <section className="rounded-3xl border border-[#E8E2D9] bg-white p-6">
          <div className="flex items-center gap-2 text-lg font-extrabold text-[#13224A]">
            <Mail className="h-5 w-5 text-emerald-600" />
            {isZh ? "3. 您的 GDPR 数据权利与联系方式" : "3. Your GDPR Rights & Contact"}
          </div>
          <p className="mt-2.5 text-sm leading-7 text-[#4B587C]">
            {isZh
              ? "您有权随时申请导出、更正或永久删除您在 ChinMate 的账号及个人预约记录。请发送邮件至 hello@chinmate.demo，我们将在 48 小时内响应处理。"
              : "You have the right to request access, correction, export, or erasure of your personal data at any time by emailing hello@chinmate.demo (handled within 48 hours)."}
          </p>
        </section>
      </div>
    </div>
  );
}
