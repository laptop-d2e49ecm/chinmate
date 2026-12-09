"use client";

import React, { useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { Locale } from "@/lib/i18n";

export interface OrderMessage {
  id: string;
  senderRole: string;
  content: string;
  createdAt: string;
  sender: { preferredName: string };
}

export function OrderChatBox({
  bookingId,
  locale,
  initialMessages,
  currentRole,
}: {
  bookingId: string;
  locale: Locale;
  initialMessages: OrderMessage[];
  currentRole: string;
}) {
  const isZh = locale === "zh-CN";
  const [messages, setMessages] = useState<OrderMessage[]>(initialMessages);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text }),
      });
      const data = await res.json();
      if (res.ok && data.message) {
        setMessages((prev) => [
          ...prev,
          {
            ...data.message,
            createdAt: data.message.createdAt || new Date().toISOString(),
          },
        ]);
        setText("");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mt-4 rounded-2xl border border-[#E8E2D9] bg-[#FAF7F2] p-4">
      <div className="flex items-center justify-between text-xs font-bold text-[#13224A]">
        <span className="inline-flex items-center gap-1.5">
          <MessageSquare className="h-3.5 w-3.5 text-[#2563EB]" />
          {isZh ? "站内安全沟通留言板（保护双方私人微信号）" : "Protected On-Platform Order Chat"}
        </span>
        <span className="text-[11px] font-normal text-[#4B587C]">
          {messages.length} {isZh ? "条消息" : "msg"}
        </span>
      </div>

      <div className="mt-3 max-h-48 space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <p className="text-xs text-[#4B587C]">
            {isZh
              ? "暂无站内留言。可以直接在这里和对方商量会合细节、口味偏好或路线安排。"
              : "No messages yet. Coordinate meeting details, dietary notes, or route preferences safely here."}
          </p>
        ) : (
          messages.map((m) => {
            const isMine = m.senderRole === currentRole;
            return (
              <div
                key={m.id}
                className={`rounded-xl px-3 py-2 text-xs ${
                  isMine
                    ? "ml-6 bg-[#2563EB] text-white"
                    : "mr-6 border border-[#E8E2D9] bg-white text-[#13224A]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] opacity-80">
                  <span className="font-bold">
                    {m.sender.preferredName} ({m.senderRole})
                  </span>
                </div>
                <p className="mt-0.5 leading-relaxed">{m.content}</p>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={sendMessage} className="mt-3 flex gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            isZh ? "输入消息与对方沟通行程细节..." : "Type a message about your outing..."
          }
          className="flex-1 rounded-full border border-[#E8E2D9] bg-white px-3.5 py-2 text-xs text-[#13224A] focus:border-[#2563EB] focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="inline-flex items-center gap-1 rounded-full bg-[#13224A] px-4 py-2 text-xs font-bold text-white hover:bg-[#2563EB] disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {isZh ? "发送" : "Send"}
        </button>
      </form>
    </div>
  );
}
