interface BookingAlertPayload {
  bookingCode: string;
  travelerName: string;
  travelerEmail: string;
  hostName: string;
  cityName: string;
  date: string;
  startTime: string;
  durationHours: number;
  guests: number;
  totalCny: number;
  depositCny: number;
  notes: string;
}

/**
 * Optional internal ops alert webhook (Feishu / WeCom) so concierge can respond
 * to inbound requests within 15 minutes. Silently no-ops if no webhook URL is set.
 */
export async function notifyOpsNewBooking(payload: BookingAlertPayload): Promise<void> {
  const feishuUrl = process.env.FEISHU_WEBHOOK_URL?.trim();
  const wecomUrl = process.env.WECOM_WEBHOOK_URL?.trim();
  if (!feishuUrl && !wecomUrl) return;

  const text = [
    `[ChinMate 新预约意向 | 15分钟响应提醒]`,
    `单号: ${payload.bookingCode}`,
    `城市/本地Host: ${payload.cityName} · ${payload.hostName}`,
    `日期时段: ${payload.date} ${payload.startTime} (${payload.durationHours}h, ${payload.guests}人)`,
    `金额: ¥${payload.totalCny} (30% 定金 ¥${payload.depositCny})`,
    `游客: ${payload.travelerName} (${payload.travelerEmail})`,
    `备注: ${payload.notes || "无"}`,
  ].join("\n");

  const tasks: Promise<unknown>[] = [];

  if (feishuUrl) {
    tasks.push(
      fetch(feishuUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ msg_type: "text", content: { text } }),
        signal: AbortSignal.timeout(3000),
      }).catch(() => undefined)
    );
  }

  if (wecomUrl) {
    tasks.push(
      fetch(wecomUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ msgtype: "text", text: { content: text } }),
        signal: AbortSignal.timeout(3000),
      }).catch(() => undefined)
    );
  }

  await Promise.allSettled(tasks);
}
