"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ShieldCheck,
  User,
  Users,
  XCircle,
} from "lucide-react";
import {
  CANCEL_REQUEST_LABELS,
  ESCROW_LABELS,
  Locale,
  STATUS_LABELS,
} from "@/lib/i18n";
import { BookingStatusAction } from "@/domain/booking";
import { OrderChatBox, OrderMessage } from "@/components/OrderChatBox";
import {
  formatApiErrorMessage,
  isIdempotentReplayResponse,
  parseApiResponseJson,
  shouldClearIdempotencyKeyOnHttpStatus,
  useOperationIdempotency,
} from "@/lib/idempotency-client";
import {
  isHostPaidActiveForCancelRequest,
  isHostUnpaidBooking,
  UiBannerMessage,
} from "@/lib/booking-ui-helpers";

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
  paidAmountCny: number;
  refundAmountCny: number;
  paidAmountBackfillUncertain: boolean;
  notes: string;
  status: string;
  escrowStatus: string;
  disputeOutcome: string;
  cancelRequestStatus: string;
  cancelRequestReason: string;
  cancelReviewNote: string;
  settledAt: string | null;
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
  const idempotencyStore = useOperationIdempotency();
  const [bookings, setBookings] = useState(initialBookings);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<UiBannerMessage | null>(null);
  const [cancelReqOpenId, setCancelReqOpenId] = useState<string | null>(null);
  const [cancelReqReason, setCancelReqReason] = useState("");

  const executeHostAction = async (
    id: string,
    action: BookingStatusAction,
    extra?: Record<string, unknown>
  ) => {
    setBusyId(id);
    setToast(null);
    const { intentKey, idempotencyKey } = idempotencyStore.getOrCreate(
      id,
      action,
      extra
    );
    try {
      const res = await fetch(`/api/bookings/${id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ action, ...extra }),
      });
      const { okJson, data } = await parseApiResponseJson(res);
      if (shouldClearIdempotencyKeyOnHttpStatus(res.status)) {
        idempotencyStore.clear(intentKey);
      }

      if (res.ok) {
        const bookingPayload = (data.booking ?? {}) as Record<string, unknown>;
        const replayed = isIdempotentReplayResponse(res, data);
        setBookings((prev) =>
          prev.map((b) =>
            b.id === id
              ? {
                  ...b,
                  status: String(bookingPayload.status ?? b.status),
                  escrowStatus: String(
                    bookingPayload.escrowStatus ?? b.escrowStatus
                  ),
                  paidAmountCny:
                    typeof bookingPayload.paidAmountCny === "number"
                      ? bookingPayload.paidAmountCny
                      : b.paidAmountCny,
                  refundAmountCny:
                    typeof bookingPayload.refundAmountCny === "number"
                      ? bookingPayload.refundAmountCny
                      : b.refundAmountCny,
                  disputeOutcome: String(
                    bookingPayload.disputeOutcome ?? b.disputeOutcome
                  ),
                  cancelRequestStatus: String(
                    bookingPayload.cancelRequestStatus ?? b.cancelRequestStatus
                  ),
                  cancelRequestReason: String(
                    bookingPayload.cancelRequestReason ?? b.cancelRequestReason
                  ),
                  cancelReviewNote: String(
                    bookingPayload.cancelReviewNote ?? b.cancelReviewNote
                  ),
                  settledAt:
                    typeof bookingPayload.settledAt === "string"
                      ? bookingPayload.settledAt
                      : bookingPayload.settledAt === null
                      ? null
                      : b.settledAt,
                }
              : b
          )
        );
        setCancelReqOpenId(null);
        setCancelReqReason("");
        const replayTag = replayed
          ? isZh
            ? " [幂等重放 · 未重复执行]"
            : " [Idempotent Replay · Not Executed Twice]"
          : "";
        setToast({
          tone: replayed ? "info" : "success",
          text:
            (action === "HOST_ACCEPT"
              ? isZh
                ? "已确认接单！系统已提示游客下一步确认定金。"
                : "Accepted! Traveler can proceed to the deposit step."
              : action === "HOST_CANCEL_UNPAID"
              ? isZh
                ? "已取消该未收款预约并释放档期。"
                : "Unpaid booking cancelled and slot released."
              : isZh
              ? "已提交取消申请，等待管理员审核并处理全额模拟退款/改派。"
              : "Cancel request submitted for Admin review.") + replayTag,
        });
      } else {
        setToast({
          tone: "error",
          text: formatApiErrorMessage(res.status, data, okJson, isZh),
        });
      }
    } catch {
      setToast({
        tone: "error",
        text: isZh
          ? "网络中断，请重试（系统将自动复用原幂等键）。"
          : "Network error. Please retry (Idempotency-Key preserved).",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-bold ${
            toast.tone === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : toast.tone === "info"
              ? "border-blue-200 bg-blue-50 text-blue-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {toast.tone === "error" ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : toast.tone === "info" ? (
            <ShieldCheck className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          {toast.text}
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
          const cancelReqLabel =
            b.cancelRequestStatus && b.cancelRequestStatus !== "NONE"
              ? CANCEL_REQUEST_LABELS[b.cancelRequestStatus]?.[locale] ||
                b.cancelRequestStatus
              : null;
          const isUnpaid = isHostUnpaidBooking(b);
          const isPaidActive = isHostPaidActiveForCancelRequest(b);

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
                    {cancelReqLabel && (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                        {cancelReqLabel}
                      </span>
                    )}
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
                      ? `定金 ¥${b.depositCny} + 尾款 ¥${b.balanceCny} · 模拟实付 ¥${b.paidAmountCny}`
                      : `Deposit ¥${b.depositCny} + Balance ¥${b.balanceCny} · Simulated Paid ¥${b.paidAmountCny}`}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1 font-bold text-[#2563EB]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {escrow}
                  </div>
                </div>
              </div>

              {b.paidAmountBackfillUncertain && (
                <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                  {isZh
                    ? "该历史订单实付金额尚未完成管理员人工核账，系统已暂缓接单/取消/资金相关操作。"
                    : "Historical paid amount requires Admin reconciliation; booking and funds actions are temporarily blocked."}
                </div>
              )}

              {/* Host Unpaid Controls (Q2-B: Direct cancel ONLY on unpaid bookings) */}
              {isUnpaid && (
                <div className="mt-4 flex flex-wrap gap-2.5 border-t border-[#F1ECE4] pt-4">
                  {b.status === "SUBMITTED" && (
                    <button
                      disabled={busyId === b.id || b.paidAmountBackfillUncertain}
                      onClick={() => executeHostAction(b.id, "HOST_ACCEPT")}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#2563EB] px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isZh
                        ? "确认档期可接单"
                        : "Accept Booking"}
                    </button>
                  )}
                  <button
                    disabled={busyId === b.id || b.paidAmountBackfillUncertain}
                    onClick={() => executeHostAction(b.id, "HOST_CANCEL_UNPAID")}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {isZh ? "取消未收款预约并释放档期" : "Cancel Unpaid Booking"}
                  </button>
                </div>
              )}

              {/* Host Paid Booking Cancel Request (Q2-B: NO direct cancel allowed!) */}
              {isPaidActive && (
                <div className="mt-4 border-t border-[#F1ECE4] pt-4">
                  <button
                    disabled={busyId === b.id || b.paidAmountBackfillUncertain}
                    onClick={() =>
                      setCancelReqOpenId(cancelReqOpenId === b.id ? null : b.id)
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {isZh
                      ? "无法履约？提交已付款订单取消申请（需管理员审批）"
                      : "Unable to Host? Submit Paid Cancel Request (Admin Approval Required)"}
                  </button>

                  {cancelReqOpenId === b.id && (
                    <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                      <p className="text-xs font-bold text-amber-900">
                        {isZh
                          ? "已付款订单向导不得直接取消；提交申请后由管理员核实并处理全额模拟退款及改派："
                          : "Paid bookings cannot be cancelled directly by Hosts. Submit a reason for Admin review and full simulated refund/reassignment:"}
                      </p>
                      <div className="mt-2 flex gap-2">
                        <input
                          type="text"
                          value={cancelReqReason}
                          onChange={(e) => setCancelReqReason(e.target.value)}
                          placeholder={
                            isZh
                              ? "请填写取消原因（必填）..."
                              : "Provide cancellation reason (required)..."
                          }
                          className="flex-1 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs text-[#13224A]"
                        />
                        <button
                          disabled={busyId === b.id || !cancelReqReason.trim()}
                          onClick={() =>
                            executeHostAction(b.id, "HOST_REQUEST_CANCEL", {
                              cancelRequestReason: cancelReqReason.trim(),
                            })
                          }
                          className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                        >
                          {isZh ? "提交申请" : "Submit Request"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {b.cancelRequestStatus !== "NONE" && b.cancelRequestReason && (
                <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                  <strong>
                    {isZh ? "已提交的取消申请原因：" : "Submitted cancel request reason: "}
                  </strong>
                  {b.cancelRequestReason}
                </p>
              )}

              {b.cancelReviewNote && (
                <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-[#4B587C]">
                  <strong>{isZh ? "管理员审核备注：" : "Admin review note: "}</strong>
                  {b.cancelReviewNote}
                </p>
              )}

              {b.refundAmountCny > 0 && (
                <div className="mt-3 rounded-xl border border-purple-200 bg-purple-50 px-3 py-2 text-xs font-bold text-purple-800">
                  {isZh
                    ? `已记录模拟退款 ¥${b.refundAmountCny} CNY（仅服务端模拟台账记录，非现实银行到账）`
                    : `Simulated refund recorded: ¥${b.refundAmountCny} CNY (simulated server ledger record only — not a real bank transfer)`}
                </div>
              )}

              {/* Direct On-Platform Order Chat */}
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
