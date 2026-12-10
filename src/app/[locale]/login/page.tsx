import React from "react";
import { Locale, normalizeLocale } from "@/lib/i18n";
import { isDemoAuthEnabled, sanitizeRedirectPath } from "@/lib/runtime-mode";
import { AuthForm } from "@/components/AuthForm";

export const dynamic = "force-dynamic";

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
  const demoAuthEnabled = isDemoAuthEnabled();
  const safeNextUrl = sanitizeRedirectPath(sp.next, "");

  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-black text-[#13224A]">
          {isZh ? "欢迎回到 ChinMate" : "Welcome to ChinMate"}
        </h1>
        <p className="mt-2 text-sm text-[#4B587C]">
          {isZh
            ? "登录以提交本地同行者预约请求并追踪订单状态。"
            : "Sign in to send Local Host booking requests and track order status."}
        </p>
      </div>

      <AuthForm
        locale={l}
        nextUrl={safeNextUrl || undefined}
        demoAuthEnabled={demoAuthEnabled}
      />
    </div>
  );
}
