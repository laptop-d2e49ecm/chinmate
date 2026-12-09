"use client";

import React, { useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  ShieldCheck,
  User,
  Users,
  XCircle,
} from "lucide-react";
import { ESCROW_LABELS, Locale, STATUS_LABELS } from "@/lib/i18n";
import { OrderChatBox, OrderMessage } from "@/components/OrderChatBox";

export interface HostBookingItem {
  id: string;
  bookingCode: string;
  date: string;
  startTime: string;
  durationHours: number;
  guests: number;
  totalCny: number;
  depositCny: number;
  balanceCny: number;
  notes: string;
  status: string;
  escrowStatus: string;
  traveler: { preferredName: string; email: string };
  messages: OrderMessage[];
}

export function HostDashboardClient({
  locale,
  initialBookings,
}: {
  locale: Locale;
  initialBookings: HostBookingItem[];
}) {
  const isZh = locale === "zh-CN";
  const [bookings, setBookings] = useState(initialBookings);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState("");

  const handleDecision = async (id: string, nextStatus: "CONFIRMED" | "CANCELLED") => {
    setBusyId(id);
    setToast("");
    try {
      const res = await fetch(`/api/bookings/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nextStatus }),
      });
      const data = await res.json();
      if (res.ok) {
        setBookings((prev) =>
          prev.map((b) =>
            b.id === id
              ? {
                  ...b,
                  status: data.booking.status,
                  escrowStatus: data.booking.escrowStatus,
                }
              : b
          )
        );
        setToast(
          nextStatus === "CONFIRMED"
            ? isZh
              ? "已确认接单！系统已通知游客支付 30% 定金锁档。"
              : "Accepted! Traveler has been prompted to pay the 30% deposit."
            : isZh
            ? "已婉拒该预约并释放档期。"
            : "Declined and slot released."
        );
      } else {
        setToast(data.error || "Action failed");
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {toast}
        </div>
      )}

      {bookings.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#D6CEC2] bg-white p-12 text-center text-sm text-[#4B587C]">
          {isZh ? "暂时还没有收到新的游客预约请求。" : "No incoming traveler requests yet."}
        </div>
      ) : (
        bookings.map((b) => {
          const meta = STATUS_LABELS[b.status];
          const escrow = ESCROW_LABELS[b.escrowStatus]?.[locale] || b.escrowStatus;

          return (
            <div
              key={b.id}
              className="rounded-3xl border border-[#E8E2D9] bg-white p-6 shadow-sm"
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#4B587C]">
                      {b.bookingCode}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        meta?.tone || ""
                      }`}
                    >
                      {meta ? meta[locale] : b.status}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center gap-2 text-base font-extrabold text-[#13224A]">
                    <User className="h-4 w-4 text-[#2563EB]" />
                    {b.traveler.preferredName}
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4B587C]">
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
                      {b.guests} {isZh ? "人" : "guests"}
                    </span>
                  </div>

                  {b.notes && (
                    <p className="mt-2 rounded-xl bg-[#FAF7F2] px-3 py-2 text-xs text-[#4B587C]">
                      <strong>{isZh ? "游客需求备注：" : "Traveler Notes: "}</strong>
                      {b.notes}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl bg-[#EEF4FF] p-3.5 text-xs sm:text-right">
                  <div className="text-base font-extrabold text-[#13224A]">
                    ¥{b.totalCny} CNY
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#4B587C]">
                    {isZh
                      ? `定金 ¥${b.depositCny} + 尾款 ¥${b.balanceCny}`
                      : `Deposit ¥${b.depositCny} + Balance ¥${b.balanceCny}`}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1 font-bold text-[#2563EB]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {escrow}
                  </div>
                </div>
              </div>

              {/* Host Accept / Decline Controls */}
              {b.status === "SUBMITTED" && (
                <div className="mt-4 flex flex-wrap gap-2.5 border-t border-[#F1ECE4] pt-4">
                  <button
                    disabled={busyId === b.id}
                    onClick={() => handleDecision(b.id, "CONFIRMED")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#2563EB] px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isZh
                      ? "确认档期可接单（通知游客付 30% 定金）"
                      : "Accept Booking (Notify Traveler to Pay 30% Deposit)"}
                  </button>
                  <button
                    disabled={busyId === b.id}
                    onClick={() => handleDecision(b.id, "CANCELLED")}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {isZh ? "档期冲突 · 婉拒" : "Decline Request"}
                  </button>
                </div>
              )}

              {/* Direct On-Platform Order Chat with Traveler */}
              <OrderChatBox
                bookingId={b.id}
                locale={locale}
                initialMessages={b.messages}
                currentRole="HOST"
              />
            </div>
          );
        })
      )}
    </div>
  );
}
