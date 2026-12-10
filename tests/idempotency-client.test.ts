import { describe, expect, it } from "vitest";
import {
  buildOperationIntentKey,
  formatApiErrorMessage,
  isIdempotentReplayResponse,
  OperationIdempotencyStore,
  parseApiResponseJson,
  shouldClearIdempotencyKeyOnHttpStatus,
} from "@/lib/idempotency-client";

describe("Batch 2.4: Frontend Operation Idempotency-Key & HTTP Response Lifecycle", () => {
  it("reuses the exact same key across re-renders and network/408/429/5xx retries for identical intent", () => {
    let seq = 0;
    const store = new OperationIdempotencyStore(
      () => `op-deterministic-key-${++seq}-abcdef`
    );

    const first = store.getOrCreate("bk-1", "ADMIN_RESOLVE_DISPUTE", {
      refundPercent: 50,
      resolutionNote: "Verified delay",
    });

    // Retryable statuses MUST preserve the key
    for (const status of [408, 429, 500, 502, 503, 504]) {
      expect(shouldClearIdempotencyKeyOnHttpStatus(status)).toBe(false);
    }

    // Simulated React re-render + retry with whitespace-equivalent note
    const retry = store.getOrCreate("bk-1", "ADMIN_RESOLVE_DISPUTE", {
      resolutionNote: "  Verified delay  ",
      refundPercent: 50,
    });

    expect(retry.intentKey).toBe(first.intentKey);
    expect(retry.idempotencyKey).toBe(first.idempotencyKey);
    expect(seq).toBe(1);
    expect(store.has(first.intentKey)).toBe(true);
  });

  it("clears the pending key after HTTP 2xx success and deterministic non-retryable 4xx errors", () => {
    for (const status of [200, 201, 204, 400, 401, 403, 404, 409, 422]) {
      expect(shouldClearIdempotencyKeyOnHttpStatus(status)).toBe(true);
    }

    let seq = 0;
    const store = new OperationIdempotencyStore(
      () => `op-deterministic-key-${++seq}-abcdef`
    );

    const first = store.getOrCreate("bk-1", "TRAVELER_CANCEL");
    if (shouldClearIdempotencyKeyOnHttpStatus(200)) {
      store.clear(first.intentKey);
    }
    expect(store.has(first.intentKey)).toBe(false);

    const nextIntent = store.getOrCreate("bk-1", "TRAVELER_CANCEL");
    expect(nextIntent.idempotencyKey).not.toBe(first.idempotencyKey);
    expect(seq).toBe(2);
  });

  it("generates distinct keys when business parameters change or a different action is chosen", () => {
    let seq = 0;
    const store = new OperationIdempotencyStore(
      () => `op-deterministic-key-${++seq}-abcdef`
    );

    const ruling50 = store.getOrCreate("bk-1", "ADMIN_RESOLVE_DISPUTE", {
      refundPercent: 50,
      resolutionNote: "Half refund",
    });
    const ruling60 = store.getOrCreate("bk-1", "ADMIN_RESOLVE_DISPUTE", {
      refundPercent: 60,
      resolutionNote: "Half refund",
    });
    const settle = store.getOrCreate("bk-1", "ADMIN_CONFIRM_SETTLEMENT", {
      settlementNote: "Settled",
    });

    expect(ruling60.idempotencyKey).not.toBe(ruling50.idempotencyKey);
    expect(settle.idempotencyKey).not.toBe(ruling50.idempotencyKey);
    expect(buildOperationIntentKey("bk-1", "TRAVELER_CANCEL")).toBe(
      "bk-1:TRAVELER_CANCEL"
    );
  });

  it("does not persist keys across unmount/remount or page refresh (fresh store instance creates fresh key)", () => {
    let seq = 0;
    const gen = () => `op-remount-key-${++seq}-abcdef`;

    const mounted1 = new OperationIdempotencyStore(gen);
    const beforeRefresh = mounted1.getOrCreate(
      "bk-1",
      "TRAVELER_CONFIRM_COMPLETION"
    );

    // Simulating component unmount/remount or browser page refresh
    const mounted2 = new OperationIdempotencyStore(gen);
    const afterRefresh = mounted2.getOrCreate(
      "bk-1",
      "TRAVELER_CONFIRM_COMPLETION"
    );

    expect(afterRefresh.idempotencyKey).not.toBe(beforeRefresh.idempotencyKey);
  });

  it("detects idempotent replay via either X-Idempotent-Replay header or data.replayed", () => {
    const headerReplayRes = new Response("{}", {
      status: 200,
      headers: { "X-Idempotent-Replay": "true" },
    });
    const plainRes = new Response("{}", { status: 200 });

    expect(isIdempotentReplayResponse(headerReplayRes, { replayed: false })).toBe(
      true
    );
    expect(isIdempotentReplayResponse(plainRes, { replayed: true })).toBe(true);
    expect(isIdempotentReplayResponse(plainRes, { replayed: false })).toBe(false);
  });

  it("parses JSON errors safely and formats non-JSON HTTP gateway errors without throwing as network errors", async () => {
    const jsonErrRes = new Response(
      JSON.stringify({
        error: "Historical reconciliation required.",
        code: "HISTORICAL_PAYMENT_RECONCILIATION_REQUIRED",
      }),
      { status: 409, headers: { "Content-Type": "application/json" } }
    );
    const parsedJson = await parseApiResponseJson(jsonErrRes);
    expect(parsedJson.okJson).toBe(true);
    expect(
      formatApiErrorMessage(409, parsedJson.data, parsedJson.okJson, false)
    ).toBe(
      "[HISTORICAL_PAYMENT_RECONCILIATION_REQUIRED] Historical reconciliation required. (HTTP 409)"
    );

    const html502Res = new Response("<html><body>502 Bad Gateway</body></html>", {
      status: 502,
      headers: { "Content-Type": "text/html" },
    });
    const parsedHtml = await parseApiResponseJson(html502Res);
    expect(parsedHtml.okJson).toBe(false);
    expect(
      formatApiErrorMessage(502, parsedHtml.data, parsedHtml.okJson, true)
    ).toContain("HTTP 502");
    expect(
      formatApiErrorMessage(502, parsedHtml.data, parsedHtml.okJson, false)
    ).toContain("HTTP 502");
  });
});
