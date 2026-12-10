"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Mail,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  CANCEL_REQUEST_LABELS,
  DISPUTE_OUTCOME_LABELS,
  ESCROW_LABELS,
  HOST_TIER_LABELS,
  Locale,
  STATUS_LABELS,
} from "@/lib/i18n";
import { BookingStatusAction } from "@/domain/booking";
import {
  formatApiErrorMessage,
  isIdempotentReplayResponse,
  parseApiResponseJson,
  shouldClearIdempotencyKeyOnHttpStatus,
  useOperationIdempotency,
} from "@/lib/idempotency-client";
import {
  canAdminConfirmIndependentSettlement,
  parseCustomDisputeRefundPercent,
  parseReconcileAmountInput,
  UiBannerMessage,
} from "@/lib/booking-ui-helpers";

export interface AdminBooking {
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
  status: string;
  escrowStatus: string;
  disputeReason: string;
  disputeOutcome: string;
  disputeResolutionNote: string;
  disputeResolvedBy: string | null;
  disputeResolvedAt: string | null;
  refundAmountCny: number;
  cancelRequestStatus: string;
  cancelRequestReason: string;
  cancelReviewedBy: string | null;
  cancelReviewedAt: string | null;
  cancelReviewNote: string;
  reassignmentRequired: boolean;
  settledBy: string | null;
  settledAt: string | null;
  settlementNote: string;
  reconciledBy: string | null;
  reconciledAt: string | null;
  reconciliationNote: string;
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

type AdminNotePanel = "reconcile" | "cancel" | "dispute" | "settle";

function toIsoStringOrNull(val: unknown, fallback: string | null): string | null {
  if (val === null) return null;
  if (typeof val === "string") return val;
  return fallback;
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
  const idempotencyStore = useOperationIdempotency();
  const [tab, setTab] = useState<"bookings" | "hosts" | "inquiries">("bookings");
  const [bookings, setBookings] = useState(initialBookings);
  const [hosts, setHosts] = useState(initialHosts);
  const [toast, setToast] = useState<UiBannerMessage | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Strictly isolated per-panel notes keyed by `${bookingId}:${panel}` so notes never bleed across actions
  const [panelNotes, setPanelNotes] = useState<Record<string, string>>({});
  const [reconcilePaidById, setReconcilePaidById] = useState<
    Record<string, string>
  >({});
  const [customDisputePctById, setCustomDisputePctById] = useState<
    Record<string, string>
  >({});
  const [reassignmentById, setReassignmentById] = useState<
    Record<string, boolean>
  >({});

  const getPanelNote = (id: string, panel: AdminNotePanel) =>
    panelNotes[`${id}:${panel}`] ?? "";

  const setPanelNote = (id: string, panel: AdminNotePanel, val: string) =>
    setPanelNotes((prev) => ({ ...prev, [`${id}:${panel}`]: val }));

  const clearPanelNote = (id: string, panel: AdminNotePanel) =>
    setPanelNotes((prev) => {
      const next = { ...prev };
      delete next[`${id}:${panel}`];
      return next;
    });

  const executeAdminAction = async (
    id: string,
    action: BookingStatusAction,
    panel: AdminNotePanel,
    payload: Record<string, unknown>
  ) => {
    setBusyId(id);
    setToast(null);
    const { intentKey, idempotencyKey } = idempotencyStore.getOrCreate(
      id,
      action,
      payload
    );
    try {
      const res = await fetch(`/api/bookings/${id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ action, ...payload }),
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
                  paidAmountBackfillUncertain:
                    typeof bookingPayload.paidAmountBackfillUncertain ===
                    "boolean"
                      ? bookingPayload.paidAmountBackfillUncertain
                      : b.paidAmountBackfillUncertain,
                  disputeOutcome: String(
                    bookingPayload.disputeOutcome ?? b.disputeOutcome
                  ),
                  disputeResolutionNote: String(
                    bookingPayload.disputeResolutionNote ??
                      b.disputeResolutionNote
                  ),
                  disputeResolvedBy: toIsoStringOrNull(
                    bookingPayload.disputeResolvedBy,
                    b.disputeResolvedBy
                  ),
                  disputeResolvedAt: toIsoStringOrNull(
                    bookingPayload.disputeResolvedAt,
                    b.disputeResolvedAt
                  ),
                  refundAmountCny:
                    typeof bookingPayload.refundAmountCny === "number"
                      ? bookingPayload.refundAmountCny
                      : b.refundAmountCny,
                  cancelRequestStatus: String(
                    bookingPayload.cancelRequestStatus ?? b.cancelRequestStatus
                  ),
                  cancelReviewedBy: toIsoStringOrNull(
                    bookingPayload.cancelReviewedBy,
                    b.cancelReviewedBy
                  ),
                  cancelReviewedAt: toIsoStringOrNull(
                    bookingPayload.cancelReviewedAt,
                    b.cancelReviewedAt
                  ),
                  cancelReviewNote: String(
                    bookingPayload.cancelReviewNote ?? b.cancelReviewNote
                  ),
                  reassignmentRequired:
                    typeof bookingPayload.reassignmentRequired === "boolean"
                      ? bookingPayload.reassignmentRequired
                      : b.reassignmentRequired,
                  settledBy: toIsoStringOrNull(
                    bookingPayload.settledBy,
                    b.settledBy
                  ),
                  settledAt: toIsoStringOrNull(
                    bookingPayload.settledAt,
                    b.settledAt
                  ),
                  settlementNote: String(
                    bookingPayload.settlementNote ?? b.settlementNote
                  ),
                  reconciledBy: toIsoStringOrNull(
                    bookingPayload.reconciledBy,
                    b.reconciledBy
                  ),
                  reconciledAt: toIsoStringOrNull(
                    bookingPayload.reconciledAt,
                    b.reconciledAt
                  ),
                  reconciliationNote: String(
                    bookingPayload.reconciliationNote ?? b.reconciliationNote
                  ),
                }
              : b
          )
        );
        clearPanelNote(id, panel);
        if (panel === "reconcile") {
          setReconcilePaidById((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
        }
        if (panel === "dispute") {
          setCustomDisputePctById((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
        }
        const replayTag = replayed
          ? isZh
            ? " [幂等重放 · 未重复执行]"
            : " [Idempotent Replay · Not Executed Twice]"
          : "";
        setToast({
          tone: replayed ? "info" : "success",
          text: isZh
            ? `操作成功${replayTag} (${action}) · 履约=${String(bookingPayload.status ?? "")} · 资金(模拟)=${String(bookingPayload.escrowStatus ?? "")}${
                typeof bookingPayload.refundAmountCny === "number" &&
                bookingPayload.refundAmountCny > 0
                  ? ` · 模拟退款 ¥${bookingPayload.refundAmountCny}`
                  : ""
              }`
            : `Action ${action} succeeded${replayTag} · status=${String(bookingPayload.status ?? "")} · simulated funds=${String(bookingPayload.escrowStatus ?? "")}`,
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

  const toggleHostStatus = async (id: string, next: "APPROVED" | "SUSPENDED") => {
    setToast(null);
    try {
      const res = await fetch(`/api/admin/hosts/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const { okJson, data } = await parseApiResponseJson(res);
      if (res.ok) {
        setHosts((prev) =>
          prev.map((h) => (h.id === id ? { ...h, status: next } : h))
        );
        setToast({
          tone: "success",
          text: isZh
            ? `向导状态已更新为 ${next}`
            : `Host status updated to ${next}`,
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
        text: isZh ? "网络中断，无法更新向导状态。" : "Network error while updating Host status.",
      });
    }
  };

  const disputedCount = bookings.filter((b) => b.status === "DISPUTED").length;
  const cancelReqCount = bookings.filter(
    (b) => b.cancelRequestStatus === "PENDING"
  ).length;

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
            ? `担保裁决与取消审批 (${bookings.length}${disputedCount ? ` · ${disputedCount} 争议` : ""}${cancelReqCount ? ` · ${cancelReqCount} 取消申请` : ""})`
            : `Arbitration & Reviews (${bookings.length})`}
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
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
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

      {tab === "bookings" && (
        <div className="space-y-4">
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
            {isZh
              ? "提示：当前所有支付、退款与结算均为服务端模拟台账记录（未接入真实支付渠道，非现实银行到账）；履约状态、争议结果与资金状态三维度严格独立，结算释放绝不等同于完成履约。"
              : "Note: All payments, refunds, and settlements are simulated server ledger records (no real gateway transfer). Fulfillment status, dispute outcome, and funds state are strictly independent — settling funds never marks fulfillment completed."}
          </p>

          {bookings.map((b) => {
            const meta = STATUS_LABELS[b.status];
            const escrow = ESCROW_LABELS[b.escrowStatus]?.[locale] || b.escrowStatus;
            const disputeLabel =
              b.disputeOutcome && b.disputeOutcome !== "NONE"
                ? DISPUTE_OUTCOME_LABELS[b.disputeOutcome]?.[locale] ||
                  b.disputeOutcome
                : null;
            const cancelReqLabel =
              b.cancelRequestStatus && b.cancelRequestStatus !== "NONE"
                ? CANCEL_REQUEST_LABELS[b.cancelRequestStatus]?.[locale] ||
                  b.cancelRequestStatus
                : null;
            const remainingCny = Math.max(
              0,
              b.paidAmountCny - b.refundAmountCny
            );
            const reconcileNoteVal = getPanelNote(b.id, "reconcile");
            const cancelNoteVal = getPanelNote(b.id, "cancel");
            const disputeNoteVal = getPanelNote(b.id, "dispute");
            const settleNoteVal = getPanelNote(b.id, "settle");

            const reconcileRaw =
              reconcilePaidById[b.id] ?? String(b.paidAmountCny);
            const reconcileAmountCheck = parseReconcileAmountInput(
              reconcileRaw,
              b.totalCny
            );

            const customPctRaw = customDisputePctById[b.id] ?? "";
            const customPctCheck = parseCustomDisputeRefundPercent(customPctRaw);

            const canIndependentSettle = canAdminConfirmIndependentSettlement(b);

            return (
              <div
                key={b.id}
                className={`rounded-2xl border p-4 ${
                  b.status === "DISPUTED" || b.cancelRequestStatus === "PENDING"
                    ? "border-rose-300 bg-rose-50/30"
                    : "border-[#E8E2D9] bg-white"
                }`}
              >
                <div className="flex flex-col justify-between gap-4">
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
                        {isZh ? "履约：" : "Fulfillment: "}
                        {meta ? meta[locale] : b.status}
                      </span>
                      {disputeLabel && (
                        <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                          {isZh ? "争议：" : "Dispute: "}
                          {disputeLabel}
                        </span>
                      )}
                      {cancelReqLabel && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          {cancelReqLabel}
                        </span>
                      )}
                      {b.reassignmentRequired && (
                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                          {isZh ? "需改派向导" : "Reassignment Needed"}
                        </span>
                      )}
                      <span className="text-[11px] font-bold text-[#2563EB]">
                        · {isZh ? "资金(模拟)：" : "Funds (Simulated): "}
                        {escrow}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-[#13224A]">
                      {b.traveler.preferredName} → {b.host.displayName} (
                      {isZh ? b.host.city.nameZh : b.host.city.nameEn})
                    </p>
                    <p className="text-xs text-[#4B587C]">
                      {b.date} {b.startTime} · {b.durationHours}h · 总价 ¥
                      {b.totalCny}（定金 ¥{b.depositCny} + 尾款 ¥{b.balanceCny}）·
                      模拟实付 ¥{b.paidAmountCny} · 模拟已退 ¥{b.refundAmountCny} ·
                      余款 ¥{remainingCny}
                    </p>
                    {b.status === "DISPUTED" && (
                      <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-rose-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {isZh ? "争议诉求：" : "Dispute: "}
                        {b.disputeReason}
                      </p>
                    )}
                    {b.cancelRequestStatus === "PENDING" && (
                      <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-amber-800">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {isZh ? "向导取消原因：" : "Host cancel reason: "}
                        {b.cancelRequestReason}
                      </p>
                    )}

                    {/* Admin Audit / Management Metadata Summary */}
                    {(b.reconciledBy ||
                      b.disputeResolvedBy ||
                      b.cancelReviewedBy ||
                      b.settledBy ||
                      b.reconciliationNote ||
                      b.disputeResolutionNote ||
                      b.cancelReviewNote ||
                      b.settlementNote) && (
                      <div className="mt-2 space-y-1 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] text-[#4B587C]">
                        {(b.reconciledBy || b.reconciliationNote) && (
                          <p>
                            <strong>{isZh ? "核账记录：" : "Reconciliation: "}</strong>
                            {b.reconciledBy ? `by ${b.reconciledBy}` : ""}
                            {b.reconciledAt ? ` @ ${b.reconciledAt}` : ""}
                            {b.reconciliationNote ? ` · ${b.reconciliationNote}` : ""}
                          </p>
                        )}
                        {(b.cancelReviewedBy || b.cancelReviewNote) && (
                          <p>
                            <strong>{isZh ? "取消审批：" : "Cancel review: "}</strong>
                            {b.cancelReviewedBy ? `by ${b.cancelReviewedBy}` : ""}
                            {b.cancelReviewedAt ? ` @ ${b.cancelReviewedAt}` : ""}
                            {b.cancelReviewNote ? ` · ${b.cancelReviewNote}` : ""}
                          </p>
                        )}
                        {(b.disputeResolvedBy || b.disputeResolutionNote) && (
                          <p>
                            <strong>{isZh ? "争议裁决：" : "Arbitration: "}</strong>
                            {b.disputeResolvedBy ? `by ${b.disputeResolvedBy}` : ""}
                            {b.disputeResolvedAt ? ` @ ${b.disputeResolvedAt}` : ""}
                            {b.disputeResolutionNote
                              ? ` · ${b.disputeResolutionNote}`
                              : ""}
                          </p>
                        )}
                        {(b.settledBy || b.settlementNote) && (
                          <p>
                            <strong>{isZh ? "模拟结算确认：" : "Simulated settlement: "}</strong>
                            {b.settledBy ? `by ${b.settledBy}` : ""}
                            {b.settledAt ? ` @ ${b.settledAt}` : ""}
                            {b.settlementNote ? ` · ${b.settlementNote}` : ""}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Panel 1: Historical Reconciliation (when paidAmountBackfillUncertain=true) */}
                  {b.paidAmountBackfillUncertain && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
                      <p className="text-xs font-bold text-amber-950">
                        {isZh
                          ? `历史实付金额未核实（所有常规操作已阻断）— 请凭可信历史证据人工核账（必须为 0–${b.totalCny} 的整数）：`
                          : `Historical paid amount unverified — reconcile with verifiable evidence (integer 0–${b.totalCny} required):`}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={reconcileRaw}
                          onChange={(e) =>
                            setReconcilePaidById((prev) => ({
                              ...prev,
                              [b.id]: e.target.value,
                            }))
                          }
                          placeholder={`0 - ${b.totalCny}`}
                          className="w-36 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          value={reconcileNoteVal}
                          onChange={(e) =>
                            setPanelNote(b.id, "reconcile", e.target.value)
                          }
                          placeholder={
                            isZh
                              ? "填写历史核实证据来源（必填）..."
                              : "Verifiable historical evidence note (required)..."
                          }
                          className="flex-1 min-w-[200px] rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          disabled={
                            busyId === b.id ||
                            !reconcileNoteVal.trim() ||
                            !reconcileAmountCheck.valid
                          }
                          onClick={() => {
                            if (!reconcileAmountCheck.valid) return;
                            executeAdminAction(
                              b.id,
                              "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
                              "reconcile",
                              {
                                verifiedPaidAmountCny:
                                  reconcileAmountCheck.amount,
                                reconciliationNote: reconcileNoteVal.trim(),
                              }
                            );
                          }}
                          className="rounded-full bg-amber-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-60"
                        >
                          {isZh ? "确认核账" : "Reconcile"}
                        </button>
                      </div>
                      {!reconcileAmountCheck.valid && (
                        <p className="text-[11px] font-semibold text-rose-700">
                          {isZh
                            ? `请输入 0 至 ${b.totalCny} 之间的非空整数金额。`
                            : `Enter a required integer amount between 0 and ${b.totalCny}.`}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Panel 2: Host Cancel Request Review (NO custom refund amount input) */}
                  {!b.paidAmountBackfillUncertain &&
                    b.cancelRequestStatus === "PENDING" && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2">
                        <p className="text-xs font-bold text-amber-900">
                          {isZh
                            ? `审批向导取消申请（批准后履约置为 CANCELLED，默认全额模拟退还 ¥${b.paidAmountCny}，不支持自定义退款额）：`
                            : `Review Host Cancel Request (approving sets CANCELLED and records full simulated refund ¥${b.paidAmountCny}; no custom refund amount allowed):`}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={cancelNoteVal}
                            onChange={(e) =>
                              setPanelNote(b.id, "cancel", e.target.value)
                            }
                            placeholder={
                              isZh
                                ? "填写审核备注（必填）..."
                                : "Admin review note (required)..."
                            }
                            className="flex-1 min-w-[200px] rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <label className="inline-flex items-center gap-1.5 text-xs text-amber-900">
                            <input
                              type="checkbox"
                              checked={Boolean(reassignmentById[b.id])}
                              onChange={(e) =>
                                setReassignmentById((prev) => ({
                                  ...prev,
                                  [b.id]: e.target.checked,
                                }))
                              }
                            />
                            {isZh ? "需要改派向导" : "Reassignment needed"}
                          </label>
                          <button
                            disabled={busyId === b.id || !cancelNoteVal.trim()}
                            onClick={() =>
                              executeAdminAction(
                                b.id,
                                "ADMIN_APPROVE_HOST_CANCEL",
                                "cancel",
                                {
                                  reviewNote: cancelNoteVal.trim(),
                                  reassignmentRequired: Boolean(
                                    reassignmentById[b.id]
                                  ),
                                }
                              )
                            }
                            className="rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                          >
                            {isZh
                              ? `批准取消并全额模拟退 ¥${b.paidAmountCny}`
                              : `Approve & Full Simulated Refund ¥${b.paidAmountCny}`}
                          </button>
                          <button
                            disabled={busyId === b.id || !cancelNoteVal.trim()}
                            onClick={() =>
                              executeAdminAction(
                                b.id,
                                "ADMIN_REJECT_HOST_CANCEL",
                                "cancel",
                                {
                                  reviewNote: cancelNoteVal.trim(),
                                }
                              )
                            }
                            className="rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            {isZh ? "驳回取消申请" : "Reject Request"}
                          </button>
                        </div>
                      </div>
                    )}

                  {/* Panel 3: 3-Dimensional Dispute Arbitration (0% / 50% / 100% + custom 1–99% integer) */}
                  {!b.paidAmountBackfillUncertain && b.status === "DISPUTED" && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-2">
                      <p className="text-xs font-bold text-rose-900">
                        {isZh
                          ? `争议裁决（按累计模拟实付 ¥${b.paidAmountCny} 计算；0% 与 1%–99% 部分退款不自动完工、不自动放款）：`
                          : `Dispute Arbitration (calculated on simulated paid ¥${b.paidAmountCny}; 0% & 1–99% rulings do NOT auto-complete or auto-release):`}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={disputeNoteVal}
                          onChange={(e) =>
                            setPanelNote(b.id, "dispute", e.target.value)
                          }
                          placeholder={
                            isZh
                              ? "填写裁决依据（必填）..."
                              : "Arbitration resolution note (required)..."
                          }
                          className="flex-1 min-w-[200px] rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          disabled={busyId === b.id || !disputeNoteVal.trim()}
                          onClick={() =>
                            executeAdminAction(
                              b.id,
                              "ADMIN_RESOLVE_DISPUTE",
                              "dispute",
                              {
                                refundPercent: 0,
                                resolutionNote: disputeNoteVal.trim(),
                              }
                            )
                          }
                          className="rounded-full bg-slate-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                        >
                          {isZh
                            ? "0% 驳回争议（余款待独立结算）"
                            : "0% Reject Dispute (Pending Settlement)"}
                        </button>
                        <button
                          disabled={busyId === b.id || !disputeNoteVal.trim()}
                          onClick={() =>
                            executeAdminAction(
                              b.id,
                              "ADMIN_RESOLVE_DISPUTE",
                              "dispute",
                              {
                                refundPercent: 50,
                                resolutionNote: disputeNoteVal.trim(),
                              }
                            )
                          }
                          className="rounded-full bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                        >
                          {isZh
                            ? "50% 部分模拟退款（余款待结算）"
                            : "50% Partial Simulated Refund"}
                        </button>
                        <button
                          disabled={busyId === b.id || !disputeNoteVal.trim()}
                          onClick={() =>
                            executeAdminAction(
                              b.id,
                              "ADMIN_RESOLVE_DISPUTE",
                              "dispute",
                              {
                                refundPercent: 100,
                                resolutionNote: disputeNoteVal.trim(),
                              }
                            )
                          }
                          className="rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                        >
                          {isZh
                            ? "100% 全额模拟退款"
                            : "100% Full Simulated Refund"}
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={customPctRaw}
                          onChange={(e) =>
                            setCustomDisputePctById((prev) => ({
                              ...prev,
                              [b.id]: e.target.value,
                            }))
                          }
                          placeholder={
                            isZh ? "自定义比例 1-99 (%)" : "Custom 1-99 (%)"
                          }
                          className="w-40 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          disabled={
                            busyId === b.id ||
                            !disputeNoteVal.trim() ||
                            !customPctCheck.valid
                          }
                          onClick={() => {
                            if (!customPctCheck.valid) return;
                            executeAdminAction(
                              b.id,
                              "ADMIN_RESOLVE_DISPUTE",
                              "dispute",
                              {
                                refundPercent: customPctCheck.percent,
                                resolutionNote: disputeNoteVal.trim(),
                              }
                            );
                          }}
                          className="rounded-full border border-amber-400 bg-amber-100 px-3.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                        >
                          {isZh
                            ? "按自定义比例部分模拟退款"
                            : "Apply Custom Partial %"}
                        </button>
                        {customPctRaw.trim().length > 0 &&
                          !customPctCheck.valid && (
                            <span className="text-[11px] font-semibold text-rose-700">
                              {isZh
                                ? "请输入 1 至 99 的整数百分比。"
                                : "Enter an integer between 1 and 99."}
                            </span>
                          )}
                      </div>
                    </div>
                  )}

                  {/* Panel 4: Independent Funds Settlement Confirmation (NEVER alters fulfillment status) */}
                  {canIndependentSettle && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
                      <p className="text-xs font-bold text-emerald-900">
                        {isZh
                          ? `独立资金结算确认（仅记录模拟释放余款 ¥${remainingCny}，绝不改变履约状态 ${b.status}，非现实银行到账）：`
                          : `Independent Settlement Confirmation (records simulated release of ¥${remainingCny}; never changes fulfillment status ${b.status}; not a real bank transfer):`}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={settleNoteVal}
                          onChange={(e) =>
                            setPanelNote(b.id, "settle", e.target.value)
                          }
                          placeholder={
                            isZh
                              ? "填写结算确认备注（必填）..."
                              : "Settlement confirmation note (required)..."
                          }
                          className="flex-1 min-w-[200px] rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          disabled={busyId === b.id || !settleNoteVal.trim()}
                          onClick={() =>
                            executeAdminAction(
                              b.id,
                              "ADMIN_CONFIRM_SETTLEMENT",
                              "settle",
                              {
                                settlementNote: settleNoteVal.trim(),
                              }
                            )
                          }
                          className="rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {isZh
                            ? `确认模拟结算释放 ¥${remainingCny}`
                            : `Confirm Simulated Settlement ¥${remainingCny}`}
                        </button>
                      </div>
                    </div>
                  )}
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
