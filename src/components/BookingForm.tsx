"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Locale } from "@/lib/i18n";
import { splitDepositAndBalance } from "@/domain/booking";
import { useCurrency } from "@/components/CurrencyProvider";

interface BookingFormProps {
  locale: Locale;
  hostId: string;
  hostName: string;
  hourlyRateCny: number;
  minHours: number;
  maxHours: number;
  maxGuests: number;
  availabilitySlots: string[];
  isLoggedIn: boolean;
}

function createClientIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `bk-${globalThis.crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `bk-${Date.now()}-${hex}`;
}

export function BookingForm({
  locale,
  hostId,
  hostName,
  hourlyRateCny,
  minHours,
  maxHours,
  maxGuests,
  availabilitySlots,
  isLoggedIn,
}: BookingFormProps) {
  const isZh = locale === "zh-CN";
  const router = useRouter();
  const { currency, formatPrice } = useCurrency();

  const defaultDate = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState(availabilitySlots[0] || "09:00");
  const [durationHours, setDurationHours] = useState(Math.max(minHours, 4));
  const [guests, setGuests] = useState(Math.min(2, maxGuests));
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdCode, setCreatedCode] = useState("");
  const idempotencyKeyRef = useRef<string>(createClientIdempotencyKey());
  const prevCurrencyRef = useRef(currency);

  const resetIdempotencyKey = () => {
    idempotencyKeyRef.current = createClientIdempotencyKey();
  };

  useEffect(() => {
    if (prevCurrencyRef.current !== currency) {
      prevCurrencyRef.current = currency;
      idempotencyKeyRef.current = createClientIdempotencyKey();
    }
  }, [currency]);

  const totalCny = hourlyRateCny * durationHours;
  const { depositCny, balanceCny } = splitDepositAndBalance(totalCny, 0.3);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn) {
      router.push(`/${locale}/login?next=/${locale}/hosts/${hostId}`);
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          hostId,
          date,
          startTime,
          durationHours,
          guests,
          displayCurrency: currency,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to submit request.");
      } else {
        setCreatedCode(data.booking.bookingCode);
      }
    } catch {
      setError(isZh ? "提交失败，请检查网络连接。" : "Network error. Please retry.");
    } finally {
      setSubmitting(false);
    }
  };

  if (createdCode) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-md">
        <CheckCircle2 className="h-10 w-10 text-emerald-600" />
        <h3 className="mt-3 text-lg font-extrabold text-[#13224A]">
          {isZh ? "0 元预约请求已发给向导！" : "Zero-Fee Request Sent!"}
        </h3>
        <p className="mt-1 text-sm text-[#4B587C]">
          {isZh
            ? `单号 ${createdCode}。待 ${hostName} 在向导工作台确认档期后，再付 30% 定金（${formatPrice(depositCny)}）锁档并解锁双语打车卡！`
            : `Ref ${createdCode}. Once ${hostName} accepts in their Host Workspace, pay the 30% deposit (${formatPrice(depositCny)}) to lock your slot & unlock your Taxi Card.`}
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Link
            href={`/${locale}/bookings`}
            className="rounded-full bg-[#2563EB] py-2.5 text-center text-sm font-bold text-white hover:bg-[#1D4ED8]"
          >
            {isZh ? "去我的预约查看进度与聊天" : "Track Booking & Chat"}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-[#E8E2D9] bg-white p-6 shadow-md"
    >
      <div className="flex items-baseline justify-between border-b border-[#F1ECE4] pb-4">
        <div>
          <span className="text-2xl font-extrabold text-[#13224A]">
            {formatPrice(hourlyRateCny)}
          </span>
          <span className="text-sm text-[#4B587C]">
            {isZh ? " / 小时（按小时计费）" : " / hour"}
          </span>
        </div>
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
          {isZh ? "0 元提交 · 确认后付 30% 定金" : "$0 now · 30% deposit later"}
        </span>
      </div>

      <div className="mt-4 space-y-3.5">
        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[#13224A]">
            <Calendar className="h-3.5 w-3.5 text-[#2563EB]" />
            {isZh ? "期望日期" : "Preferred Date"}
          </label>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              resetIdempotencyKey();
            }}
            className="w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] px-3 py-2.5 text-sm font-medium text-[#13224A]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[#13224A]">
              <Clock className="h-3.5 w-3.5 text-[#2563EB]" />
              {isZh ? "开始时段" : "Start Time"}
            </label>
            <div className="relative">
              <select
                value={startTime}
                onChange={(e) => {
                  setStartTime(e.target.value);
                  resetIdempotencyKey();
                }}
                className="clean-select w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] py-2.5 pl-3 pr-8 text-sm font-medium text-[#13224A]"
              >
                {availabilitySlots.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4B587C]" />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#13224A]">
              {isZh ? "体验时长" : "Duration"}
            </label>
            <div className="relative">
              <select
                value={durationHours}
                onChange={(e) => {
                  setDurationHours(Number(e.target.value));
                  resetIdempotencyKey();
                }}
                className="clean-select w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] py-2.5 pl-3 pr-8 text-sm font-medium text-[#13224A]"
              >
                {Array.from(
                  { length: maxHours - minHours + 1 },
                  (_, i) => minHours + i
                ).map((h) => (
                  <option key={h} value={h}>
                    {isZh ? `${h} 小时` : `${h} hours`}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4B587C]" />
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[#13224A]">
            <Users className="h-3.5 w-3.5 text-[#2563EB]" />
            {isZh ? `出行人数（最多 ${maxGuests} 人）` : `Travelers (max ${maxGuests})`}
          </label>
          <div className="relative">
            <select
              value={guests}
              onChange={(e) => {
                setGuests(Number(e.target.value));
                resetIdempotencyKey();
              }}
              className="clean-select w-full rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] py-2.5 pl-3 pr-8 text-sm font-medium text-[#13224A]"
            >
              {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {isZh ? `${n} 人` : `${n} guest${n > 1 ? "s" : ""}`}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4B587C]" />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-[#13224A]">
            {isZh ? "行程想法 / 备注（向导接单前可见）" : "Trip Notes (visible to Host)"}
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              resetIdempotencyKey();
            }}
            placeholder={
              isZh
                ? "例如：不吃太辣、想逛老巷咖啡、带孩子节奏慢一点..."
                : "e.g., Mild spice, love hidden coffee alleys, relaxed pace..."
            }
            className="w-full resize-none rounded-xl border border-[#E8E2D9] bg-[#FAF7F2] px-3 py-2 text-xs text-[#13224A]"
          />
        </div>
      </div>

      {/* Transparent 30% Deposit + 70% Escrow Balance Breakdown */}
      <div className="mt-4 space-y-1.5 rounded-xl bg-[#EEF4FF] p-3.5 text-xs">
        <div className="flex items-center justify-between font-bold text-[#13224A]">
          <span>
            {isZh ? `服务总价 (${durationHours}小时)` : `Total (${durationHours}h)`}
          </span>
          <span className="text-sm">{formatPrice(totalCny)}</span>
        </div>
        <div className="flex items-center justify-between text-[#2563EB] font-bold">
          <span>{isZh ? "① 向导接单后付 30% 定金锁档" : "1. 30% Deposit after confirmation"}</span>
          <span>{formatPrice(depositCny)}</span>
        </div>
        <div className="flex items-center justify-between text-[#4B587C]">
          <span>{isZh ? "② 行前 24h 付 70% 尾款至平台托管" : "2. 70% Balance into Escrow (24h prior)"}</span>
          <span>{formatPrice(balanceCny)}</span>
        </div>
        <p className="border-t border-blue-200/70 pt-1.5 text-[11px] text-[#4B587C]">
          {isZh
            ? `底层以人民币精准核算：总计 ¥${totalCny}（定金 ¥${depositCny} + 尾款 ¥${balanceCny}）`
            : `Settled in CNY: ¥${totalCny} (¥${depositCny} deposit + ¥${balanceCny} escrow balance)`}
        </p>
      </div>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="mt-4 w-full rounded-full bg-[#2563EB] py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:opacity-60"
      >
        {submitting
          ? isZh
            ? "正在提交请求..."
            : "Sending request..."
          : isLoggedIn
          ? isZh
            ? "0 元提交预约请求"
            : "Send $0 Booking Request"
          : isZh
          ? "登录后 0 元提交预约"
          : "Log in to Send Request"}
      </button>

      <div className="mt-3 space-y-2 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-[11px] leading-relaxed text-[#4B587C]">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            <strong className="text-[#13224A]">
              {isZh ? "清晰退改与担保：" : "Clear Refund & Escrow: "}
            </strong>
            {isZh
              ? "0 元提交意向；锁档后距出发 ≥72 小时取消全额退定金；70% 尾款由平台托管，玩完 24h 无异议才打款。"
              : "$0 to inquire; 100% deposit refund if cancelled 72h+ prior; 70% balance held in Platform Escrow until after your outing."}
          </span>
        </div>
        <p className="pl-6 text-[11px] text-[#4B587C]">
          {isZh
            ? "仅含本地陪同时间费（门票/餐饮实付，非旅行社）。提交即同意"
            : "Covers Local Host companionship time only (not a travel agency). By sending you agree to our "}
          <Link
            href={`/${locale}/refund-policy`}
            className="mx-1 font-semibold text-[#2563EB] hover:underline"
          >
            {isZh ? "退改政策" : "Cancellation Policy"}
          </Link>
          {isZh ? "与" : "&"}
          <Link
            href={`/${locale}/terms`}
            className="ml-1 font-semibold text-[#2563EB] hover:underline"
          >
            {isZh ? "服务条款" : "Terms"}
          </Link>
          {isZh ? "。" : "."}
        </p>
      </div>
    </form>
  );
}
