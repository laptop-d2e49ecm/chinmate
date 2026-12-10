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
import {
  CANCEL_REQUEST_LABELS,
  DISPUTE_OUTCOME_LABELS,
  ESCROW_LABELS,
  Locale,
  STATUS_LABELS,
} from "@/lib/i18n";
import { BookingStatusAction } from "@/domain/booking";
import { useCurrency } from "@/components/CurrencyProvider";
import { OrderChatBox, OrderMessage } from "@/components/OrderChatBox";
import {
  formatApiErrorMessage,
  isIdempotentReplayResponse,
  parseApiResponseJson,
  shouldClearIdempotencyKeyOnHttpStatus,
  useOperationIdempotency,
} from "@/lib/idempotency-client";
import {
  BookingCancelPolicyPreview,
  buildStaleCancelPolicyAfterPayment,
  fetchAuthoritativeBookingById,
  getTravelerCancelButtonState,
  resolveCancelPolicyAfterSimulatedPayment,
  UiBannerMessage,
} from "@/lib/booking-ui-helpers";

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
  paidAmountCny: number;
  paidAmountBackfillUncertain: boolean;
  displayCurrency: string;
  notes: string;
  status: string;
  escrowStatus: string;
  meetingPointEn: string;
  meetingPointZh: string;
  driverNoteZh: string;
  disputeReason: string;
  disputeOutcome: string;
  disputeResolutionNote: string;
  refundAmountCny: number;
  cancelRequestStatus: string;
  cancelRequestReason: string;
  cancelReviewNote: string;
  host: {
    id: string;
    displayName: string;
    avatarUrl: string;
    city: { nameEn: string; nameZh: string };
  };
  cancelPolicy: BookingCancelPolicyPreview;
  messages: OrderMessage[];
}

