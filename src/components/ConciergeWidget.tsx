"use client";

import React, { useState } from "react";
import { CheckCircle2, MessageCircle, Send, X } from "lucide-react";
import { Locale } from "@/lib/i18n";

const QUICK_TOPICS = {
  en: [
    "Trip Planning & Host Match",
    "Booking & Availability",
    "Payments & Refunds",
    "240h Visa / Alipay Help",
  ],
  "zh-CN": [
    "行程规划与向导推荐",
    "档期确认与预约问题",
    "支付与阶梯退款咨询",
    "入境支付 / 过境免签帮助",
  ],
};

export function ConciergeWidget({ locale }: { locale: Locale }) {
  const isZh = locale === "zh-CN";
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState(QUICK_TOPICS[locale][0]);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/concierge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, topic, message }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to send");
      } else {
        setSent(true);
        setMessage("");
      }
    } catch {
      setError(isZh ? "网络异常，请稍后重试" : "Network error, please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {open && (
        <div className="mb-3 w-[340px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-[#E8E2D9] bg-white shadow-2xl">
          <div className="flex items-center justify-between bg-[#13224A] px-4 py-3.5 text-white">
            <div>
              <div className="text-sm font-bold">
                {isZh ? "ChinMate 人工旅行顾问" : "ChinMate Human Concierge"}
              </div>
              <div className="text-[11px] text-blue-200">
                {isZh ? "无需登录 · 12 小时内真人回复" : "No account required · Human reply in 12h"}
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close concierge"
              className="rounded-lg p-1 text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-4">
            {sent ? (
              <div className="py-5 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <p className="mt-2 text-sm font-bold text-[#13224A]">
                  {isZh ? "咨询已收到！" : "Message received!"}
                </p>
                <p className="mt-1 text-xs text-[#4B587C]">
                  {isZh
                    ? "我们的团队会在 12 小时内通过邮件联系你（运营后台可实时查看此工单）。"
                    : "Our team will reply via email within 12 hours (saved live in Admin Console)."}
                </p>
                <button
                  onClick={() => setSent(false)}
                  className="mt-4 rounded-full bg-[#EEF4FF] px-4 py-1.5 text-xs font-semibold text-[#2563EB]"
                >
                  {isZh ? "继续提问" : "Send another message"}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TOPICS[locale].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTopic(t)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                        topic === t
                          ? "bg-[#2563EB] text-white"
                          : "bg-[#FAF7F2] text-[#4B587C] border border-[#E8E2D9] hover:border-[#2563EB]"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={isZh ? "你的联系邮箱" : "Your email address"}
                  className="w-full rounded-xl border border-[#E8E2D9] px-3 py-2 text-xs text-[#13224A] focus:border-[#2563EB] focus:outline-none"
                />

                <textarea
                  required
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={
                    isZh
                      ? "告诉我们你的城市、日期或任何问题..."
                      : "Tell us your cities, dates, or questions..."
                  }
                  className="w-full resize-none rounded-xl border border-[#E8E2D9] px-3 py-2 text-xs text-[#13224A] focus:border-[#2563EB] focus:outline-none"
                />

                {error && <p className="text-xs text-rose-600">{error}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#2563EB] py-2 text-xs font-semibold text-white transition hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submitting
                    ? isZh
                      ? "发送中..."
                      : "Sending..."
                    : isZh
                    ? "发送给顾问"
                    : "Send to Concierge"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-[#1D4ED8]"
      >
        <MessageCircle className="h-5 w-5" />
        <span className="hidden sm:inline">{isZh ? "咨询顾问" : "Chat with us"}</span>
      </button>
    </div>
  );
}
