import React from "react";
import { Locale, normalizeLocale } from "@/lib/i18n";

export default async function RefundPolicyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const l: Locale = normalizeLocale(locale);
  const isZh = l === "zh-CN";

  const rules = [
    {
      code: "BR-05-FREE",
      window: isZh ? "支付 30% 定金之前" : "Before paying 30% deposit",
      pct: isZh ? "0 元免费取消" : "Free ($0)",
      note: isZh ? "0 元意向单，随时取消无任何扣费" : "Zero hold, cancel freely anytime",
    },
    {
      code: "BR-05-A",
      window: isZh ? "距服务开始 ≥ 72 小时（3 天前，北京时间）" : "≥ 72 hours before start (Beijing Time)",
      pct: isZh ? "100% 全额退定金" : "100% Deposit Refund",
      note: isZh ? "全额原路退还 30% 定金，或免费改期 1 次" : "Full refund of 30% deposit, or 1 free reschedule",
    },
    {
      code: "BR-05-B",
      window: isZh ? "距服务开始不足 72 小时" : "< 72 hours before start",
      pct: isZh ? "定金不退 · 尾款免收" : "Deposit Kept · Balance Waived",
      note: isZh
        ? "30% 定金补偿向导锁档损失，不再收取 70% 尾款；向导取消或航班取消等不可抗力仍 100% 全退"
        : "30% deposit compensates Host; 70% balance waived. Host cancel or flight cancellation = 100% refund.",
    },
    {
      code: "ESCROW-24H",
      window: isZh ? "体验结束后 24 小时保障期" : "24h Post-Outing Escrow Protection",
      pct: isZh ? "可冻结申诉部分/全退" : "Freeze & Partial/Full Refund",
      note: isZh
        ? "尾款先托管在平台，玩完无异议才打款给向导；若遇严重迟到/购物诱导等违约，可一键冻结托管款由客服裁决部分或全额退"
        : "Funds stay in Platform Escrow until after your outing—file a dispute within 24h to freeze payout for review.",
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-black text-[#13224A]">
        {isZh
          ? "极简 72 小时退改与平台担保托管保障"
          : "Simple 72h Cancellation & Platform Escrow Policy"}
      </h1>
      <p className="mt-2 text-sm text-[#4B587C]">
        {isZh
          ? "告别繁琐阶梯计算：30% 定金锁档 + 两档透明退改 + 70% 尾款平台担保托管，保护游客与向导双方利益。"
          : "No confusing refund math: 30% deposit to lock, simple 72h policy, and full Platform Escrow protection."}
      </p>

      <div className="mt-8 overflow-hidden rounded-3xl border border-[#E8E2D9] bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#EEF4FF] text-xs font-extrabold uppercase text-[#13224A]">
            <tr>
              <th className="px-5 py-4">{isZh ? "规则编号" : "Rule"}</th>
              <th className="px-5 py-4">{isZh ? "时间节点" : "Window"}</th>
              <th className="px-5 py-4">{isZh ? "资金处理" : "Outcome"}</th>
              <th className="px-5 py-4">{isZh ? "说明" : "Details"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1ECE4]">
            {rules.map((r) => (
              <tr key={r.code}>
                <td className="px-5 py-4 font-mono text-xs font-bold text-[#2563EB]">
                  {r.code}
                </td>
                <td className="px-5 py-4 font-semibold text-[#13224A]">{r.window}</td>
                <td className="px-5 py-4 font-extrabold text-emerald-700">{r.pct}</td>
                <td className="px-5 py-4 text-xs text-[#4B587C]">{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
