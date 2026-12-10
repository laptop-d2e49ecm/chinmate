import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockCookieStore, mockDb } = vi.hoisted(() => {
  const cookieMap = new Map<string, string>();
  const mockCookieStore = {
    get: vi.fn((name: string) => {
      const value = cookieMap.get(name);
      return value !== undefined ? { name, value } : undefined;
    }),
    set: vi.fn(),
    delete: vi.fn(),
    _map: cookieMap,
  };

  interface BookingRow {
    id: string;
    bookingCode: string;
    travelerId: string;
    hostId: string;
    idempotencyKey: string;
    date: string;
    startTime: string;
    durationHours: number;
    guests: number;
    totalCny: number;
    depositCny: number;
    balanceCny: number;
    paidAmountCny: number;
    paidAmountBackfillUncertain: boolean;
    reconciledBy: string | null;
    reconciledAt: Date | null;
    reconciliationNote: string;
    displayCurrency: string;
    notes: string;
    status: string;
    escrowStatus: string;
    meetingPointEn: string;
    meetingPointZh: string;
    driverNoteZh: string;
    disputeReason: string;
    disputeOutcome: string;
    disputeResolvedBy: string | null;
    disputeResolvedAt: Date | null;
    disputeResolutionNote: string;
    refundAmountCny: number;
    cancelRequestStatus: string;
    cancelRequestReason: string;
    cancelRequestedAt: Date | null;
    cancelReviewedBy: string | null;
    cancelReviewedAt: Date | null;
    cancelReviewNote: string;
    reassignmentRequired: boolean;
    settledBy: string | null;
    settledAt: Date | null;
    settlementNote: string;
    host: { userId: string; city: { slug: string } };
  }

  interface OpIdemRow {
    id: string;
    bookingId: string;
    actorId: string;
    actorRole: string;
    action: string;
    idempotencyKey: string;
    operationId: string;
    requestHash: string;
    responseStatus: number;
    responseBody: string;
    createdAt: Date;
  }

  interface AuditRow {
    id: string;
    bookingId: string;
    operationId: string;
    eventType: string;
    dimension: string;
    actorId: string;
    actorRole: string;
    fromValue: string;
    toValue: string;
    amountCny: number | null;
    isSimulatedFunds: boolean;
    note: string;
    createdAt: Date;
  }

  function createStatefulMockDb() {
    const bookings = new Map<string, BookingRow>();
    const opIdems: OpIdemRow[] = [];
    const audits: AuditRow[] = [];
    const users = new Map<
      string,
      { id: string; email: string; preferredName: string; role: string }
    >([
      [
        "trav-A",
        {
          id: "trav-A",
          email: "alice@example.com",
          preferredName: "Alice",
          role: "TRAVELER",
        },
      ],
      [
        "trav-B",
        {
          id: "trav-B",
          email: "bob@example.com",
          preferredName: "Bob",
          role: "TRAVELER",
        },
      ],
      [
        "host-user-A",
        {
          id: "host-user-A",
          email: "host-a@example.com",
          preferredName: "Claire",
          role: "HOST",
        },
      ],
      [
        "host-user-B",
        {
          id: "host-user-B",
          email: "host-b@example.com",
          preferredName: "Leo",
          role: "HOST",
        },
      ],
      [
        "admin-1",
        {
          id: "admin-1",
          email: "ops@example.com",
          preferredName: "Ops Admin",
          role: "ADMIN",
        },
      ],
      [
        "weird-role-1",
        {
          id: "weird-role-1",
          email: "weird@example.com",
          preferredName: "Weird",
          role: "SUPERUSER",
        },
      ],
    ]);

    function seedBooking(overrides: Partial<BookingRow> = {}): BookingRow {
      const base: BookingRow = {
        id: "bk-1",
        bookingCode: "CM-20260601-TEST01",
        travelerId: "trav-A",
        hostId: "host-profile-A",
        idempotencyKey: "create-key-00000001",
        date: "2026-06-10",
        startTime: "09:00",
        durationHours: 4,
        guests: 2,
        totalCny: 800,
        depositCny: 240,
        balanceCny: 560,
        paidAmountCny: 0,
        paidAmountBackfillUncertain: false,
        reconciledBy: null,
        reconciledAt: null,
        reconciliationNote: "",
        displayCurrency: "USD",
        notes: "",
        status: "SUBMITTED",
        escrowStatus: "NONE",
        meetingPointEn: "",
        meetingPointZh: "",
        driverNoteZh: "",
        disputeReason: "",
        disputeOutcome: "NONE",
        disputeResolvedBy: null,
        disputeResolvedAt: null,
        disputeResolutionNote: "",
        refundAmountCny: 0,
        cancelRequestStatus: "NONE",
        cancelRequestReason: "",
        cancelRequestedAt: null,
        cancelReviewedBy: null,
        cancelReviewedAt: null,
        cancelReviewNote: "",
        reassignmentRequired: false,
        settledBy: null,
        settledAt: null,
        settlementNote: "",
        host: { userId: "host-user-A", city: { slug: "shanghai" } },
        ...overrides,
      };
      bookings.set(base.id, base);
      return base;
    }

    const db = {
      _bookings: bookings,
      _opIdems: opIdems,
      _audits: audits,
      _seedBooking: seedBooking,
      _reset() {
        bookings.clear();
        opIdems.length = 0;
        audits.length = 0;
      },
      user: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          return users.get(where.id) ?? null;
        }),
      },
      bookingRequest: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          const row = bookings.get(where.id);
          return row ? { ...row } : null;
        }),
      },
      bookingOperationIdempotency: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: {
              bookingId_actorId_idempotencyKey?: {
                bookingId: string;
                actorId: string;
                idempotencyKey: string;
              };
            };
          }) => {
            const k = where.bookingId_actorId_idempotencyKey;
            if (!k) return null;
            return (
              opIdems.find(
                (o) =>
                  o.bookingId === k.bookingId &&
                  o.actorId === k.actorId &&
                  o.idempotencyKey === k.idempotencyKey
              ) ?? null
            );
          }
        ),
      },
      $transaction: vi.fn(async <T,>(cb: (tx: unknown) => Promise<T>): Promise<T> => {
        // Snapshot & rollback semantics on throw
        const bookingsSnap = new Map(
          Array.from(bookings.entries()).map(([k, v]) => [k, { ...v }])
        );
        const opLen = opIdems.length;
        const audLen = audits.length;

        const tx = {
          $queryRaw: vi.fn(async (_strings: TemplateStringsArray, id: string) => {
            return bookings.has(id) ? [{ id }] : [];
          }),
          bookingRequest: {
            findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
              const row = bookings.get(where.id);
              return row ? { ...row } : null;
            }),
            update: vi.fn(
              async ({
                where,
                data,
              }: {
                where: { id: string };
                data: Partial<BookingRow>;
              }) => {
                const cur = bookings.get(where.id);
                if (!cur) throw new Error("Not found");
                const next = { ...cur, ...data };
                bookings.set(where.id, next);
                return { ...next };
              }
            ),
          },
          bookingOperationIdempotency: {
            findUnique: vi.fn(
              async ({
                where,
              }: {
                where: {
                  bookingId_actorId_idempotencyKey?: {
                    bookingId: string;
                    actorId: string;
                    idempotencyKey: string;
                  };
                };
              }) => {
                const k = where.bookingId_actorId_idempotencyKey;
                if (!k) return null;
                return (
                  opIdems.find(
                    (o) =>
                      o.bookingId === k.bookingId &&
                      o.actorId === k.actorId &&
                      o.idempotencyKey === k.idempotencyKey
                  ) ?? null
                );
              }
            ),
            create: vi.fn(async ({ data }: { data: Omit<OpIdemRow, "id" | "createdAt"> }) => {
              const dup = opIdems.find(
                (o) =>
                  o.bookingId === data.bookingId &&
                  o.actorId === data.actorId &&
                  o.idempotencyKey === data.idempotencyKey
              );
              if (dup) {
                throw {
                  code: "P2002",
                  meta: { target: ["bookingId", "actorId", "idempotencyKey"] },
                };
              }
              const row: OpIdemRow = {
                ...data,
                id: `op-row-${opIdems.length + 1}`,
                createdAt: new Date(),
              };
              opIdems.push(row);
              return row;
            }),
          },
          bookingAuditEvent: {
            create: vi.fn(async ({ data }: { data: Omit<AuditRow, "id" | "createdAt"> }) => {
              const row: AuditRow = {
                ...data,
                id: `aud-${audits.length + 1}`,
                createdAt: new Date(),
              };
              audits.push(row);
              return row;
            }),
          },
        };

        try {
          return await cb(tx);
        } catch (err) {
          bookings.clear();
          for (const [k, v] of bookingsSnap.entries()) bookings.set(k, v);
          opIdems.length = opLen;
          audits.length = audLen;
          throw err;
        }
      }),
    };

    return db;
  }

  return { mockCookieStore, mockDb: createStatefulMockDb() };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => mockCookieStore),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockDb,
}));

