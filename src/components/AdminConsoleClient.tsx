"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Mail,
  ShieldCheck,
  Users,
} from "lucide-react";
import { ESCROW_LABELS, HOST_TIER_LABELS, Locale, STATUS_LABELS } from "@/lib/i18n";
import { BookingStatus, getAllowedNextStatuses } from "@/domain/booking";

interface AdminBooking {
  id: string;
  bookingCode: string;
  date: string;
  startTime: string;
  durationHours: number;
  guests: number;
  totalCny: number;
  depositCny: number;
  balanceCny: number;
  status: string;
  escrowStatus: string;
  disputeReason: string;
  refundAmountCny: number;
  traveler: { preferredName: string; email: string };
  host: { displayName: string; city: { nameEn: string; nameZh: string } };
}

interface AdminHost {
  id: string;
  displayName: string;
  hostTier: string;
  hourlyRateCny: number;
  status: string;
  city: { nameEn: string; nameZh: string };
}

interface AdminInquiry {
  id: string;
  email: string;
  topic: string;
  message: string;
  status: string;
  createdAt: string;
}

export function AdminConsoleClient({
  locale,
  initialBookings,
  initialHosts,
  initialInquiries,
}: {
  locale: Locale;
  initialBookings: AdminBooking[];
  initialHosts: AdminHost[];
  initialInquiries: AdminInquiry[];
}) {
  const isZh = locale === "zh-CN";
  const [tab, setTab] = useState<"bookings" | "hosts" | "inquiries">("bookings");
  const [bookings, setBookings] = useState(initialBookings);
  const [hosts, setHosts] = useState(initialHosts);
  const [toast, setToast] = useState("");

  const advanceBooking = async (
    id: string,
    nextStatus: BookingStatus,
    refundPercent?: number
  ) => {
    setToast("");
    const res = await fetch(`/api/bookings/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nextStatus, refundPercent }),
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
                refundAmountCny: data.booking.refundAmountCny,
              }
            : b
        )
      );
      setToast(
        isZh
          ? `操作成功！订单已更新至 ${nextStatus}${
              data.booking.refundAmountCny
                ? `（退款 ¥${data.booking.refundAmountCny} CNY）`
                : ""
            }`
          : `Transitioned to ${nextStatus}`
      );
    } else {
      setToast(data.error || "Transition failed");
    }
  };

  const toggleHostStatus = async (id: string, next: "APPROVED" | "SUSPENDED") => {
    setToast("");
    const res = await fetch(`/api/admin/hosts/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (res.ok) {
      setHosts((prev) =>
        prev.map((h) => (h.id === id ? { ...h, status: next } : h))
      );
      setToast(
        isZh ? `向导状态已更新为 ${next}` : `Host status updated to ${next}`
      );
    }
  };

  const disputedCount = bookings.filter((b) => b.status === "DISPUTED").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setTab("bookings")}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold ${
            tab === "bookings"
              ? "bg-[#13224A] text-white"
              : "border border-[#E8E2D9] bg-white text-[#4B587C]"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {isZh
            ? `预约担保与争议裁决 (${bookings.length}${disputedCount ? ` · ${disputedCount} 争议` : ""})`
            : `Escrow & Disputes (${bookings.length})`}
        </button>

        <button
          onClick={() => setTab("hosts")}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold ${
            tab === "hosts"
              ? "bg-[#13224A] text-white"
              : "border border-[#E8E2D9] bg-white text-[#4B587C]"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          {isZh ? `向导分层审核 (${hosts.length})` : `Host Vetting (${hosts.length})`}
        </button>

        <button
          onClick={() => setTab("inquiries")}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold ${
            tab === "inquiries"
              ? "bg-[#13224A] text-white"
              : "border border-[#E8E2D9] bg-white text-[#4B587C]"
          }`}
        >
          <Mail className="h-3.5 w-3.5" />
          {isZh
            ? `顾问咨询收件箱 (${initialInquiries.length})`
            : `Concierge Inbox (${initialInquiries.length})`}
        </button>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          {toast}
        </div>
      )}

      {tab === "bookings" && (
        <div className="space-y-3">
          {bookings.map((b) => {
            const nextList = getAllowedNextStatuses(b.status as BookingStatus);
            const meta = STATUS_LABELS[b.status];
            const escrow = ESCROW_LABELS[b.escrowStatus]?.[locale] || b.escrowStatus;

            return (
              <div
                key={b.id}
                className={`rounded-2xl border p-4 ${
                  b.status === "DISPUTED"
                    ? "border-rose-300 bg-rose-50/40"
                    : "border-[#E8E2D9] bg-white"
                }`}
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#13224A]">
                        {b.bookingCode}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          meta?.tone || ""
                        }`}
                      >
                        {meta ? meta[locale] : b.status}
                      </span>
                      <span className="text-[11px] font-bold text-[#2563EB]">
                        · {escrow}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-[#13224A]">
                      {b.traveler.preferredName} → {b.host.displayName} (
                      {isZh ? b.host.city.nameZh : b.host.city.nameEn})
                    </p>
                    <p className="text-xs text-[#4B587C]">
                      {b.date} {b.startTime} · {b.durationHours}h · ¥{b.totalCny} (30% ¥
                      {b.depositCny} + 70% ¥{b.balanceCny})
                    </p>
                    {b.status === "DISPUTED" && (
                      <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-rose-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {isZh ? "争议诉求：" : "Dispute: "}
                        {b.disputeReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {b.status === "DISPUTED" ? (
                      <>
                        <button
                          onClick={() => advanceBooking(b.id, "REFUNDED", 50)}
                          className="rounded-full bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
                        >
                          {isZh ? "裁决：退 50% 部分款" : "Award 50% Refund"}
                        </button>
                        <button
                          onClick={() => advanceBooking(b.id, "REFUNDED", 100)}
                          className="rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                        >
                          {isZh ? "裁决：100% 全额退款" : "Award 100% Refund"}
                        </button>
                        <button
                          onClick={() => advanceBooking(b.id, "COMPLETED")}
                          className="rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          {isZh ? "驳回争议 · 放款给向导" : "Release to Host"}
                        </button>
                      </>
                    ) : nextList.length === 0 ? (
                      <span className="text-xs font-medium text-[#4B587C]">
                        {isZh ? "终态" : "Terminal"}
                      </span>
                    ) : (
                      nextList.map((ns) => (
                        <button
                          key={ns}
                          onClick={() => advanceBooking(b.id, ns)}
                          className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold ${
                            ns === "CANCELLED" || ns === "REFUNDED" || ns === "DISPUTED"
                              ? "border border-rose-200 bg-rose-50 text-rose-700"
                              : "bg-[#2563EB] text-white"
                          }`}
                        >
                          <ArrowRight className="h-3 w-3" />
                          {ns}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === "hosts" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {hosts.map((h) => (
            <div
              key={h.id}
              className="flex items-center justify-between rounded-2xl border border-[#E8E2D9] bg-white p-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[#13224A]">
                    {h.displayName}
                  </span>
                  <span className="rounded-full bg-[#EEF4FF] px-2 py-0.5 text-[10px] font-bold text-[#2563EB]">
                    {HOST_TIER_LABELS[h.hostTier]?.[locale] ?? h.hostTier}
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-[#4B587C]">
                  {isZh ? h.city.nameZh : h.city.nameEn} · ¥{h.hourlyRateCny}/hr ·{" "}
                  <strong>{h.status}</strong>
                </div>
              </div>
              {h.status === "APPROVED" ? (
                <button
                  onClick={() => toggleHostStatus(h.id, "SUSPENDED")}
                  className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800"
                >
                  {isZh ? "暂停上架" : "Suspend"}
                </button>
              ) : (
                <button
                  onClick={() => toggleHostStatus(h.id, "APPROVED")}
                  className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white"
                >
                  {isZh ? "恢复上架" : "Approve"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "inquiries" && (
        <div className="space-y-3">
          {initialInquiries.map((inq) => (
            <div
              key={inq.id}
              className="rounded-2xl border border-[#E8E2D9] bg-white p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#13224A]">{inq.topic}</span>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                  {inq.status}
                </span>
              </div>
              <p className="mt-1 text-xs font-medium text-[#2563EB]">{inq.email}</p>
              <p className="mt-2 text-xs leading-relaxed text-[#4B587C]">
                {inq.message}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
