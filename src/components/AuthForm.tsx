"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, ShieldCheck, User } from "lucide-react";
import { Locale } from "@/lib/i18n";
import { sanitizeRedirectPath } from "@/lib/runtime-mode";

export function AuthForm({
  locale,
  nextUrl,
  demoAuthEnabled = false,
}: {
  locale: Locale;
  nextUrl?: string;
  demoAuthEnabled?: boolean;
}) {
  const isZh = locale === "zh-CN";
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [preferredName, setPreferredName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSuccessRedirect = (role: string) => {
    const defaultDest =
      role === "ADMIN"
        ? `/${locale}/admin`
        : role === "HOST"
        ? `/${locale}/host-dashboard`
        : `/${locale}/bookings`;
    const dest = sanitizeRedirectPath(nextUrl, defaultDest);
    router.push(dest);
    router.refresh();
  };

  const submitAuth = async (targetMode: "login" | "register") => {
    setLoading(true);
    setError("");
    try {
      const endpoint =
        targetMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        targetMode === "login"
          ? { email, password }
          : { preferredName, email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed.");
      } else {
        handleSuccessRedirect(data.user.role);
      }
    } catch {
      setError(isZh ? "请求异常，请重试。" : "Network error.");
    } finally {
      setLoading(false);
    }
  };

  const submitDemoRole = async (role: "TRAVELER" | "HOST" | "ADMIN") => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/demo-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Demo authentication failed.");
      } else {
        handleSuccessRedirect(data.user.role);
      }
    } catch {
      setError(isZh ? "请求异常，请重试。" : "Network error.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-[#E8E2D9] bg-white p-7 shadow-md">
      {/* 1-Click 3-Role Switcher (rendered ONLY in verified demo/test environments) */}
      {demoAuthEnabled && (
        <div className="mb-6 rounded-2xl border border-blue-100 bg-[#EEF4FF] p-4">
          <p className="text-xs font-extrabold text-[#13224A]">
            {isZh
              ? "测试环境演示模式：一键切换 3 大身份体验完整闭环（仅限独立测试库）"
              : "Test Environment Demo Mode: One-Click 3-Role Switcher"}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => submitDemoRole("TRAVELER")}
              className="flex flex-col items-center gap-1 rounded-xl bg-white p-3 text-xs font-bold text-[#13224A] shadow-sm transition hover:bg-blue-50"
            >
              <User className="h-4 w-4 text-[#2563EB]" />
              <span>{isZh ? "游客 · Alex" : "Traveler · Alex"}</span>
              <span className="text-[10px] font-normal text-[#4B587C]">
                {isZh ? "付定金/打车卡/申诉" : "Deposit/Taxi/Dispute"}
              </span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => submitDemoRole("HOST")}
              className="flex flex-col items-center gap-1 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-bold text-amber-950 shadow-sm transition hover:bg-amber-100"
            >
              <Briefcase className="h-4 w-4 text-amber-700" />
              <span>{isZh ? "本地 Host · Claire" : "Host · Claire"}</span>
              <span className="text-[10px] font-normal text-amber-800">
                {isZh ? "接单/站内沟通" : "Accept & Chat"}
              </span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => submitDemoRole("ADMIN")}
              className="flex flex-col items-center gap-1 rounded-xl bg-[#13224A] p-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#1E3A8A]"
            >
              <ShieldCheck className="h-4 w-4 text-blue-300" />
              <span>{isZh ? "运营 · Admin" : "Admin · Spencer"}</span>
              <span className="text-[10px] font-normal text-blue-200">
                {isZh ? "裁决争议/审向导" : "Disputes & Vetting"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Standard Login / Register */}
      <div className="grid grid-cols-2 rounded-full bg-[#FAF7F2] p-1">
        <button
          type="button"
          onClick={() => setMode("login")}
          className={`rounded-full py-2 text-xs font-bold transition ${
            mode === "login" ? "bg-white text-[#13224A] shadow-sm" : "text-[#4B587C]"
          }`}
        >
          {isZh ? "账号登录" : "Log in"}
        </button>
        <button
          type="button"
          onClick={() => setMode("register")}
          className={`rounded-full py-2 text-xs font-bold transition ${
            mode === "register" ? "bg-white text-[#13224A] shadow-sm" : "text-[#4B587C]"
          }`}
        >
          {isZh ? "注册游客账号" : "Sign up"}
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitAuth(mode);
        }}
        className="mt-4 space-y-3"
      >
        {mode === "register" && (
          <input
            type="text"
            required
            value={preferredName}
            onChange={(e) => setPreferredName(e.target.value)}
            placeholder={isZh ? "称呼 / 昵称" : "Preferred Name"}
            className="w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#13224A]"
          />
        )}
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#13224A]"
        />
        <input
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={isZh ? "密码" : "Password"}
          className="w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#13224A]"
        />
        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-full bg-[#2563EB] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-60"
        >
          {loading ? "..." : mode === "login" ? (isZh ? "登录" : "Log in") : (isZh ? "创建游客账号" : "Create Account")}
        </button>
      </form>
    </div>
  );
}
