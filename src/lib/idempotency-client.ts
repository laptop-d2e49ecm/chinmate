"use client";

import { useRef } from "react";

function defaultKeyGenerator(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `op-${globalThis.crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `op-${Date.now()}-${hex}`;
}

export function buildOperationIntentKey(
  bookingId: string,
  action: string,
  params?: Record<string, unknown>
): string {
  if (!params || Object.keys(params).length === 0) {
    return `${bookingId}:${action}`;
  }
  const canonical: Record<string, unknown> = {};
  for (const key of Object.keys(params).sort()) {
    const val = params[key];
    if (val === undefined) continue;
    canonical[key] = typeof val === "string" ? val.trim() : val;
  }
  return `${bookingId}:${action}:${JSON.stringify(canonical)}`;
}

/**
 * Determines whether a pending Idempotency-Key should be cleared after an HTTP response.
 * - 2xx: clear (operation committed; next deliberate user intent gets a fresh key)
 * - 408 (Request Timeout), 429 (Too Many Requests), 5xx, or non-HTTP (<= 0): PRESERVE for retry
 * - Other 4xx (400/401/403/404/409/422 etc.): clear (deterministic business/validation rejection)
 */
export function shouldClearIdempotencyKeyOnHttpStatus(status: number): boolean {
  if (status >= 200 && status < 300) {
    return true;
  }
  if (status === 408 || status === 429 || status >= 500 || status <= 0) {
    return false;
  }
  return status >= 400 && status < 500;
}

export function isIdempotentReplayResponse(
  res: Pick<Response, "headers">,
  data: Record<string, unknown>
): boolean {
  const headerVal = res.headers.get("X-Idempotent-Replay");
  return (
    (typeof headerVal === "string" && headerVal.toLowerCase() === "true") ||
    data.replayed === true
  );
}

/**
 * Safely parses a fetch Response body as JSON object without throwing on HTML/empty gateway responses.
 */
export async function parseApiResponseJson(
  res: Pick<Response, "text">
): Promise<{ okJson: boolean; data: Record<string, unknown> }> {
  let rawText = "";
  try {
    rawText = await res.text();
  } catch {
    return { okJson: false, data: {} };
  }
  if (!rawText.trim()) {
    return { okJson: false, data: {} };
  }
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return { okJson: true, data: parsed as Record<string, unknown> };
    }
    return { okJson: false, data: {} };
  } catch {
    return { okJson: false, data: {} };
  }
}

export function formatApiErrorMessage(
  status: number,
  data: Record<string, unknown>,
  okJson: boolean,
  isZh: boolean
): string {
  if (okJson && typeof data.error === "string" && data.error.trim().length > 0) {
    const code =
      typeof data.code === "string" && data.code.trim().length > 0
        ? `[${data.code.trim()}] `
        : "";
    return `${code}${data.error.trim()} (HTTP ${status})`;
  }
  return isZh
    ? `请求失败（HTTP ${status}，服务端返回非 JSON 响应）。`
    : `Request failed (HTTP ${status}, non-JSON server response).`;
}

/**
 * Lightweight in-memory intent-scoped Idempotency-Key store for React client components.
 *
 * Lifecycle guarantees & explicit boundaries:
 * - Reuses the exact same Idempotency-Key across React re-renders and retries after
 *   network timeout, lost response, HTTP 408/429, or HTTP 5xx for the same intent.
 * - Generates a fresh key whenever business parameters change or a new intent starts.
 * - Clears the pending key upon HTTP 2xx success or deterministic non-retryable 4xx.
 * - Does NOT persist across component unmount/remount or browser page refresh;
 *   after a refresh, fresh server booking state + server BookingRequest FOR UPDATE
 *   multidimensional preconditions prevent duplicate execution.
 */
export class OperationIdempotencyStore {
  private readonly pendingKeys = new Map<string, string>();
  private readonly generator: () => string;

  constructor(generator: () => string = defaultKeyGenerator) {
    this.generator = generator;
  }

  getOrCreate(
    bookingId: string,
    action: string,
    params?: Record<string, unknown>
  ): { intentKey: string; idempotencyKey: string } {
    const intentKey = buildOperationIntentKey(bookingId, action, params);
    const existing = this.pendingKeys.get(intentKey);
    if (existing) {
      return { intentKey, idempotencyKey: existing };
    }
    const created = this.generator();
    this.pendingKeys.set(intentKey, created);
    return { intentKey, idempotencyKey: created };
  }

  clear(intentKey: string): void {
    this.pendingKeys.delete(intentKey);
  }

  has(intentKey: string): boolean {
    return this.pendingKeys.has(intentKey);
  }
}

export function useOperationIdempotency() {
  const storeRef = useRef<OperationIdempotencyStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = new OperationIdempotencyStore();
  }
  return storeRef.current;
}
