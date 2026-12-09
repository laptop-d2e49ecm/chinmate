"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { Locale } from "@/lib/i18n";

const CONSENT_KEY = "chinmate_cookie_consent_v1";

export function CookieConsentBanner({ locale }: { locale: Locale }) {
  const isZh = locale === "zh-CN";
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CONSENT_KEY);
      if (!saved) {
        setVisible(true);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const choose = (level: "all" | "essential") => {
    try {
      window.localStorage.setItem(
        CONSENT_KEY,
        JSON.stringify({ level, updatedAt: new Date().toISOString() })
      );
    } catch {
      // Ignore storage restrictions
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label={isZh ? "Cookie 隐私提示" : "Cookie consent"}
      className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-2xl rounded-2xl border border-[#E8E2D9] bg-white/95 p-4 shadow-xl backdrop-blur sm:left-6 sm:right-auto"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#4B587C]">
          <Cookie className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold text-[#13224A]">
              {isZh ? "隐私与 Cookie 偏好（GDPR）" : "Your Privacy & Cookie Choices (GDPR)"}
            </p>
            <p className="mt-0.5">
              {isZh
                ? "我们仅使用必要的登录会话 Cookie 与币种偏好存储，无第三方广告追踪。详情见"
                : "We use essential cookies for secure login and optional preference storage for display currency—zero ad trackers. Read our "}
              <Link
                href={`/${locale}/privacy`}
                className="ml-1 font-semibold text-[#2563EB] hover:underline"
              >
                {isZh ? "隐私政策" : "Privacy Policy"}
              </Link>
              {isZh ? "。" : "."}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => choose("essential")}
            className="rounded-full border border-[#D6CEC2] bg-[#FAF7F2] px-3.5 py-1.5 text-xs font-bold text-[#13224A] hover:border-[#13224A]"
          >
            {isZh ? "仅必要 Cookie" : "Essential Only"}
          </button>
          <button
            type="button"
            onClick={() => choose("all")}
            className="rounded-full bg-[#13224A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#2563EB]"
          >
            {isZh ? "全部同意" : "Accept All"}
          </button>
        </div>
      </div>
    </div>
  );
}
