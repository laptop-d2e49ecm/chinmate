"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  ShieldCheck,
  Users,
} from "lucide-react";
import { ESCROW_LABELS, Locale, STATUS_LABELS } from "@/lib/i18n";
import { CancelPolicyResult } from "@/domain/booking";
import { useCurrency } from "@/components/CurrencyProvider";
import { OrderChatBox, OrderMessage } from "@/components/OrderChatBox";

export interface BookingItem {
  id: string;
  bookingCode: string;
  date: string;
  startTime: string;
  durationHours: number;
  guests: number;
  totalCny: number;
  depositCny: number;
  balanceCny: number;
  displayCurrency: string;
  notes: string;
  status: string;
  escrowStatus: string;
  meetingPointEn: string;
  meetingPointZh: string;
  driverNoteZh: string;
  disputeReason: string;
  refundAmountCny: number;
  host: {
    id: string;
    displayName: string;
    avatarUrl: string;
    city: { nameEn: string; nameZh: string };
  };
  cancelPolicy: CancelPolicyResult;
  messages: OrderMessage[];
}

export function BookingsClient({
  locale,
  initialBookings,
  demoPaymentsEnabled = false,
}: {
  locale: Locale;
  initialBookings: BookingItem[];
  demoPaymentsEnabled?: boolean;
}) {
  const isZh = locale === "zh-CN";
  const { formatPrice } = useCurrency();
  const [bookings, setBookings] = useState(initialBookings);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [disputeOpenId, setDisputeOpenId] = useState<string | null>(null);
  const [disputeText, setDisputeText] = useState("");

  const transition = async (
    id: string,
    nextStatus: string,
    extra?: { disputeReason?: string }
  ) => {
    setBusyId(id);
    setFeedback("");
    try {
      const res = await fetch(`/api/bookings/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nextStatus, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || "Action failed.");
      } else {
        setBookings((prev) =>
          prev.map((b) =>
            b.id === id
              ? {
                  ...b,
                  status: data.booking.status,
                  escrowStatus: data.booking.escrowStatus,
                  meetingPointEn: data.booking.meetingPointEn,
                  meetingPointZh: data.booking.meetingPointZh,
                  driverNoteZh: data.booking.driverNoteZh,
                  disputeReason: data.booking.disputeReason,
                  refundAmountCny: data.booking.refundAmountCny,
                }
              : b
          )
        );
        setDisputeOpenId(null);
        setDisputeText("");
        setFeedback(
          isZh
            ? `操作成功！订单已更新至：${STATUS_LABELS[data.booking.status]?.["zh-CN"] || data.booking.status}`
            : `Updated! Status is now: ${STATUS_LABELS[data.booking.status]?.en || data.booking.status}`
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  if (bookings.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-[#D6CEC2] bg-white p-12 text-center">
        <p className="text-lg font-extrabold text-[#13224A]">
          {isZh ? "还没有预约记录" : "No booking requests yet"}
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <Link
            href={`/${locale}/hosts`}
            className="rounded-full bg-[#2563EB] px-5 py-2.5 text-xs font-bold text-white"
          >
            {isZh ? "探索向导" : "Explore Hosts"}
          </Link>
          <Link
            href={`/${locale}/planner`}
            className="rounded-full bg-[#EEF4FF] px-5 py-2.5 text-xs font-bold text-[#2563EB]"
          >
            {isZh ? "AI 智能规划" : "AI Planner"}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback}
        </div>
      )}

      {bookings.map((b) => {
        const meta = STATUS_LABELS[b.status] || {
          en: b.status,
          "zh-CN": b.status,
          tone: "bg-slate-100 text-slate-700 border-slate-200",
        };
        const escrowLabel = ESCROW_LABELS[b.escrowStatus]?.[locale] || b.escrowStatus;
        const hasTaxiCard = Boolean(b.driverNoteZh);

        return (
          <div
            key={b.id}
            className="rounded-3xl border border-[#E8E2D9] bg-white p-6 shadow-sm"
          >
            {/* Header Row */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-4">
                <img
                  src={b.host.avatarUrl}
                  alt={b.host.displayName}
                  className="h-16 w-16 shrink-0 rounded-2xl object-cover"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#4B587C]">
                      {b.bookingCode}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.tone}`}
                    >
                      {meta[locale]}
                    </span>
                  </div>
                  <Link
                    href={`/${locale}/hosts/${b.host.id}`}
                    className="mt-1 block text-base font-extrabold text-[#13224A] hover:text-[#2563EB]"
                  >
                    {b.host.displayName}
                  </Link>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4B587C]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
                      {isZh ? b.host.city.nameZh : b.host.city.nameEn}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[#2563EB]" />
                      {b.date} · {b.startTime}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#2563EB]" />
                      {b.durationHours}h
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-[#2563EB]" />
                      {b.guests}
                    </span>
                  </div>
                </div>
              </div>

              {/* Price & Escrow Box */}
              <div className="rounded-2xl bg-[#FAF7F2] px-4 py-3 text-xs border border-[#F1ECE4] sm:text-right">
                <div className="text-base font-extrabold text-[#13224A]">
                  {formatPrice(b.totalCny)}{" "}
                  <span className="text-[11px] font-normal text-[#4B587C]">
                    (¥{b.totalCny})
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-[#4B587C]">
                  {isZh
                    ? `30% 定金 ${formatPrice(b.depositCny)} · 70% 尾款 ${formatPrice(b.balanceCny)}`
                    : `30% Deposit ${formatPrice(b.depositCny)} · 70% Balance ${formatPrice(b.balanceCny)}`}
                </div>
                <div className="mt-1.5 inline-flex items-center gap-1 font-bold text-[#2563EB]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {escrowLabel}
                </div>
              </div>
            </div>

            {/* Stage Action Buttons */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-[#F1ECE4] pt-4">
              {b.status === "CONFIRMED" &&
                (demoPaymentsEnabled ? (
                  <button
                    disabled={busyId === b.id}
                    onClick={() => transition(b.id, "DEPOSIT_PAID")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#2563EB] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-60"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    {isZh
                      ? `[测试模拟] 支付 30% 定金锁档（${formatPrice(b.depositCny)}）`
                      : `[Demo] Simulate 30% Deposit (${formatPrice(b.depositCny)})`}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900">
                    <CreditCard className="h-3.5 w-3.5" />
                    {isZh
                      ? "当前环境尚未接入真实收款渠道（已禁止直接模拟支付）"
                      : "Online payment gateway is not enabled in this environment"}
                  </span>
                ))}

              {b.status === "DEPOSIT_PAID" &&
                (demoPaymentsEnabled ? (
                  <button
                    disabled={busyId === b.id}
                    onClick={() => transition(b.id, "BALANCE_PAID")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-teal-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-60"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {isZh
                      ? `[测试模拟] 付 70% 尾款至平台托管（${formatPrice(b.balanceCny)}）`
                      : `[Demo] Simulate 70% Escrow Balance (${formatPrice(b.balanceCny)})`}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {isZh
                      ? "尾款线上支付尚未开通（禁止直接模拟付款）"
                      : "Online balance payment is not enabled in this environment"}
                  </span>
                ))}

              {b.status === "BALANCE_PAID" && (
                <>
                  <button
                    disabled={busyId === b.id}
                    onClick={() => transition(b.id, "COMPLETED")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isZh
                      ? "确认体验满意 · 放款结算给向导"
                      : "Confirm Outing Completed · Release Escrow"}
                  </button>
                  <button
                    disabled={busyId === b.id}
                    onClick={() =>
                      setDisputeOpenId(disputeOpenId === b.id ? null : b.id)
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {isZh
                      ? "体验严重不符？发起争议冻结托管款"
                      : "Issue with Outing? Freeze Escrow & Dispute"}
                  </button>
                </>
              )}

              {(b.status === "SUBMITTED" ||
                b.status === "CONFIRMED" ||
                b.status === "DEPOSIT_PAID") && (
                <button
                  disabled={busyId === b.id}
                  onClick={() =>
                    transition(b.id, b.cancelPolicy.targetStatus)
                  }
                  className="rounded-full border border-[#E8E2D9] px-4 py-2 text-xs font-bold text-[#4B587C] hover:border-rose-300 hover:text-rose-700"
                >
                  {b.status === "DEPOSIT_PAID"
                    ? b.cancelPolicy.ruleCode === "BR-05-FULL_DEPOSIT"
                      ? isZh
                        ? "取消预约（≥72h 全额退定金）"
                        : "Cancel (≥72h Full Deposit Refund)"
                      : isZh
                      ? "取消预约（<72h 定金不退，免收尾款）"
                      : "Cancel (<72h Deposit Non-refundable)"
                    : isZh
                    ? "免费取消预约请求"
                    : "Cancel Request Free"}
                </button>
              )}
            </div>

            {/* Dispute Reason Input Drawer */}
            {disputeOpenId === b.id && (
              <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
                <p className="text-xs font-bold text-rose-800">
                  {isZh
                    ? "发起争议后，平台将立即冻结全额托管款（暂停向向导打款），由人工客服核实后判部分退款（如 50%）或 100% 全额退款："
                    : "Filing a dispute immediately freezes 100% of escrowed funds until our concierge reviews and issues a partial or full refund:"}
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={disputeText}
                    onChange={(e) => setDisputeText(e.target.value)}
                    placeholder={
                      isZh
                        ? "请简述具体违约情况（如迟到超过 1 小时、带去购物点等）..."
                        : "Describe the issue (e.g., late arrival, unapproved shopping stop)..."
                    }
                    className="flex-1 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs text-[#13224A]"
                  />
                  <button
                    disabled={busyId === b.id}
                    onClick={() =>
                      transition(b.id, "DISPUTED", {
                        disputeReason:
                          disputeText || "Traveler reported service mismatch within 24h.",
                      })
                    }
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    {isZh ? "确认冻结并申诉" : "Freeze & Submit"}
                  </button>
                </div>
              </div>
            )}

            {/* Dispute / Refund Notice */}
            {b.status === "DISPUTED" && (
              <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
                <strong>{isZh ? "争议原因：" : "Dispute reason: "}</strong>
                {b.disputeReason} —{" "}
                {isZh
                  ? "托管资金已冻结，可切换「运营管理员」账号在后台裁决部分/全额退款。"
                  : "Escrow frozen. Switch to Demo Admin to arbitrate partial/full refund."}
              </div>
            )}

            {b.status === "REFUNDED" && b.refundAmountCny > 0 && (
              <div className="mt-3 rounded-2xl border border-purple-200 bg-purple-50 p-3.5 text-xs font-bold text-purple-800">
                {isZh
                  ? `已原路退款 ${formatPrice(b.refundAmountCny)}（¥${b.refundAmountCny} CNY）`
                  : `Refunded ${formatPrice(b.refundAmountCny)} (¥${b.refundAmountCny} CNY)`}
              </div>
            )}

            {/* Bilingual Taxi Card (Unlocked after 30% Deposit Paid!) */}
            {hasTaxiCard &&
              b.status !== "CANCELLED" &&
              b.status !== "REFUNDED" && (
                <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
                    <Car className="h-4 w-4 text-amber-700" />
                    {isZh
                      ? "已解锁：中英双语打车卡（Taxi Card — 直接出示给中国出租车司机）"
                      : "Unlocked: Bilingual Taxi Card (Show Directly to Your Chinese Driver)"}
                  </div>
                  <p className="mt-1.5 text-xs text-[#4B587C]">
                    <strong>{isZh ? "会合点：" : "Meeting Point: "}</strong>
                    {isZh ? b.meetingPointZh : b.meetingPointEn}
                  </p>
                  <div className="mt-2 rounded-xl bg-white p-3 text-sm font-black tracking-wide text-[#13224A] border border-amber-200">
                    {b.driverNoteZh}
                  </div>
                </div>
              )}

            {/* Simplified 72h Policy Tip */}
            {(b.status === "SUBMITTED" ||
              b.status === "CONFIRMED" ||
              b.status === "DEPOSIT_PAID") && (
              <p className="mt-3 text-[11px] text-[#4B587C]">
                <strong>[{b.cancelPolicy.ruleCode}] </strong>
                {isZh ? b.cancelPolicy.summaryZh : b.cancelPolicy.summaryEn}
              </p>
            )}

            {/* In-App Protected Order Chat */}
            <OrderChatBox
              bookingId={b.id}
              locale={locale}
              initialMessages={b.messages}
              currentRole="TRAVELER"
            />
          </div>
        );
      })}
    </div>
  );
}
