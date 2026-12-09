import React from "react";
import { Locale, normalizeLocale } from "@/lib/i18n";
import { AuthForm } from "@/components/AuthForm";

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";

  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-black text-[#13224A]">
          {isZh ? "欢迎回到 ChinMate" : "Welcome to ChinMate"}
        </h1>
        <p className="mt-2 text-sm text-[#4B587C]">
          {isZh
            ? "登录以提交向导预约请求、追踪订单状态，或切换运营管理员视角体验全流程。"
            : "Sign in to send booking requests, track confirmations, or explore the admin operations workflow."}
        </p>
      </div>

      <AuthForm locale={l} nextUrl={sp.next} />
    </div>
  );
}