const SIMULATED_PAYMENT_ACTIONS: ReadonlySet<BookingStatusAction> = new Set([
  "TRAVELER_SIMULATE_DEPOSIT_PAYMENT",
  "TRAVELER_SIMULATE_BALANCE_PAYMENT",
]);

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
  const idempotencyStore = useOperationIdempotency();
  const [bookings, setBookings] = useState(initialBookings);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<UiBannerMessage | null>(null);
  const [disputeOpenId, setDisputeOpenId] = useState<string | null>(null);
  const [disputeText, setDisputeText] = useState("");

  const refreshAuthoritativeBooking = async (bookingId: string) => {
    const authoritative = await fetchAuthoritativeBookingById(bookingId);
    const nextCancelPolicy =
      resolveCancelPolicyAfterSimulatedPayment(authoritative);
    if (!authoritative) {
      // Fail-closed: replace any stale pre-payment cancelPolicy so user cannot cancel on outdated rules
      setBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId ? { ...b, cancelPolicy: nextCancelPolicy } : b
        )
      );
      return false;
    }
    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId
          ? {
              ...b,
              status: String(authoritative.status ?? b.status),
              escrowStatus: String(authoritative.escrowStatus ?? b.escrowStatus),
              paidAmountCny:
                typeof authoritative.paidAmountCny === "number"
                  ? authoritative.paidAmountCny
                  : b.paidAmountCny,
              paidAmountBackfillUncertain:
                typeof authoritative.paidAmountBackfillUncertain === "boolean"
                  ? authoritative.paidAmountBackfillUncertain
                  : b.paidAmountBackfillUncertain,
              refundAmountCny:
                typeof authoritative.refundAmountCny === "number"
                  ? authoritative.refundAmountCny
                  : b.refundAmountCny,
              meetingPointEn: String(
                authoritative.meetingPointEn ?? b.meetingPointEn
              ),
              meetingPointZh: String(
                authoritative.meetingPointZh ?? b.meetingPointZh
              ),
              driverNoteZh: String(
                authoritative.driverNoteZh ?? b.driverNoteZh
              ),
              disputeReason: String(
                authoritative.disputeReason ?? b.disputeReason
              ),
              disputeOutcome: String(
                authoritative.disputeOutcome ?? b.disputeOutcome
              ),
              disputeResolutionNote: String(
                authoritative.disputeResolutionNote ?? b.disputeResolutionNote
              ),
              cancelRequestStatus: String(
                authoritative.cancelRequestStatus ?? b.cancelRequestStatus
              ),
              cancelRequestReason: String(
                authoritative.cancelRequestReason ?? b.cancelRequestReason
              ),
              cancelReviewNote: String(
                authoritative.cancelReviewNote ?? b.cancelReviewNote
              ),
              cancelPolicy: nextCancelPolicy,
            }
          : b
      )
    );
    return true;
  };

  const executeAction = async (
    id: string,
    action: BookingStatusAction,
    extra?: Record<string, unknown>
  ) => {
    setBusyId(id);
    setFeedback(null);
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

      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: formatApiErrorMessage(res.status, data, okJson, isZh),
        });
        return;
      }

      const bookingPayload = (data.booking ?? {}) as Record<string, unknown>;
      const replayed = isIdempotentReplayResponse(res, data);
      const returnedCancelPolicy = data.cancelPolicy as
        | BookingCancelPolicyPreview
        | undefined;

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
                paidAmountBackfillUncertain:
                  typeof bookingPayload.paidAmountBackfillUncertain === "boolean"
                    ? bookingPayload.paidAmountBackfillUncertain
                    : b.paidAmountBackfillUncertain,
                meetingPointEn: String(
                  bookingPayload.meetingPointEn ?? b.meetingPointEn
                ),
                meetingPointZh: String(
                  bookingPayload.meetingPointZh ?? b.meetingPointZh
                ),
                driverNoteZh: String(
                  bookingPayload.driverNoteZh ?? b.driverNoteZh
                ),
                disputeReason: String(
                  bookingPayload.disputeReason ?? b.disputeReason
                ),
                disputeOutcome: String(
                  bookingPayload.disputeOutcome ?? b.disputeOutcome
                ),
                disputeResolutionNote: String(
                  bookingPayload.disputeResolutionNote ??
                    b.disputeResolutionNote
                ),
                refundAmountCny:
                  typeof bookingPayload.refundAmountCny === "number"
                    ? bookingPayload.refundAmountCny
                    : b.refundAmountCny,
                cancelRequestStatus: String(
                  bookingPayload.cancelRequestStatus ?? b.cancelRequestStatus
                ),
                cancelRequestReason: String(
                  bookingPayload.cancelRequestReason ?? b.cancelRequestReason
                ),
                cancelReviewNote: String(
                  bookingPayload.cancelReviewNote ?? b.cancelReviewNote
                ),
                // Immediately invalidate pre-payment cancelPolicy on simulated payments
                // so stale BR-05-FREE / pre-payment previews are never rendered during or after refresh failure
                cancelPolicy: SIMULATED_PAYMENT_ACTIONS.has(action)
                  ? buildStaleCancelPolicyAfterPayment()
                  : returnedCancelPolicy ?? b.cancelPolicy,
              }
            : b
        )
      );

      let refreshWarning = "";
      if (SIMULATED_PAYMENT_ACTIONS.has(action)) {
        const refreshed = await refreshAuthoritativeBooking(id);
        if (!refreshed) {
          refreshWarning = isZh
            ? "（提示：最新退改预览同步失败，请刷新页面查看权威取消规则）"
            : " (Note: could not refresh latest cancellation preview; please reload page)";
        }
      }

      setDisputeOpenId(null);
      setDisputeText("");

      const statusKey = String(bookingPayload.status ?? "");
      const escrowKey = String(bookingPayload.escrowStatus ?? "");
      const replayTag = replayed
        ? isZh
          ? " [幂等重放 · 未重复执行]"
          : " [Idempotent Replay · Not Executed Twice]"
        : "";
      setFeedback({
        tone: replayed ? "info" : "success",
        text: isZh
          ? `操作成功${replayTag}！履约状态：${STATUS_LABELS[statusKey]?.["zh-CN"] || statusKey} · 资金状态（模拟）：${ESCROW_LABELS[escrowKey]?.["zh-CN"] || escrowKey}${refreshWarning}`
          : `Updated${replayTag}! Fulfillment: ${STATUS_LABELS[statusKey]?.en || statusKey} · Simulated Funds: ${ESCROW_LABELS[escrowKey]?.en || escrowKey}${refreshWarning}`,
      });
    } catch {
      // Keep pending Idempotency-Key intact on network errors so user retry reuses the same key
      setFeedback({
        tone: "error",
        text: isZh
          ? "网络请求中断，请重试（系统将自动复用原幂等键防止重复执行）。"
          : "Network error. Please retry (your Idempotency-Key is preserved to prevent duplicates).",
      });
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
        <div
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-bold ${
            feedback.tone === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : feedback.tone === "info"
              ? "border-blue-200 bg-blue-50 text-blue-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.tone === "error" ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : feedback.tone === "info" ? (
            <ShieldCheck className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          {feedback.text}
        </div>
      )}

      {bookings.map((b) => {
        const meta = STATUS_LABELS[b.status] || {
          en: b.status,
          "zh-CN": b.status,
          tone: "bg-slate-100 text-slate-700 border-slate-200",
        };
        const escrowLabel =
          ESCROW_LABELS[b.escrowStatus]?.[locale] || b.escrowStatus;
        const disputeOutcomeLabel =
          b.disputeOutcome && b.disputeOutcome !== "NONE"
            ? DISPUTE_OUTCOME_LABELS[b.disputeOutcome]?.[locale] ||
              b.disputeOutcome
            : null;
        const cancelReqLabel =
          b.cancelRequestStatus && b.cancelRequestStatus !== "NONE"
            ? CANCEL_REQUEST_LABELS[b.cancelRequestStatus]?.[locale] ||
              b.cancelRequestStatus
            : null;
        const hasTaxiCard = Boolean(b.driverNoteZh);
        const needsReconciliation =
          b.paidAmountBackfillUncertain ||
          Boolean(b.cancelPolicy.reconciliationRequired);
        const cancelBtn = getTravelerCancelButtonState(b, isZh);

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
                    {disputeOutcomeLabel && (
                      <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                        {disputeOutcomeLabel}
                      </span>
                    )}
                    {cancelReqLabel && (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                        {cancelReqLabel}
                      </span>
                    )}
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

              {/* Price & Simulated Funds Box */}
              <div className="rounded-2xl border border-[#F1ECE4] bg-[#FAF7F2] px-4 py-3 text-xs sm:text-right">
                <div className="text-base font-extrabold text-[#13224A]">
                  {formatPrice(b.totalCny)}{" "}
                  <span className="text-[11px] font-normal text-[#4B587C]">
                    (¥{b.totalCny})
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-[#4B587C]">
                  {isZh
                    ? `30% 定金 ${formatPrice(b.depositCny)} · 70% 尾款 ${formatPrice(b.balanceCny)} · 模拟实付 ¥${b.paidAmountCny}`
                    : `30% Deposit ${formatPrice(b.depositCny)} · 70% Balance ${formatPrice(b.balanceCny)} · Simulated Paid ¥${b.paidAmountCny}`}
                </div>
                <div className="mt-1.5 inline-flex items-center gap-1 font-bold text-[#2563EB]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {escrowLabel}
                </div>
              </div>
            </div>

            {needsReconciliation && (
              <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                {isZh
                  ? "该历史订单实付金额尚未完成管理员人工核账，系统已暂缓退款计算、取消与资金状态操作。"
                  : "Historical paid amount requires Admin reconciliation; refund preview, cancellation, and funds actions are temporarily blocked."}
              </div>
            )}

            {/* Stage Action Buttons */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-[#F1ECE4] pt-4">
              {b.status === "CONFIRMED" &&
                (demoPaymentsEnabled ? (
                  <button
                    disabled={busyId === b.id || b.paidAmountBackfillUncertain}
                    onClick={() =>
                      executeAction(b.id, "TRAVELER_SIMULATE_DEPOSIT_PAYMENT")
                    }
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
                    disabled={busyId === b.id || b.paidAmountBackfillUncertain}
                    onClick={() =>
                      executeAction(b.id, "TRAVELER_SIMULATE_BALANCE_PAYMENT")
                    }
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
                    disabled={busyId === b.id || b.paidAmountBackfillUncertain}
                    onClick={() =>
                      executeAction(b.id, "TRAVELER_CONFIRM_COMPLETION")
                    }
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isZh
                      ? "确认体验完成 · 记录模拟结算释放"
                      : "Confirm Outing Completed · Record Simulated Release"}
                  </button>
                  <button
                    disabled={busyId === b.id || b.paidAmountBackfillUncertain}
                    onClick={() =>
                      setDisputeOpenId(disputeOpenId === b.id ? null : b.id)
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {isZh
                      ? "体验严重不符？发起争议冻结模拟托管款"
                      : "Issue with Outing? Freeze Simulated Escrow & Dispute"}
                  </button>
                </>
              )}

              {cancelBtn.visible && (
                <button
                  disabled={busyId === b.id || cancelBtn.disabled}
                  onClick={() => executeAction(b.id, "TRAVELER_CANCEL")}
                  className="rounded-full border border-[#E8E2D9] px-4 py-2 text-xs font-bold text-[#4B587C] hover:border-rose-300 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {cancelBtn.label}
                </button>
              )}
            </div>

            {/* Dispute Reason Input Drawer */}
            {disputeOpenId === b.id && (
              <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
                <p className="text-xs font-bold text-rose-800">
                  {isZh
                    ? "发起争议后，平台将立即冻结模拟托管款，由管理员按 0% / 1%–99% / 100% 独立裁决（非真实银行到账）："
                    : "Filing a dispute freezes simulated escrow until Admin arbitrates (0% / 1–99% / 100%; simulated ledger only):"}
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
                      executeAction(b.id, "TRAVELER_OPEN_DISPUTE", {
                        disputeReason:
                          disputeText.trim() ||
                          "Traveler reported service mismatch within 24h.",
                      })
                    }
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    {isZh ? "确认冻结并申诉" : "Freeze & Submit"}
                  </button>
                </div>
              </div>
            )}

            {/* Host Cancel Request / Admin Review Notice */}
            {b.cancelRequestStatus !== "NONE" &&
              (b.cancelRequestReason || b.cancelReviewNote) && (
                <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
                  {b.cancelRequestReason && (
                    <p>
                      <strong>
                        {isZh ? "向导取消申请说明：" : "Host cancel request reason: "}
                      </strong>
                      {b.cancelRequestReason}
                    </p>
                  )}
                  {b.cancelReviewNote && (
                    <p className={b.cancelRequestReason ? "mt-1" : ""}>
                      <strong>
                        {isZh ? "管理员取消审批说明：" : "Admin cancel review note: "}
                      </strong>
                      {b.cancelReviewNote}
                    </p>
                  )}
                </div>
              )}

            {/* Dispute / Simulated Refund Notice */}
            {(b.status === "DISPUTED" || b.status === "DISPUTE_RESOLVED") && (
              <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
                <strong>{isZh ? "争议原因：" : "Dispute reason: "}</strong>
                {b.disputeReason}
                {b.disputeResolutionNote && (
                  <p className="mt-1">
                    <strong>{isZh ? "裁决说明：" : "Resolution note: "}</strong>
                    {b.disputeResolutionNote}
                  </p>
                )}
              </div>
            )}

            {b.refundAmountCny > 0 && (
              <div className="mt-3 rounded-2xl border border-purple-200 bg-purple-50 p-3.5 text-xs font-bold text-purple-800">
                {isZh
                  ? `已记录模拟退款 ${formatPrice(b.refundAmountCny)}（¥${b.refundAmountCny} CNY · 仅服务端模拟台账，尚未接入真实支付渠道，非现实银行到账）`
                  : `Simulated refund recorded: ${formatPrice(b.refundAmountCny)} (¥${b.refundAmountCny} CNY · simulated ledger record only, not a real bank transfer)`}
              </div>
            )}

            {/* Bilingual Taxi Card */}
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
                  <div className="mt-2 rounded-xl border border-amber-200 bg-white p-3 text-sm font-black tracking-wide text-[#13224A]">
                    {b.driverNoteZh}
                  </div>
                </div>
              )}

            {/* 72h Policy Tip */}
            {(b.status === "SUBMITTED" ||
              b.status === "CONFIRMED" ||
              b.status === "DEPOSIT_PAID" ||
              b.status === "BALANCE_PAID") && (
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