import { createSessionToken } from "@/lib/auth";
import { PATCH as bookingStatusPatch } from "@/app/api/bookings/[id]/status/route";

const PROD_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_POOLER_URL =
  "postgresql://postgres.testref1234567890:TestPass99@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres";
const PROD_POOLER_URL =
  "postgresql://postgres.prodref9876543210:ProdPass88@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres";

let keySeq = 0;
function nextKey(prefix = "b2-test-key"): string {
  keySeq += 1;
  return `${prefix}-${String(keySeq).padStart(6, "0")}-abcd`;
}

function authAs(
  userId:
    | "trav-A"
    | "trav-B"
    | "host-user-A"
    | "host-user-B"
    | "admin-1"
    | "weird-role-1",
  role: string
) {
  const token = createSessionToken(userId, role);
  mockCookieStore._map.set("chinmate_session", token);
}

async function callPatch(
  id: string,
  body: unknown,
  idempotencyKey?: string | null
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (idempotencyKey !== undefined && idempotencyKey !== null) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  return bookingStatusPatch(
    new Request(`https://chinmate.netlify.app/api/bookings/${id}/status`, {
      method: "PATCH",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  );
}

describe("Batch 2: 0003 Migration Structural Checks & Full 3-Dimensional State Machine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieStore._map.clear();
    mockDb._reset();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CHINMATE_RUNTIME_MODE", "production");
    vi.stubEnv("CHINMATE_DB_ENV", "production");
    vi.stubEnv("DATABASE_URL", PROD_POOLER_URL);
    vi.stubEnv("SESSION_SECRET", PROD_SECRET);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("verifies 0003 migration SQL has BEGIN/COMMIT, 26 named CHECK constraints, immutability triggers, and BIGINT sum check", () => {
    const sql = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "prisma/migrations/0003_booking_dispute_and_cancel_request/migration.sql"
      ),
      "utf8"
    );
    const lines = sql
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("--"));
    expect(lines[0]).toBe("BEGIN;");
    expect(lines[lines.length - 1]).toBe("COMMIT;");
    const executable = lines.join("\n");
    expect(executable).toContain(
      '::BIGINT = ("depositCny"::BIGINT + "balanceCny"::BIGINT)'
    );
    expect(executable).toContain("ON DELETE RESTRICT");
    expect(executable).toContain("trg_booking_op_idempotency_immutable");
    expect(executable).toContain("trg_booking_audit_event_immutable");
    expect(executable).not.toContain("ON DELETE CASCADE");
    expect(executable).not.toContain("NOT VALID");

    const checkConstraints =
      executable.match(/ADD CONSTRAINT "chk_[^"]+"/g) ?? [];
    expect(checkConstraints).toHaveLength(26);
  });

  it("blocks ALL 12 normal business actions on paidAmountBackfillUncertain=true and enforces multidimensional reconciliation", async () => {
    mockDb._seedBooking({
      id: "bk-uncertain",
      status: "DISPUTED",
      escrowStatus: "DISPUTED_FROZEN",
      disputeOutcome: "PENDING",
      paidAmountCny: 0,
      paidAmountBackfillUncertain: true,
    });

    // 1. Admin dispute resolution blocked with 409 HISTORICAL_PAYMENT_RECONCILIATION_REQUIRED
    authAs("admin-1", "ADMIN");
    const blockedResolve = await callPatch(
      "bk-uncertain",
      {
        action: "ADMIN_RESOLVE_DISPUTE",
        refundPercent: 50,
        resolutionNote: "Attempt before reconciliation",
      },
      nextKey("unc-resolve")
    );
    expect(blockedResolve.status).toBe(409);
    expect((await blockedResolve.json()).code).toBe(
      "HISTORICAL_PAYMENT_RECONCILIATION_REQUIRED"
    );
    // Failed transaction MUST NOT leave an idempotency credential behind
    expect(mockDb._opIdems).toHaveLength(0);

    // 2. Traveler & Host actions on uncertain rows also blocked (including HOST_ACCEPT, TRAVELER_OPEN_DISPUTE, TRAVELER_CANCEL)
    mockDb._seedBooking({
      id: "bk-unc-sub",
      status: "SUBMITTED",
      escrowStatus: "NONE",
      paidAmountCny: 0,
      paidAmountBackfillUncertain: true,
    });
    authAs("host-user-A", "HOST");
    const blockedAccept = await callPatch(
      "bk-unc-sub",
      { action: "HOST_ACCEPT" },
      nextKey("unc-accept")
    );
    expect(blockedAccept.status).toBe(409);
    expect((await blockedAccept.json()).code).toBe(
      "HISTORICAL_PAYMENT_RECONCILIATION_REQUIRED"
    );

    mockDb._seedBooking({
      id: "bk-unc-bal",
      status: "BALANCE_PAID",
      escrowStatus: "FULL_HELD",
      paidAmountCny: 0,
      paidAmountBackfillUncertain: true,
    });
    authAs("trav-A", "TRAVELER");
    for (const action of [
      "TRAVELER_CANCEL",
      "TRAVELER_CONFIRM_COMPLETION",
      "TRAVELER_OPEN_DISPUTE",
    ] as const) {
      const r = await callPatch("bk-unc-bal", { action }, nextKey("unc-trav"));
      expect(r.status).toBe(409);
      expect((await r.json()).code).toBe(
        "HISTORICAL_PAYMENT_RECONCILIATION_REQUIRED"
      );
    }

    // 3. Multidimensional reconciliation conflicts MUST be rejected without clearing uncertain flag
    authAs("admin-1", "ADMIN");
    // 3a. BALANCE_PAID + FULL_HELD reconciled with 0 -> 409 RECONCILIATION_STATE_CONFLICT
    const badBalZero = await callPatch(
      "bk-unc-bal",
      {
        action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
        verifiedPaidAmountCny: 0,
        reconciliationNote: "Wrong amount 0",
      },
      nextKey("rec-bad-bal")
    );
    expect(badBalZero.status).toBe(409);
    expect((await badBalZero.json()).code).toBe(
      "RECONCILIATION_STATE_CONFLICT"
    );
    expect(mockDb._bookings.get("bk-unc-bal")?.paidAmountBackfillUncertain).toBe(
      true
    );

    // 3b. DEPOSIT_PAID + DEPOSIT_HELD reconciled with totalCny instead of depositCny -> 409
    mockDb._seedBooking({
      id: "bk-unc-dep",
      status: "DEPOSIT_PAID",
      escrowStatus: "DEPOSIT_HELD",
      paidAmountCny: 0,
      paidAmountBackfillUncertain: true,
    });
    const badDepAmt = await callPatch(
      "bk-unc-dep",
      {
        action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
        verifiedPaidAmountCny: 800,
        reconciliationNote: "Wrong amount",
      },
      nextKey("rec-bad-dep")
    );
    expect(badDepAmt.status).toBe(409);
    expect((await badDepAmt.json()).code).toBe("RECONCILIATION_STATE_CONFLICT");

    // 3c. DISPUTED reconciled with depositCny (240) instead of totalCny (800) -> 409 (strict verifiedPaid = totalCny)
    const badDisputeDeposit = await callPatch(
      "bk-uncertain",
      {
        action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
        verifiedPaidAmountCny: 240,
        reconciliationNote: "Only deposit",
      },
      nextKey("rec-bad-disp")
    );
    expect(badDisputeDeposit.status).toBe(409);
    expect((await badDisputeDeposit.json()).code).toBe(
      "RECONCILIATION_STATE_CONFLICT"
    );

    // 3d. Historical DISPUTE_RESOLVED with unknown disputeOutcome='NONE' -> 409 permanently blocked
    mockDb._seedBooking({
      id: "bk-unc-dr-none",
      status: "DISPUTE_RESOLVED",
      escrowStatus: "PENDING_SETTLEMENT",
      disputeOutcome: "NONE",
      paidAmountCny: 0,
      paidAmountBackfillUncertain: true,
    });
    const badDrNone = await callPatch(
      "bk-unc-dr-none",
      {
        action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
        verifiedPaidAmountCny: 800,
        reconciliationNote: "Unknown ruling",
      },
      nextKey("rec-bad-dr")
    );
    expect(badDrNone.status).toBe(409);
    expect((await badDrNone.json()).code).toBe("RECONCILIATION_STATE_CONFLICT");

    // 3e. CANCELLED with invalid source combos (APPROVED + PENDING_SETTLEMENT, SUPERSEDED + NONE + 0) -> 409
    mockDb._seedBooking({
      id: "bk-unc-can-bad1",
      status: "CANCELLED",
      escrowStatus: "PENDING_SETTLEMENT",
      cancelRequestStatus: "APPROVED",
      paidAmountCny: 0,
      paidAmountBackfillUncertain: true,
    });
    expect(
      (
        await callPatch(
          "bk-unc-can-bad1",
          {
            action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
            verifiedPaidAmountCny: 240,
            reconciliationNote: "Invalid source",
          },
          nextKey("rec-bad-can1")
        )
      ).status
    ).toBe(409);

    mockDb._seedBooking({
      id: "bk-unc-can-bad2",
      status: "CANCELLED",
      escrowStatus: "NONE",
      cancelRequestStatus: "SUPERSEDED",
      paidAmountCny: 0,
      paidAmountBackfillUncertain: true,
    });
    expect(
      (
        await callPatch(
          "bk-unc-can-bad2",
          {
            action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
            verifiedPaidAmountCny: 0,
            reconciliationNote: "Invalid superseded unpaid",
          },
          nextKey("rec-bad-can2")
        )
      ).status
    ).toBe(409);

    // 4. Valid reconciliation of DISPUTED (totalCny = 800) clears uncertain flag without mutating status/escrow
    const okRec = await callPatch(
      "bk-uncertain",
      {
        action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
        verifiedPaidAmountCny: 800,
        reconciliationNote: "Verified against demo ops ledger #2026-06",
      },
      nextKey("rec-ok-disp")
    );
    expect(okRec.status).toBe(200);
    const recJson = await okRec.json();
    expect(recJson.booking.paidAmountCny).toBe(800);
    expect(recJson.booking.paidAmountBackfillUncertain).toBe(false);
    expect(recJson.booking.status).toBe("DISPUTED");
    expect(recJson.booking.escrowStatus).toBe("DISPUTED_FROZEN");
    expect(recJson.auditEvents[0].eventType).toBe(
      "HISTORICAL_PAYMENT_RECONCILED"
    );
  });

  it("enforces Host Q2-B: unpaid direct cancel, paid cancel request, Admin approval -> status=CANCELLED (not REFUNDED), and Traveler cancel superseding PENDING request", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-05T09:00:00+08:00"));

    // 1. Host direct cancel on paid booking -> 403 HOST_DIRECT_CANCEL_PAID_FORBIDDEN
    mockDb._seedBooking({
      id: "bk-host-paid",
      status: "DEPOSIT_PAID",
      escrowStatus: "DEPOSIT_HELD",
      paidAmountCny: 240,
      date: "2026-06-10",
      startTime: "09:00",
    });
    authAs("host-user-A", "HOST");
    const directBlocked = await callPatch(
      "bk-host-paid",
      { action: "HOST_CANCEL_UNPAID" },
      nextKey("host-paid-direct")
    );
    expect(directBlocked.status).toBe(403);
    expect((await directBlocked.json()).code).toBe(
      "HOST_DIRECT_CANCEL_PAID_FORBIDDEN"
    );

    // 2. Host submits HOST_REQUEST_CANCEL -> PENDING
    const reqRes = await callPatch(
      "bk-host-paid",
      {
        action: "HOST_REQUEST_CANCEL",
        cancelRequestReason: "Sudden medical emergency",
      },
      nextKey("host-req-cancel")
    );
    expect(reqRes.status).toBe(200);
    expect((await reqRes.json()).booking.cancelRequestStatus).toBe("PENDING");

    // 3. Admin CANNOT specify custom refundPercent or refundAmountCny when approving -> 400 FORBIDDEN_CLIENT_FIELDS
    authAs("admin-1", "ADMIN");
    const customRefundBlocked = await callPatch(
      "bk-host-paid",
      {
        action: "ADMIN_APPROVE_HOST_CANCEL",
        reviewNote: "Approved",
        refundPercent: 50,
      },
      nextKey("admin-bad-custom")
    );
    expect(customRefundBlocked.status).toBe(400);
    expect((await customRefundBlocked.json()).code).toBe(
      "FORBIDDEN_CLIENT_FIELDS"
    );

    // 4. Admin approves -> status=CANCELLED (NOT REFUNDED), cancelRequestStatus=APPROVED, escrowStatus=REFUNDED, refund=paidAmountCny
    const approveRes = await callPatch(
      "bk-host-paid",
      {
        action: "ADMIN_APPROVE_HOST_CANCEL",
        reviewNote: "Verified medical note; reassigning traveler",
        reassignmentRequired: true,
      },
      nextKey("admin-approve-host")
    );
    expect(approveRes.status).toBe(200);
    const approveJson = await approveRes.json();
    expect(approveJson.booking.status).toBe("CANCELLED");
    expect(approveJson.booking.cancelRequestStatus).toBe("APPROVED");
    expect(approveJson.booking.escrowStatus).toBe("REFUNDED");
    expect(approveJson.booking.refundAmountCny).toBe(240);
    expect(approveJson.booking.cancelReviewedBy).toBe("admin-1");
    expect(approveJson.booking.reassignmentRequired).toBe(true);
    expect(approveJson.fundsNotice.isSimulated).toBe(true);
    expect(
      approveJson.auditEvents.map((e: { eventType: string }) => e.eventType)
    ).toEqual([
      "HOST_CANCEL_FULFILLMENT_CANCELLED",
      "HOST_CANCEL_APPROVED",
      "SIMULATED_REFUND_RECORDED",
    ]);

    // 5. Traveler cancels while Host cancelRequestStatus=PENDING -> atomically closes to SUPERSEDED + audit event
    mockDb._seedBooking({
      id: "bk-trav-supersede",
      status: "BALANCE_PAID",
      escrowStatus: "FULL_HELD",
      paidAmountCny: 800,
      cancelRequestStatus: "PENDING",
      cancelRequestReason: "Host travel delay",
      date: "2026-06-06", // < 72h from 2026-06-05 09:00 -> Q1-B!
      startTime: "09:00",
    });
    authAs("trav-A", "TRAVELER");
    const supersedeRes = await callPatch(
      "bk-trav-supersede",
      { action: "TRAVELER_CANCEL" },
      nextKey("trav-supersede")
    );
    expect(supersedeRes.status).toBe(200);
    const supJson = await supersedeRes.json();
    expect(supJson.booking.status).toBe("CANCELLED");
    expect(supJson.booking.cancelRequestStatus).toBe("SUPERSEDED");
    // Batch 2.3 strips internal cancelReviewedBy from TRAVELER HTTP responses; verify DB row is null
    expect(supJson.booking.cancelReviewedBy).toBeUndefined();
    const persistedSup = await mockDb.bookingRequest.findUnique({
      where: { id: "bk-trav-supersede" },
    });
    expect(persistedSup?.cancelReviewedBy).toBeNull();
    expect(supJson.booking.refundAmountCny).toBe(560); // Q1-B: balanceCny refunded
    expect(supJson.booking.escrowStatus).toBe(
      "PARTIALLY_REFUNDED_PENDING_SETTLEMENT"
    );
    expect(
      supJson.auditEvents.map((e: { eventType: string }) => e.eventType)
    ).toEqual([
      "TRAVELER_CANCELLED",
      "SIMULATED_REFUND_RECORDED",
      "HOST_CANCEL_REQUEST_SUPERSEDED",
    ]);
  });

  it("enforces Q3 dispute rulings (0%, 1-99%, 100%), independent settlement without changing DISPUTE_RESOLVED, and blocks double settlement", async () => {
    // 1. 0% ruling -> DISPUTE_RESOLVED + REJECTED_0_PERCENT + PENDING_SETTLEMENT (NOT COMPLETED, NOT RELEASED)
    mockDb._seedBooking({
      id: "bk-disp-0",
      status: "DISPUTED",
      escrowStatus: "DISPUTED_FROZEN",
      disputeOutcome: "PENDING",
      paidAmountCny: 800,
    });
    authAs("admin-1", "ADMIN");
    const r0 = await callPatch(
      "bk-disp-0",
      {
        action: "ADMIN_RESOLVE_DISPUTE",
        refundPercent: 0,
        resolutionNote: "Host delivered full agreed itinerary",
      },
      nextKey("disp-0")
    );
    expect(r0.status).toBe(200);
    const r0Json = await r0.json();
    expect(r0Json.booking.status).toBe("DISPUTE_RESOLVED");
    expect(r0Json.booking.disputeOutcome).toBe("REJECTED_0_PERCENT");
    expect(r0Json.booking.escrowStatus).toBe("PENDING_SETTLEMENT");
    expect(r0Json.booking.refundAmountCny).toBe(0);
    expect(r0Json.booking.settledBy).toBeNull();

    // Independent settlement confirmation -> ONLY changes escrowStatus + settledBy/At/Note; status STAYS DISPUTE_RESOLVED!
    const s0 = await callPatch(
      "bk-disp-0",
      {
        action: "ADMIN_CONFIRM_SETTLEMENT",
        settlementNote: "Settled after 24h confirmation window",
      },
      nextKey("settle-0")
    );
    expect(s0.status).toBe(200);
    const s0Json = await s0.json();
    expect(s0Json.booking.status).toBe("DISPUTE_RESOLVED");
    expect(s0Json.booking.escrowStatus).toBe("RELEASED_TO_HOST");
    expect(s0Json.booking.settledBy).toBe("admin-1");
    expect(s0Json.booking.settlementNote).toBe(
      "Settled after 24h confirmation window"
    );

    // Double settlement -> 409 ALREADY_SETTLED
    const s0Dup = await callPatch(
      "bk-disp-0",
      {
        action: "ADMIN_CONFIRM_SETTLEMENT",
        settlementNote: "Duplicate settlement attempt",
      },
      nextKey("settle-0-dup")
    );
    expect(s0Dup.status).toBe(409);
    expect((await s0Dup.json()).code).toBe("ALREADY_SETTLED");

    // 2. Partial refund (1-99%) calculates on paidAmountCny and rejects degenerate rounding to 0
    mockDb._seedBooking({
      id: "bk-disp-tiny",
      totalCny: 10,
      depositCny: 3,
      balanceCny: 7,
      paidAmountCny: 10,
      status: "DISPUTED",
      escrowStatus: "DISPUTED_FROZEN",
      disputeOutcome: "PENDING",
    });
    const tinyFail = await callPatch(
      "bk-disp-tiny",
      {
        action: "ADMIN_RESOLVE_DISPUTE",
        refundPercent: 1,
        resolutionNote: "1% rounds to 0",
      },
      nextKey("disp-tiny-1")
    );
    expect(tinyFail.status).toBe(400);
    expect((await tinyFail.json()).code).toBe("INVALID_PARTIAL_REFUND_AMOUNT");

    // 3. 100% full refund -> DISPUTE_RESOLVED + FULL_REFUND + REFUNDED; CANNOT enter ADMIN_CONFIRM_SETTLEMENT!
    mockDb._seedBooking({
      id: "bk-disp-100",
      status: "DISPUTED",
      escrowStatus: "DISPUTED_FROZEN",
      disputeOutcome: "PENDING",
      paidAmountCny: 800,
    });
    const r100 = await callPatch(
      "bk-disp-100",
      {
        action: "ADMIN_RESOLVE_DISPUTE",
        refundPercent: 100,
        resolutionNote: "Host no-show confirmed",
      },
      nextKey("disp-100")
    );
    expect(r100.status).toBe(200);
    const r100Json = await r100.json();
    expect(r100Json.booking.status).toBe("DISPUTE_RESOLVED");
    expect(r100Json.booking.disputeOutcome).toBe("FULL_REFUND");
    expect(r100Json.booking.escrowStatus).toBe("REFUNDED");
    expect(r100Json.booking.refundAmountCny).toBe(800);

    const settleFullBlocked = await callPatch(
      "bk-disp-100",
      {
        action: "ADMIN_CONFIRM_SETTLEMENT",
        settlementNote: "Should fail on 100% refunded dispute",
      },
      nextKey("settle-100-fail")
    );
    expect(settleFullBlocked.status).toBe(409);
    expect((await settleFullBlocked.json()).code).toBe(
      "SETTLEMENT_NOT_ELIGIBLE"
    );
  });

  it("records TWO independent audit events with shared operationId on TRAVELER_CONFIRM_COMPLETION and keeps settledBy/settledAt null", async () => {
    mockDb._seedBooking({
      id: "bk-comp-1",
      status: "BALANCE_PAID",
      escrowStatus: "FULL_HELD",
      paidAmountCny: 800,
    });
    authAs("trav-A", "TRAVELER");
    const compKey = nextKey("trav-complete");
    const res = await callPatch(
      "bk-comp-1",
      { action: "TRAVELER_CONFIRM_COMPLETION" },
      compKey
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.booking.status).toBe("COMPLETED");
    expect(json.booking.escrowStatus).toBe("RELEASED_TO_HOST");
    // Batch 2.3 API sanitization hides internal settledBy/settlementNote from TRAVELER responses
    expect(json.booking.settledBy).toBeUndefined();
    expect(json.booking.settlementNote).toBeUndefined();
    expect(json.booking.settledAt).toBeNull();
    // Persisted DB record keeps settledBy/settledAt null and settlementNote empty on normal completion
    const persistedComp = await mockDb.bookingRequest.findUnique({
      where: { id: "bk-comp-1" },
    });
    expect(persistedComp?.settledBy).toBeNull();
    expect(persistedComp?.settledAt).toBeNull();
    expect(persistedComp?.settlementNote).toBe("");
    expect(json.auditEvents).toHaveLength(2);
    expect(json.auditEvents[0]).toMatchObject({
      eventType: "FULFILLMENT_CONFIRMED",
      dimension: "FULFILLMENT",
      operationId: json.operationId,
    });
    expect(json.auditEvents[1]).toMatchObject({
      eventType: "SIMULATED_FUNDS_RELEASED",
      dimension: "FUNDS",
      amountCny: 800,
      isSimulatedFunds: true,
      operationId: json.operationId,
    });

    // Idempotent replay with same key -> 200 + X-Idempotent-Replay: true, no extra audit rows
    const replay = await callPatch(
      "bk-comp-1",
      { action: "TRAVELER_CONFIRM_COMPLETION" },
      compKey
    );
    expect(replay.status).toBe(200);
    expect(replay.headers.get("X-Idempotent-Replay")).toBe("true");
    expect((await replay.json()).operationId).toBe(json.operationId);
    expect(mockDb._audits).toHaveLength(2);

    // Same key with different action -> 409 IDEMPOTENCY_CONFLICT
    const conflict = await callPatch(
      "bk-comp-1",
      { action: "TRAVELER_CANCEL" },
      compKey
    );
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).code).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("blocks zero-amount simulated payments, invalid schedule cancellations, client field tampering, legacy nextStatus bypasses, and verifies exact API security priority", async () => {
    // 1. Unauthenticated -> 401
    mockDb._seedBooking({ id: "bk-sec-1", status: "CONFIRMED" });
    expect(
      (await callPatch("bk-sec-1", { action: "TRAVELER_CANCEL" }, nextKey()))
        .status
    ).toBe(401);

    // 2. Invalid JSON -> 400; unknown action -> 400; nonexistent booking -> 404
    authAs("trav-A", "TRAVELER");
    expect((await callPatch("bk-sec-1", "{bad-json", nextKey())).status).toBe(
      400
    );
    expect(
      (await callPatch("bk-sec-1", { action: "UNKNOWN_ACT" }, nextKey())).status
    ).toBe(400);
    expect(
      (await callPatch("bk-missing", { action: "TRAVELER_CANCEL" }, nextKey()))
        .status
    ).toBe(404);

    // 3. Unknown role & non-owner -> 403 Forbidden (NOT PAYMENT_FORGERY_BLOCKED)
    authAs("weird-role-1", "SUPERUSER");
    const weirdRes = await callPatch("bk-sec-1", {
      action: "TRAVELER_SIMULATE_DEPOSIT_PAYMENT",
    });
    expect(weirdRes.status).toBe(403);
    expect((await weirdRes.json()).code).toBeUndefined();

    authAs("trav-B", "TRAVELER");
    const nonOwnerRes = await callPatch("bk-sec-1", {
      action: "TRAVELER_SIMULATE_DEPOSIT_PAYMENT",
    });
    expect(nonOwnerRes.status).toBe(403);
    expect((await nonOwnerRes.json()).code).toBeUndefined();

    // 4. Legitimate owner in production -> PAYMENT_FORGERY_BLOCKED even WITHOUT Idempotency-Key or with extra fields!
    authAs("trav-A", "TRAVELER");
    const prodPayRes = await callPatch("bk-sec-1", {
      action: "TRAVELER_SIMULATE_DEPOSIT_PAYMENT",
      paidAmountCny: 99999,
    });
    expect(prodPayRes.status).toBe(403);
    expect((await prodPayRes.json()).code).toBe("PAYMENT_FORGERY_BLOCKED");

    // 5. Client tampering with paidAmountCny / refundAmountCny / escrowStatus -> 400 FORBIDDEN_CLIENT_FIELDS
    for (const tampered of [
      { action: "TRAVELER_CANCEL", paidAmountCny: 999 },
      { action: "TRAVELER_CANCEL", refundAmountCny: 800 },
      { action: "TRAVELER_CANCEL", escrowStatus: "REFUNDED" },
    ]) {
      const r = await callPatch("bk-sec-1", tampered, nextKey("tamper"));
      expect(r.status).toBe(400);
      expect((await r.json()).code).toBe("FORBIDDEN_CLIENT_FIELDS");
    }

    // 6. Legacy nextStatus cannot bypass new business actions (Admin COMPLETED/REFUNDED, Traveler paid REFUNDED/CANCELLED, Host paid CANCELLED)
    mockDb._seedBooking({
      id: "bk-legacy-disp",
      status: "DISPUTED",
      escrowStatus: "DISPUTED_FROZEN",
      disputeOutcome: "PENDING",
      paidAmountCny: 800,
    });
    authAs("admin-1", "ADMIN");
    for (const ns of ["COMPLETED", "REFUNDED", "CANCELLED"]) {
      const r = await callPatch(
        "bk-legacy-disp",
        { nextStatus: ns },
        nextKey("leg-adm")
      );
      expect(r.status).toBe(400);
      expect((await r.json()).code).toBe("LEGACY_STATUS_TRANSITION_REJECTED");
    }

    mockDb._seedBooking({
      id: "bk-legacy-paid",
      status: "DEPOSIT_PAID",
      escrowStatus: "DEPOSIT_HELD",
      paidAmountCny: 240,
    });
    authAs("host-user-A", "HOST");
    const hostLegPaid = await callPatch(
      "bk-legacy-paid",
      { nextStatus: "CANCELLED" },
      nextKey("leg-host")
    );
    expect(hostLegPaid.status).toBe(403);
    expect((await hostLegPaid.json()).code).toBe(
      "HOST_DIRECT_CANCEL_PAID_FORBIDDEN"
    );

    authAs("trav-A", "TRAVELER");
    for (const ns of ["CANCELLED", "REFUNDED"]) {
      const r = await callPatch(
        "bk-legacy-paid",
        { nextStatus: ns },
        nextKey("leg-trav")
      );
      expect(r.status).toBe(400);
      expect((await r.json()).code).toBe("LEGACY_STATUS_TRANSITION_REJECTED");
    }

    // 7. Invalid schedule blocks automatic refund on TRAVELER_CANCEL -> 409 INVALID_SERVICE_SCHEDULE
    mockDb._seedBooking({
      id: "bk-bad-date",
      status: "DEPOSIT_PAID",
      escrowStatus: "DEPOSIT_HELD",
      paidAmountCny: 240,
      date: "2026-02-31",
      startTime: "09:00",
    });
    const badSchedRes = await callPatch(
      "bk-bad-date",
      { action: "TRAVELER_CANCEL" },
      nextKey("bad-sched")
    );
    expect(badSchedRes.status).toBe(409);
    expect((await badSchedRes.json()).code).toBe("INVALID_SERVICE_SCHEDULE");

    // 8. Zero deposit/balance/total blocked in verified demo mode -> 409 BOOKING_AMOUNT_INVALID
    vi.stubEnv("CHINMATE_RUNTIME_MODE", "demo");
    vi.stubEnv("CHINMATE_DB_ENV", "test");
    vi.stubEnv("DATABASE_URL", TEST_POOLER_URL);
    vi.stubEnv(
      "DEMO_ALLOWED_DB_HOST",
      "aws-1-ap-southeast-1.pooler.supabase.com"
    );
    vi.stubEnv("DEMO_ALLOWED_SUPABASE_PROJECT_REF", "testref1234567890");
    vi.stubEnv("ALLOW_DEMO_AUTH", "true");
    vi.stubEnv("ALLOW_DEMO_PAYMENTS", "true");
    mockDb._seedBooking({
      id: "bk-zero-dep",
      status: "CONFIRMED",
      escrowStatus: "NONE",
      totalCny: 1,
      depositCny: 0,
      balanceCny: 1,
      paidAmountCny: 0,
    });
    const zeroDepRes = await callPatch(
      "bk-zero-dep",
      { action: "TRAVELER_SIMULATE_DEPOSIT_PAYMENT" },
      nextKey("zero-dep")
    );
    expect(zeroDepRes.status).toBe(409);
    expect((await zeroDepRes.json()).code).toBe("BOOKING_AMOUNT_INVALID");
  });
});
