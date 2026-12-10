import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PG_INT4_MAX } from "@/domain/booking";
import {
  BookingStatusHttpError,
  isUniqueConstraintForOperationIdempotency,
  transitionBookingStatus,
  TransitionResult,
} from "@/lib/booking-status-service";
import { verifyIsolatedIntegrationTestDatabase } from "@/lib/runtime-mode";

/**
 * Batch 2.2 Dedicated Real PostgreSQL Domain & Status Service Integration Test.
 *
 * Exercises `transitionBookingStatus()` directly against a strictly isolated,
 * non-Supabase local PostgreSQL database (`127.0.0.1:55432`) with Batch 2.1
 * migrations (`0001 -> 0002 -> 0003`) applied.
 */
const testDbCheck = verifyIsolatedIntegrationTestDatabase(process.env);
const testDbUrl = testDbCheck.ok
  ? process.env.TEST_POSTGRES_DATABASE_URL!.trim()
  : "";

describe("Batch 2.2: Operation Idempotency Unique-Constraint Matcher", () => {
  it("matches strictly the 3-column (bookingId, actorId, idempotencyKey) constraint and rejects wrong column counts or operationId", () => {
    expect(
      isUniqueConstraintForOperationIdempotency({
        meta: { target: ["bookingId", "actorId", "idempotencyKey"] },
      })
    ).toBe(true);
    expect(
      isUniqueConstraintForOperationIdempotency({
        meta: {
          target:
            "BookingOperationIdempotency_bookingId_actorId_idempotencyKe_key",
        },
      })
    ).toBe(true);
    expect(
      isUniqueConstraintForOperationIdempotency({
        meta: {
          target:
            "bookingoperationidempotency_bookingid_actorid_idempotencyke_key",
        },
      })
    ).toBe(true);
    expect(
      isUniqueConstraintForOperationIdempotency({
        meta: {
          target:
            "BookingOperationIdempotency_bookingId_actorId_idempotencyKey_key",
        },
      })
    ).toBe(true);
    // Wrong column count (2 or 4 columns) MUST be rejected
    expect(
      isUniqueConstraintForOperationIdempotency({
        meta: { target: ["bookingId", "idempotencyKey"] },
      })
    ).toBe(false);
    expect(
      isUniqueConstraintForOperationIdempotency({
        meta: { target: ["bookingId", "actorId", "idempotencyKey", "action"] },
      })
    ).toBe(false);
    // Duplicate column name trick (length 3, unique size 2) MUST be rejected
    expect(
      isUniqueConstraintForOperationIdempotency({
        meta: { target: ["bookingId", "bookingId", "idempotencyKey"] },
      })
    ).toBe(false);
    // operationId unique constraint MUST NOT be misclassified
    expect(
      isUniqueConstraintForOperationIdempotency({
        meta: { target: ["operationId"] },
      })
    ).toBe(false);
    expect(
      isUniqueConstraintForOperationIdempotency({
        meta: { target: "BookingOperationIdempotency_operationId_key" },
      })
    ).toBe(false);
  });
});

describe("Batch 2.2: Service-Layer Admin Full-Payment Precondition Guard (Mock DB)", () => {
  function createMockDbForRow(bookingRow: Record<string, unknown>) {
    const updateSpy = vi.fn();
    const opIdemCreateSpy = vi.fn();
    const auditCreateSpy = vi.fn();

    const mockTx = {
      $queryRaw: vi.fn(async () => [{ id: String(bookingRow.id) }]),
      bookingOperationIdempotency: {
        findUnique: vi.fn(async () => null),
        create: opIdemCreateSpy,
      },
      bookingRequest: {
        findUnique: vi.fn(async () => bookingRow),
        update: updateSpy,
      },
      bookingAuditEvent: {
        create: auditCreateSpy,
      },
    };

    const mockDb = {
      $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
        cb(mockTx)
      ),
    } as unknown as PrismaClient;

    return { mockDb, updateSpy, opIdemCreateSpy, auditCreateSpy };
  }

  it("rejects ADMIN_RESOLVE_DISPUTE when paidAmountCny (560) !== totalCny (800) with 409 BOOKING_STATE_INCONSISTENT and zero writes", async () => {
    const { mockDb, updateSpy, opIdemCreateSpy, auditCreateSpy } =
      createMockDbForRow({
        id: "bk-mock-disp-partial-paid",
        bookingCode: "CM-MOCK-DISP-1",
        travelerId: "trav-1",
        hostId: "host-1",
        date: "2026-12-09",
        startTime: "09:00",
        totalCny: 800,
        depositCny: 240,
        balanceCny: 560,
        paidAmountCny: 560,
        paidAmountBackfillUncertain: false,
        status: "DISPUTED",
        escrowStatus: "DISPUTED_FROZEN",
        disputeOutcome: "PENDING",
        refundAmountCny: 0,
        cancelRequestStatus: "NONE",
        settledBy: null,
        settledAt: null,
        settlementNote: "",
        host: { userId: "host-user-1", city: { slug: "shanghai" } },
      });

    await expect(
      transitionBookingStatus(mockDb, {
        bookingId: "bk-mock-disp-partial-paid",
        actor: { id: "admin-1", role: "ADMIN" },
        action: "ADMIN_RESOLVE_DISPUTE",
        idempotencyKey: "mock-admin-disp-key-0001",
        payload: {
          refundPercent: 50,
          resolutionNote: "Should fail full-payment precondition",
        },
        now: new Date("2026-12-10T09:00:00+08:00"),
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "BOOKING_STATE_INCONSISTENT",
    });

    expect(updateSpy).not.toHaveBeenCalled();
    expect(opIdemCreateSpy).not.toHaveBeenCalled();
    expect(auditCreateSpy).not.toHaveBeenCalled();
  });

  it("rejects ADMIN_CONFIRM_SETTLEMENT on dispute pending-settlement rows when paidAmountCny (560) !== totalCny (800) with zero writes", async () => {
    const scenarios = [
      {
        label: "combo1 REJECTED_0_PERCENT + PENDING_SETTLEMENT",
        row: {
          id: "bk-mock-settle-c1",
          bookingCode: "CM-MOCK-SET-1",
          travelerId: "trav-1",
          hostId: "host-1",
          date: "2026-12-09",
          startTime: "09:00",
          totalCny: 800,
          depositCny: 240,
          balanceCny: 560,
          paidAmountCny: 560,
          paidAmountBackfillUncertain: false,
          status: "DISPUTE_RESOLVED",
          escrowStatus: "PENDING_SETTLEMENT",
          disputeOutcome: "REJECTED_0_PERCENT",
          refundAmountCny: 0,
          cancelRequestStatus: "NONE",
          settledBy: null,
          settledAt: null,
          settlementNote: "",
          host: { userId: "host-user-1", city: { slug: "shanghai" } },
        },
      },
      {
        label: "combo2 PARTIAL_REFUND + PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
        row: {
          id: "bk-mock-settle-c2",
          bookingCode: "CM-MOCK-SET-2",
          travelerId: "trav-1",
          hostId: "host-1",
          date: "2026-12-09",
          startTime: "09:00",
          totalCny: 800,
          depositCny: 240,
          balanceCny: 560,
          paidAmountCny: 560,
          paidAmountBackfillUncertain: false,
          status: "DISPUTE_RESOLVED",
          escrowStatus: "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
          disputeOutcome: "PARTIAL_REFUND",
          refundAmountCny: 200,
          cancelRequestStatus: "NONE",
          settledBy: null,
          settledAt: null,
          settlementNote: "",
          host: { userId: "host-user-1", city: { slug: "shanghai" } },
        },
      },
    ];

    for (const sc of scenarios) {
      const { mockDb, updateSpy, opIdemCreateSpy, auditCreateSpy } =
        createMockDbForRow(sc.row);

      await expect(
        transitionBookingStatus(mockDb, {
          bookingId: sc.row.id,
          actor: { id: "admin-1", role: "ADMIN" },
          action: "ADMIN_CONFIRM_SETTLEMENT",
          idempotencyKey: `mock-admin-settle-${sc.row.id}`,
          payload: { settlementNote: "Should fail full-payment precondition" },
          now: new Date("2026-12-10T09:00:00+08:00"),
        }),
        sc.label
      ).rejects.toMatchObject({
        status: 409,
        code: "SETTLEMENT_NOT_ELIGIBLE",
      });

      expect(updateSpy, `${sc.label} update`).not.toHaveBeenCalled();
      expect(opIdemCreateSpy, `${sc.label} opIdem`).not.toHaveBeenCalled();
      expect(auditCreateSpy, `${sc.label} audit`).not.toHaveBeenCalled();
    }
  });
});

describe.skipIf(!testDbCheck.ok)(
  "Batch 2.2: Real PostgreSQL Refund Domain & Transactional Status Service",
  () => {
    const pg = new PrismaClient({
      datasources: { db: { url: testDbUrl } },
    });

    const runTag = crypto.randomBytes(4).toString("hex");
    const FIXED_NOW = new Date("2026-12-10T09:00:00+08:00");
    let cityId = "";
    let hostId = "";
    let hostUserId = "";
    let travelerId = "";
    let otherTravelerId = "";
    let adminId = "";

    beforeAll(async () => {
      const city = await pg.city.create({
        data: {
          slug: `b22-city-${runTag}`,
          region: "East",
          nameEn: "Shanghai B22",
          nameZh: "上海测试",
          summaryEn: "Batch 2.2 PG test",
          summaryZh: "Batch 2.2 测试",
          highlightsEn: "[]",
          highlightsZh: "[]",
          heroImage: "/images/cities/shanghai.svg",
        },
      });
      cityId = city.id;

      const [uHost, uTrav, uOther, uAdmin] = await Promise.all([
        pg.user.create({
          data: {
            email: `b22-host-${runTag}@example.com`,
            passwordHash: "hash",
            preferredName: "B22 Host",
            role: "HOST",
          },
        }),
        pg.user.create({
          data: {
            email: `b22-trav-${runTag}@example.com`,
            passwordHash: "hash",
            preferredName: "B22 Traveler",
            role: "TRAVELER",
          },
        }),
        pg.user.create({
          data: {
            email: `b22-other-${runTag}@example.com`,
            passwordHash: "hash",
            preferredName: "B22 Other",
            role: "TRAVELER",
          },
        }),
        pg.user.create({
          data: {
            email: `b22-admin-${runTag}@example.com`,
            passwordHash: "hash",
            preferredName: "B22 Admin",
            role: "ADMIN",
          },
        }),
      ]);
      hostUserId = uHost.id;
      travelerId = uTrav.id;
      otherTravelerId = uOther.id;
      adminId = uAdmin.id;

      const host = await pg.hostProfile.create({
        data: {
          userId: hostUserId,
          cityId,
          displayName: "B22 Host Profile",
          taglineEn: "Test",
          taglineZh: "测试",
          bioEn: "Test",
          bioZh: "测试",
          gender: "WOMAN",
          languagesJson: '["English"]',
          specialtiesJson: '["city-walk"]',
          hourlyRateCny: 200,
          minHours: 3,
          maxHours: 8,
          maxGuests: 4,
          availabilitySlotsJson: '["09:00","13:30"]',
          avatarUrl: "/images/hosts/host-1.svg",
          galleryJson: "[]",
          status: "APPROVED",
        },
      });
      hostId = host.id;
    });

    afterAll(async () => {
      await pg.$disconnect();
    });

    async function createBookingFixture(
      suffix: string,
      overrides: Record<string, unknown> = {}
    ) {
      return pg.bookingRequest.create({
        data: {
          bookingCode: `CM-B22-${runTag.slice(0, 4)}-${suffix}`,
          travelerId,
          hostId,
          idempotencyKey: `b22-create-${runTag}-${suffix}`,
          date: "2026-12-13",
          startTime: "09:00",
          durationHours: 4,
          guests: 2,
          totalCny: 800,
          depositCny: 240,
          balanceCny: 560,
          paidAmountCny: 0,
          status: "SUBMITTED",
          escrowStatus: "NONE",
          ...overrides,
        } as never,
      });
    }

    it("handles unpaid TRAVELER_CANCEL cleanly with zero refund and FULFILLMENT audit", async () => {
      const bk = await createBookingFixture("UNP1", {
        status: "CONFIRMED",
        escrowStatus: "NONE",
        paidAmountCny: 0,
      });

      const res = await transitionBookingStatus(pg, {
        bookingId: bk.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_CANCEL",
        idempotencyKey: `b22-unp-cancel-${runTag}`,
        now: FIXED_NOW,
      });

      expect(res.status).toBe(200);
      expect(res.replayed).toBe(false);
      expect(res.body.booking.status).toBe("CANCELLED");
      expect(res.body.booking.escrowStatus).toBe("NONE");
      expect(res.body.booking.refundAmountCny).toBe(0);
      expect(res.body.fundsNotice).toMatchObject({
        isSimulated: true,
        paidAmountCny: 0,
        refundAmountCny: 0,
        remainingAmountCny: 0,
      });
      expect(res.body.auditEvents).toHaveLength(1);
      expect(res.body.auditEvents[0]).toMatchObject({
        eventType: "TRAVELER_CANCELLED",
        dimension: "FULFILLMENT",
      });
    });

    it("refunds 100% deposit at exact 72h00m00s and keeps deposit (refund=0 + FUNDS audit) at 71h59m59s for DEPOSIT_PAID", async () => {
      // Case A: Exact 72h00m00s -> full deposit refund
      const bk72 = await createBookingFixture("DP72", {
        date: "2026-12-13",
        startTime: "09:00",
        status: "DEPOSIT_PAID",
        escrowStatus: "DEPOSIT_HELD",
        paidAmountCny: 240,
      });

      const res72 = await transitionBookingStatus(pg, {
        bookingId: bk72.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_CANCEL",
        idempotencyKey: `b22-dp72-${runTag}`,
        now: FIXED_NOW,
      });

      expect(res72.body.booking.status).toBe("CANCELLED");
      expect(res72.body.booking.escrowStatus).toBe("REFUNDED");
      expect(res72.body.booking.refundAmountCny).toBe(240);
      expect(res72.body.cancelPolicy?.ruleCode).toBe("BR-05-FULL_DEPOSIT");
      expect(res72.body.auditEvents.map((e) => e.eventType)).toEqual([
        "TRAVELER_CANCELLED",
        "SIMULATED_REFUND_RECORDED",
      ]);

      // Case B: 71h59m59s -> refund MUST stay 0 (never fallback to deposit), escrow -> PENDING_SETTLEMENT + FUNDS audit
      const bkShort = await createBookingFixture("DP71", {
        date: "2026-12-13",
        startTime: "09:00",
        status: "DEPOSIT_PAID",
        escrowStatus: "DEPOSIT_HELD",
        paidAmountCny: 240,
      });

      const resShort = await transitionBookingStatus(pg, {
        bookingId: bkShort.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_CANCEL",
        idempotencyKey: `b22-dp71-${runTag}`,
        now: new Date(FIXED_NOW.getTime() + 1000),
      });

      expect(resShort.body.booking.status).toBe("CANCELLED");
      expect(resShort.body.booking.escrowStatus).toBe("PENDING_SETTLEMENT");
      expect(resShort.body.booking.refundAmountCny).toBe(0);
      expect(resShort.body.fundsNotice).toMatchObject({
        isSimulated: true,
        paidAmountCny: 240,
        refundAmountCny: 0,
        remainingAmountCny: 240,
      });
      expect(resShort.body.auditEvents.map((e) => e.eventType)).toEqual([
        "TRAVELER_CANCELLED",
        "SIMULATED_FUNDS_HELD_FOR_SETTLEMENT",
      ]);
      expect(resShort.body.auditEvents[1]).toMatchObject({
        dimension: "FUNDS",
        fromValue: "DEPOSIT_HELD",
        toValue: "PENDING_SETTLEMENT",
        amountCny: 240,
        isSimulatedFunds: true,
      });

      // Subsequent Admin independent settlement releases deposit without mutating status=CANCELLED
      const settled = await transitionBookingStatus(pg, {
        bookingId: bkShort.id,
        actor: { id: adminId, role: "ADMIN" },
        action: "ADMIN_CONFIRM_SETTLEMENT",
        idempotencyKey: `b22-dp71-settle-${runTag}`,
        payload: { settlementNote: "Release retained deposit compensation to Host" },
        now: new Date(FIXED_NOW.getTime() + 2000),
      });
      expect(settled.body.booking.status).toBe("CANCELLED");
      expect(settled.body.booking.escrowStatus).toBe("RELEASED_TO_HOST");
      expect(settled.body.booking.settledBy).toBe(adminId);
    });

    it("applies full refund at >=72h and Q1-B (refund balanceCny, keep depositCny) at <72h for BALANCE_PAID", async () => {
      const bkFull = await createBookingFixture("BP72", {
        date: "2026-12-13",
        startTime: "09:00",
        status: "BALANCE_PAID",
        escrowStatus: "FULL_HELD",
        paidAmountCny: 800,
      });

      const resFull = await transitionBookingStatus(pg, {
        bookingId: bkFull.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_CANCEL",
        idempotencyKey: `b22-bp72-${runTag}`,
        now: FIXED_NOW,
      });
      expect(resFull.body.booking.status).toBe("CANCELLED");
      expect(resFull.body.booking.escrowStatus).toBe("REFUNDED");
      expect(resFull.body.booking.refundAmountCny).toBe(800);

      // Q1-B: BALANCE_PAID < 72h -> refund balanceCny (560), retain depositCny (240)
      const bkQ1B = await createBookingFixture("BP71", {
        date: "2026-12-13",
        startTime: "09:00",
        status: "BALANCE_PAID",
        escrowStatus: "FULL_HELD",
        paidAmountCny: 800,
      });

      const resQ1B = await transitionBookingStatus(pg, {
        bookingId: bkQ1B.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_CANCEL",
        idempotencyKey: `b22-bp71-${runTag}`,
        now: new Date(FIXED_NOW.getTime() + 1000),
      });
      expect(resQ1B.body.booking.status).toBe("CANCELLED");
      expect(resQ1B.body.booking.escrowStatus).toBe(
        "PARTIALLY_REFUNDED_PENDING_SETTLEMENT"
      );
      expect(resQ1B.body.booking.refundAmountCny).toBe(560);
      expect(resQ1B.body.fundsNotice).toMatchObject({
        isSimulated: true,
        paidAmountCny: 800,
        refundAmountCny: 560,
        remainingAmountCny: 240,
      });

      // Admin independent settlement releases retained 240 deposit while keeping status=CANCELLED
      const settledQ1B = await transitionBookingStatus(pg, {
        bookingId: bkQ1B.id,
        actor: { id: adminId, role: "ADMIN" },
        action: "ADMIN_CONFIRM_SETTLEMENT",
        idempotencyKey: `b22-bp71-settle-${runTag}`,
        payload: { settlementNote: "Release retained 240 CNY deposit after Q1-B cancel" },
        now: new Date(FIXED_NOW.getTime() + 2000),
      });
      expect(settledQ1B.body.booking.status).toBe("CANCELLED");
      expect(settledQ1B.body.booking.escrowStatus).toBe("RELEASED_TO_HOST");
      expect(settledQ1B.body.auditEvents[0]).toMatchObject({
        eventType: "SIMULATED_SETTLEMENT_CONFIRMED",
        amountCny: 240,
      });
    });

    it("blocks paid TRAVELER_CANCEL when service already started (diffMs <= 0) and when paidAmountBackfillUncertain=true with zero leftover idempotency/audit rows", async () => {
      // 1. Service already started (diffMs = 0)
      const bkStarted = await createBookingFixture("STRT", {
        date: "2026-12-10",
        startTime: "09:00",
        status: "BALANCE_PAID",
        escrowStatus: "FULL_HELD",
        paidAmountCny: 800,
      });

      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkStarted.id,
          actor: { id: travelerId, role: "TRAVELER" },
          action: "TRAVELER_CANCEL",
          idempotencyKey: `b22-started-${runTag}`,
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({
        status: 409,
        code: "SERVICE_ALREADY_STARTED",
      });

      const startedOps = await pg.bookingOperationIdempotency.count({
        where: { bookingId: bkStarted.id },
      });
      const startedAudits = await pg.bookingAuditEvent.count({
        where: { bookingId: bkStarted.id },
      });
      expect(startedOps).toBe(0);
      expect(startedAudits).toBe(0);

      // 2. Historical uncertain paid amount
      const bkUnc = await createBookingFixture("UNC1", {
        date: "2026-12-20",
        startTime: "09:00",
        status: "BALANCE_PAID",
        escrowStatus: "FULL_HELD",
        paidAmountCny: 0,
        paidAmountBackfillUncertain: true,
      });

      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkUnc.id,
          actor: { id: travelerId, role: "TRAVELER" },
          action: "TRAVELER_CANCEL",
          idempotencyKey: `b22-unc-${runTag}`,
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({
        status: 409,
        code: "HISTORICAL_PAYMENT_RECONCILIATION_REQUIRED",
      });

      const uncOps = await pg.bookingOperationIdempotency.count({
        where: { bookingId: bkUnc.id },
      });
      const uncAudits = await pg.bookingAuditEvent.count({
        where: { bookingId: bkUnc.id },
      });
      expect(uncOps).toBe(0);
      expect(uncAudits).toBe(0);

      // 3. Cross-traveler ownership defense-in-depth inside transaction
      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkStarted.id,
          actor: { id: otherTravelerId, role: "TRAVELER" },
          action: "TRAVELER_CANCEL",
          idempotencyKey: `b22-other-${runTag}`,
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    });

    it("guarantees byte-identical idempotent replay (including auditEvent id/createdAt), rejects same-key different-action with 409, and serializes concurrent TRAVELER_CANCEL vs ADMIN_APPROVE_HOST_CANCEL", async () => {
      // 1. Sequential + concurrent idempotency replay parity
      const bkIdem = await createBookingFixture("IDEM", {
        date: "2026-12-13",
        startTime: "09:00",
        status: "BALANCE_PAID",
        escrowStatus: "FULL_HELD",
        paidAmountCny: 800,
      });

      const sharedKey = `b22-idem-key-${runTag}`;
      const [c1, c2] = await Promise.all([
        transitionBookingStatus(pg, {
          bookingId: bkIdem.id,
          actor: { id: travelerId, role: "TRAVELER" },
          action: "TRAVELER_CANCEL",
          idempotencyKey: sharedKey,
          now: FIXED_NOW,
        }),
        transitionBookingStatus(pg, {
          bookingId: bkIdem.id,
          actor: { id: travelerId, role: "TRAVELER" },
          action: "TRAVELER_CANCEL",
          idempotencyKey: sharedKey,
          now: FIXED_NOW,
        }),
      ]);

      expect([c1.replayed, c2.replayed].sort()).toEqual([false, true]);
      expect(c1.replayed).toBe(c1.body.replayed);
      expect(c2.replayed).toBe(c2.body.replayed);
      const firstRes = c1.replayed ? c2 : c1;
      const replayRes = c1.replayed ? c1 : c2;
      expect(firstRes.replayed).toBe(false);
      expect(firstRes.body.replayed).toBe(false);
      expect(replayRes.replayed).toBe(true);
      expect(replayRes.body.replayed).toBe(true);
      expect(firstRes.body.operationId).toBe(replayRes.body.operationId);
      // Initial response and replayed response MUST be byte-identical apart from `replayed`
      expect({ ...firstRes.body, replayed: true }).toEqual(replayRes.body);
      expect(firstRes.body.auditEvents[0].id).toMatch(/^evt_/);
      expect(typeof firstRes.body.auditEvents[0].createdAt).toBe("string");

      const storedOpCount = await pg.bookingOperationIdempotency.count({
        where: { bookingId: bkIdem.id },
      });
      expect(storedOpCount).toBe(1);

      // Same key with different action -> 409 IDEMPOTENCY_CONFLICT
      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkIdem.id,
          actor: { id: travelerId, role: "TRAVELER" },
          action: "TRAVELER_CONFIRM_COMPLETION",
          idempotencyKey: sharedKey,
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({ status: 409, code: "IDEMPOTENCY_CONFLICT" });

      // 2. Concurrent TRAVELER_CANCEL (<72h Q1-B: 560) vs ADMIN_APPROVE_HOST_CANCEL (full: 800)
      const bkRace = await createBookingFixture("RACE", {
        date: "2026-12-12",
        startTime: "09:00",
        status: "BALANCE_PAID",
        escrowStatus: "FULL_HELD",
        paidAmountCny: 800,
        cancelRequestStatus: "PENDING",
        cancelRequestReason: "Host sudden emergency",
        cancelRequestedAt: FIXED_NOW,
      });

      const runSafe = async (fn: () => Promise<TransitionResult>) => {
        try {
          const r = await fn();
          return { status: r.status, body: r.body };
        } catch (err) {
          if (err instanceof BookingStatusHttpError) {
            return { status: err.status, code: err.code };
          }
          throw err;
        }
      };

      const [travRes, adminRes] = await Promise.all([
        runSafe(() =>
          transitionBookingStatus(pg, {
            bookingId: bkRace.id,
            actor: { id: travelerId, role: "TRAVELER" },
            action: "TRAVELER_CANCEL",
            idempotencyKey: `b22-race-trav-${runTag}`,
            now: FIXED_NOW,
          })
        ),
        runSafe(() =>
          transitionBookingStatus(pg, {
            bookingId: bkRace.id,
            actor: { id: adminId, role: "ADMIN" },
            action: "ADMIN_APPROVE_HOST_CANCEL",
            idempotencyKey: `b22-race-adm-${runTag}`,
            payload: { reviewNote: "Approved under race test" },
            now: FIXED_NOW,
          })
        ),
      ]);

      expect([travRes.status, adminRes.status].sort()).toEqual([200, 409]);

      const finalRace = await pg.bookingRequest.findUniqueOrThrow({
        where: { id: bkRace.id },
      });
      const raceAudits = await pg.bookingAuditEvent.findMany({
        where: { bookingId: bkRace.id },
        orderBy: { createdAt: "asc" },
      });
      expect(finalRace.status).toBe("CANCELLED");

      if (adminRes.status === 200) {
        // Admin approval won: full 800 CNY simulated refund + APPROVED + 3-dim audit
        expect(travRes.status).toBe(409);
        expect(finalRace.cancelRequestStatus).toBe("APPROVED");
        expect(finalRace.escrowStatus).toBe("REFUNDED");
        expect(finalRace.refundAmountCny).toBe(800);
        expect(raceAudits.map((a) => a.dimension).sort()).toEqual([
          "CANCEL_REQUEST",
          "FULFILLMENT",
          "FUNDS",
        ]);
        const fundsAudit = raceAudits.find((a) => a.dimension === "FUNDS");
        expect(fundsAudit).toMatchObject({
          eventType: "SIMULATED_REFUND_RECORDED",
          toValue: "REFUNDED",
          amountCny: 800,
          isSimulatedFunds: true,
        });
      } else {
        // Traveler Q1-B (<72h) won: 560 CNY balance refund + SUPERSEDED + 3-dim audit
        expect(travRes.status).toBe(200);
        expect(adminRes.status).toBe(409);
        expect(finalRace.cancelRequestStatus).toBe("SUPERSEDED");
        expect(finalRace.escrowStatus).toBe("PARTIALLY_REFUNDED_PENDING_SETTLEMENT");
        expect(finalRace.refundAmountCny).toBe(560);
        expect(raceAudits.map((a) => a.dimension).sort()).toEqual([
          "CANCEL_REQUEST",
          "FULFILLMENT",
          "FUNDS",
        ]);
        const fundsAudit = raceAudits.find((a) => a.dimension === "FUNDS");
        expect(fundsAudit).toMatchObject({
          eventType: "SIMULATED_REFUND_RECORDED",
          toValue: "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
          amountCny: 560,
          isSimulatedFunds: true,
        });
      }

      // 3. Deterministic SUPERSEDED test: Traveler cancels when Host cancel request is PENDING
      const bkSup = await createBookingFixture("SUP1", {
        date: "2026-12-13",
        startTime: "09:00",
        status: "DEPOSIT_PAID",
        escrowStatus: "DEPOSIT_HELD",
        paidAmountCny: 240,
        cancelRequestStatus: "PENDING",
        cancelRequestReason: "Host scheduling issue",
        cancelRequestedAt: FIXED_NOW,
      });

      const supRes = await transitionBookingStatus(pg, {
        bookingId: bkSup.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_CANCEL",
        idempotencyKey: `b22-sup-${runTag}`,
        now: FIXED_NOW,
      });
      expect(supRes.body.booking.status).toBe("CANCELLED");
      expect(supRes.body.booking.cancelRequestStatus).toBe("SUPERSEDED");
      expect(supRes.body.auditEvents.map((e) => e.eventType)).toEqual([
        "TRAVELER_CANCELLED",
        "SIMULATED_REFUND_RECORDED",
        "HOST_CANCEL_REQUEST_SUPERSEDED",
      ]);
    });

    it("records full multidimensional audit events for payments, dispute open, and all 3 dispute rulings (0%/partial/100%) + settlement", async () => {
      // 1. Simulated deposit + balance payments emit BOTH FULFILLMENT and FUNDS audit events
      const bkPay = await createBookingFixture("PAY1", {
        date: "2026-12-18",
        startTime: "09:00",
        status: "CONFIRMED",
        escrowStatus: "NONE",
        paidAmountCny: 0,
      });

      const depRes = await transitionBookingStatus(pg, {
        bookingId: bkPay.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_SIMULATE_DEPOSIT_PAYMENT",
        idempotencyKey: `b22-pay-dep-${runTag}`,
        now: FIXED_NOW,
      });
      expect(depRes.body.booking.status).toBe("DEPOSIT_PAID");
      expect(depRes.body.booking.escrowStatus).toBe("DEPOSIT_HELD");
      expect(depRes.body.booking.paidAmountCny).toBe(240);
      expect(depRes.body.auditEvents.map((e) => `${e.dimension}:${e.eventType}`)).toEqual([
        "FULFILLMENT:SIMULATED_DEPOSIT_PAID",
        "FUNDS:SIMULATED_PAYMENT_RECORDED",
      ]);

      const balRes = await transitionBookingStatus(pg, {
        bookingId: bkPay.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_SIMULATE_BALANCE_PAYMENT",
        idempotencyKey: `b22-pay-bal-${runTag}`,
        now: FIXED_NOW,
      });
      expect(balRes.body.booking.status).toBe("BALANCE_PAID");
      expect(balRes.body.booking.escrowStatus).toBe("FULL_HELD");
      expect(balRes.body.booking.paidAmountCny).toBe(800);
      expect(balRes.body.auditEvents.map((e) => `${e.dimension}:${e.eventType}`)).toEqual([
        "FULFILLMENT:SIMULATED_BALANCE_PAID",
        "FUNDS:SIMULATED_PAYMENT_RECORDED",
      ]);

      // 2. TRAVELER_OPEN_DISPUTE emits FULFILLMENT + DISPUTE + FUNDS audit events
      const openDisp = await transitionBookingStatus(pg, {
        bookingId: bkPay.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_OPEN_DISPUTE",
        idempotencyKey: `b22-open-disp-${runTag}`,
        payload: { disputeReason: "Host ended tour 1 hour early" },
        now: FIXED_NOW,
      });
      expect(openDisp.body.booking.status).toBe("DISPUTED");
      expect(openDisp.body.booking.escrowStatus).toBe("DISPUTED_FROZEN");
      expect(openDisp.body.booking.disputeOutcome).toBe("PENDING");
      expect(openDisp.body.auditEvents.map((e) => `${e.dimension}:${e.eventType}`)).toEqual([
        "FULFILLMENT:DISPUTE_FULFILLMENT_FROZEN",
        "DISPUTE:DISPUTE_OPENED",
        "FUNDS:SIMULATED_FUNDS_FROZEN",
      ]);
      expect(openDisp.body.auditEvents[2]).toMatchObject({
        amountCny: 800,
        isSimulatedFunds: true,
      });

      // 3. ADMIN_RESOLVE_DISPUTE (0%) emits FULFILLMENT + DISPUTE + FUNDS (HELD_FOR_SETTLEMENT)
      const ruled0 = await transitionBookingStatus(pg, {
        bookingId: bkPay.id,
        actor: { id: adminId, role: "ADMIN" },
        action: "ADMIN_RESOLVE_DISPUTE",
        idempotencyKey: `b22-disp-rule0-${runTag}`,
        payload: { refundPercent: 0, resolutionNote: "Verified service delivered" },
        now: FIXED_NOW,
      });
      expect(ruled0.body.booking.status).toBe("DISPUTE_RESOLVED");
      expect(ruled0.body.booking.disputeOutcome).toBe("REJECTED_0_PERCENT");
      expect(ruled0.body.booking.escrowStatus).toBe("PENDING_SETTLEMENT");
      expect(ruled0.body.auditEvents.map((e) => `${e.dimension}:${e.eventType}`)).toEqual([
        "FULFILLMENT:DISPUTE_FULFILLMENT_RESOLVED",
        "DISPUTE:DISPUTE_RESOLVED",
        "FUNDS:SIMULATED_FUNDS_HELD_FOR_SETTLEMENT",
      ]);

      const settled0 = await transitionBookingStatus(pg, {
        bookingId: bkPay.id,
        actor: { id: adminId, role: "ADMIN" },
        action: "ADMIN_CONFIRM_SETTLEMENT",
        idempotencyKey: `b22-disp-settle0-${runTag}`,
        payload: { settlementNote: "Settled after 0% dispute ruling" },
        now: FIXED_NOW,
      });
      expect(settled0.body.booking.status).toBe("DISPUTE_RESOLVED");
      expect(settled0.body.booking.escrowStatus).toBe("RELEASED_TO_HOST");
      expect(settled0.body.booking.settledBy).toBe(adminId);

      // 4. ADMIN_RESOLVE_DISPUTE (50% partial) + 100% full refund both emit all 3 dimensions
      const bkPart = await createBookingFixture("DP50", {
        date: "2026-12-09",
        startTime: "09:00",
        status: "DISPUTED",
        escrowStatus: "DISPUTED_FROZEN",
        disputeOutcome: "PENDING",
        paidAmountCny: 800,
      });
      const ruled50 = await transitionBookingStatus(pg, {
        bookingId: bkPart.id,
        actor: { id: adminId, role: "ADMIN" },
        action: "ADMIN_RESOLVE_DISPUTE",
        idempotencyKey: `b22-disp-rule50-${runTag}`,
        payload: { refundPercent: 50, resolutionNote: "50% partial refund agreed" },
        now: FIXED_NOW,
      });
      expect(ruled50.body.booking.refundAmountCny).toBe(400);
      expect(ruled50.body.auditEvents.map((e) => `${e.dimension}:${e.eventType}`)).toEqual([
        "FULFILLMENT:DISPUTE_FULFILLMENT_RESOLVED",
        "DISPUTE:DISPUTE_RESOLVED",
        "FUNDS:SIMULATED_REFUND_RECORDED",
      ]);

      const bkFull = await createBookingFixture("DP100", {
        date: "2026-12-09",
        startTime: "09:00",
        status: "DISPUTED",
        escrowStatus: "DISPUTED_FROZEN",
        disputeOutcome: "PENDING",
        paidAmountCny: 800,
      });
      const ruled100 = await transitionBookingStatus(pg, {
        bookingId: bkFull.id,
        actor: { id: adminId, role: "ADMIN" },
        action: "ADMIN_RESOLVE_DISPUTE",
        idempotencyKey: `b22-disp-rule100-${runTag}`,
        payload: { refundPercent: 100, resolutionNote: "Full refund due to no-show" },
        now: FIXED_NOW,
      });
      expect(ruled100.body.booking.refundAmountCny).toBe(800);
      expect(ruled100.body.booking.escrowStatus).toBe("REFUNDED");
      expect(ruled100.body.auditEvents.map((e) => `${e.dimension}:${e.eventType}`)).toEqual([
        "FULFILLMENT:DISPUTE_FULFILLMENT_RESOLVED",
        "DISPUTE:DISPUTE_RESOLVED",
        "FUNDS:SIMULATED_REFUND_RECORDED",
      ]);

      // 5. Traveler completion writes 2 independent audit events & keeps settledBy/settledAt NULL
      const bkComp = await createBookingFixture("COMP", {
        date: "2026-12-09",
        startTime: "09:00",
        status: "BALANCE_PAID",
        escrowStatus: "FULL_HELD",
        paidAmountCny: 800,
      });
      const compRes = await transitionBookingStatus(pg, {
        bookingId: bkComp.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_CONFIRM_COMPLETION",
        idempotencyKey: `b22-comp-${runTag}`,
        now: FIXED_NOW,
      });
      expect(compRes.body.booking.status).toBe("COMPLETED");
      expect(compRes.body.booking.escrowStatus).toBe("RELEASED_TO_HOST");
      expect(compRes.body.booking.settledBy).toBeNull();
      expect(compRes.body.booking.settledAt).toBeNull();
      expect(compRes.body.auditEvents.map((e) => e.eventType)).toEqual([
        "FULFILLMENT_CONFIRMED",
        "SIMULATED_FUNDS_RELEASED",
      ]);
    });

    it("executes full Host cancel approval flow (DEPOSIT_PAID & BALANCE_PAID) with full simulated refund and 3-dimension audit in PostgreSQL", async () => {
      // Case A: DEPOSIT_PAID (240 CNY)
      const bkHostDep = await createBookingFixture("HCD1", {
        date: "2026-12-12",
        startTime: "09:00",
        status: "DEPOSIT_PAID",
        escrowStatus: "DEPOSIT_HELD",
        paidAmountCny: 240,
      });

      const reqDep = await transitionBookingStatus(pg, {
        bookingId: bkHostDep.id,
        actor: { id: hostUserId, role: "HOST" },
        action: "HOST_REQUEST_CANCEL",
        idempotencyKey: `b22-hcd-req-${runTag}`,
        payload: { cancelRequestReason: "Host sudden illness" },
        now: FIXED_NOW,
      });
      expect(reqDep.body.booking.status).toBe("DEPOSIT_PAID");
      expect(reqDep.body.booking.cancelRequestStatus).toBe("PENDING");

      const appDep = await transitionBookingStatus(pg, {
        bookingId: bkHostDep.id,
        actor: { id: adminId, role: "ADMIN" },
        action: "ADMIN_APPROVE_HOST_CANCEL",
        idempotencyKey: `b22-hcd-app-${runTag}`,
        payload: {
          reviewNote: "Verified medical note; full deposit refund",
          reassignmentRequired: true,
        },
        now: FIXED_NOW,
      });
      expect(appDep.body.booking.status).toBe("CANCELLED");
      expect(appDep.body.booking.cancelRequestStatus).toBe("APPROVED");
      expect(appDep.body.booking.escrowStatus).toBe("REFUNDED");
      expect(appDep.body.booking.refundAmountCny).toBe(240);
      expect(appDep.body.booking.reassignmentRequired).toBe(true);
      expect(appDep.body.booking.cancelReviewedBy).toBe(adminId);
      expect(appDep.body.auditEvents.map((e) => `${e.dimension}:${e.eventType}`)).toEqual([
        "FULFILLMENT:HOST_CANCEL_FULFILLMENT_CANCELLED",
        "CANCEL_REQUEST:HOST_CANCEL_APPROVED",
        "FUNDS:SIMULATED_REFUND_RECORDED",
      ]);

      // Case B: BALANCE_PAID (800 CNY)
      const bkHostBal = await createBookingFixture("HCB1", {
        date: "2026-12-12",
        startTime: "09:00",
        status: "BALANCE_PAID",
        escrowStatus: "FULL_HELD",
        paidAmountCny: 800,
      });
      await transitionBookingStatus(pg, {
        bookingId: bkHostBal.id,
        actor: { id: hostUserId, role: "HOST" },
        action: "HOST_REQUEST_CANCEL",
        idempotencyKey: `b22-hcb-req-${runTag}`,
        payload: { cancelRequestReason: "Family emergency" },
        now: FIXED_NOW,
      });
      const appBal = await transitionBookingStatus(pg, {
        bookingId: bkHostBal.id,
        actor: { id: adminId, role: "ADMIN" },
        action: "ADMIN_APPROVE_HOST_CANCEL",
        idempotencyKey: `b22-hcb-app-${runTag}`,
        payload: { reviewNote: "Approved full 800 CNY simulated refund" },
        now: FIXED_NOW,
      });
      expect(appBal.body.booking.status).toBe("CANCELLED");
      expect(appBal.body.booking.cancelRequestStatus).toBe("APPROVED");
      expect(appBal.body.booking.escrowStatus).toBe("REFUNDED");
      expect(appBal.body.booking.refundAmountCny).toBe(800);
      const storedAudits = await pg.bookingAuditEvent.findMany({
        where: { bookingId: bkHostBal.id, operationId: appBal.body.operationId },
      });
      expect(storedAudits).toHaveLength(3);
      expect(storedAudits.find((a) => a.dimension === "FUNDS")).toMatchObject({
        eventType: "SIMULATED_REFUND_RECORDED",
        amountCny: 800,
        toValue: "REFUNDED",
        isSimulatedFunds: true,
      });
    });

    it("rejects Admin illegal amounts and rolls back completely on mid-transaction failure in real PostgreSQL", async () => {
      // 1. Admin illegal partial refund amounts (rounding to 0 or full paid) & out-of-range percent
      const bkSmallDisp = await createBookingFixture("ADM1", {
        date: "2026-12-09",
        startTime: "09:00",
        totalCny: 10,
        depositCny: 3,
        balanceCny: 7,
        paidAmountCny: 10,
        status: "DISPUTED",
        escrowStatus: "DISPUTED_FROZEN",
        disputeOutcome: "PENDING",
      });

      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkSmallDisp.id,
          actor: { id: adminId, role: "ADMIN" },
          action: "ADMIN_RESOLVE_DISPUTE",
          idempotencyKey: `b22-adm-low-${runTag}`,
          payload: { refundPercent: 1, resolutionNote: "1% of 10 rounds to 0" },
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({
        status: 400,
        code: "INVALID_PARTIAL_REFUND_AMOUNT",
      });

      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkSmallDisp.id,
          actor: { id: adminId, role: "ADMIN" },
          action: "ADMIN_RESOLVE_DISPUTE",
          idempotencyKey: `b22-adm-high-${runTag}`,
          payload: { refundPercent: 99, resolutionNote: "99% of 10 rounds to 10" },
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({
        status: 400,
        code: "INVALID_PARTIAL_REFUND_AMOUNT",
      });

      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkSmallDisp.id,
          actor: { id: adminId, role: "ADMIN" },
          action: "ADMIN_RESOLVE_DISPUTE",
          idempotencyKey: `b22-adm-pct-${runTag}`,
          payload: { refundPercent: 101, resolutionNote: "Out of range" },
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({ status: 400, code: "INVALID_REFUND_PERCENT" });

      // 2. Admin historical reconciliation rejects illegal amounts & partial paid on DISPUTED / DISPUTE_RESOLVED+NONE
      const bkRecDisp = await createBookingFixture("RECD", {
        date: "2026-12-09",
        startTime: "09:00",
        status: "DISPUTED",
        escrowStatus: "DISPUTED_FROZEN",
        disputeOutcome: "PENDING",
        paidAmountCny: 0,
        paidAmountBackfillUncertain: true,
      });

      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkRecDisp.id,
          actor: { id: adminId, role: "ADMIN" },
          action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
          idempotencyKey: `b22-rec-neg-${runTag}`,
          payload: { verifiedPaidAmountCny: -1, reconciliationNote: "Invalid negative" },
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({ status: 400, code: "INVALID_VERIFIED_PAID_AMOUNT" });

      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkRecDisp.id,
          actor: { id: adminId, role: "ADMIN" },
          action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
          idempotencyKey: `b22-rec-big-${runTag}`,
          payload: {
            verifiedPaidAmountCny: PG_INT4_MAX + 1,
            reconciliationNote: "Exceeds INT4",
          },
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({ status: 400, code: "INVALID_VERIFIED_PAID_AMOUNT" });

      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkRecDisp.id,
          actor: { id: adminId, role: "ADMIN" },
          action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
          idempotencyKey: `b22-rec-part-${runTag}`,
          payload: {
            verifiedPaidAmountCny: 240,
            reconciliationNote: "Partial paid incompatible with DISPUTED",
          },
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({ status: 409, code: "RECONCILIATION_STATE_CONFLICT" });

      const bkRecDrNone = await createBookingFixture("RDRN", {
        date: "2026-12-09",
        startTime: "09:00",
        status: "DISPUTE_RESOLVED",
        escrowStatus: "PENDING_SETTLEMENT",
        disputeOutcome: "NONE",
        paidAmountCny: 0,
        paidAmountBackfillUncertain: true,
      });

      await expect(
        transitionBookingStatus(pg, {
          bookingId: bkRecDrNone.id,
          actor: { id: adminId, role: "ADMIN" },
          action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
          idempotencyKey: `b22-rec-drn-${runTag}`,
          payload: {
            verifiedPaidAmountCny: 800,
            reconciliationNote: "Historical unknown dispute outcome cannot be auto-cleared",
          },
          now: FIXED_NOW,
        })
      ).rejects.toMatchObject({ status: 409, code: "RECONCILIATION_STATE_CONFLICT" });

      // 3. Mid-transaction failure atomic rollback on REAL PostgreSQL:
      // Inject an error inside `tx.bookingAuditEvent.create()` AFTER `bookingRequest.update()`
      // and `bookingOperationIdempotency.create()` have already run inside PostgreSQL.
      const bkRollback = await createBookingFixture("RBAK", {
        date: "2026-12-13",
        startTime: "09:00",
        status: "BALANCE_PAID",
        escrowStatus: "FULL_HELD",
        paidAmountCny: 800,
      });
      const rollbackKey = `b22-midtx-rb-${runTag}`;

      const failingDb = new Proxy(pg, {
        get(target, prop, receiver) {
          if (prop === "$transaction") {
            return async (cb: (tx: unknown) => Promise<unknown>) =>
              target.$transaction(async (realTx) => {
                const proxiedTx = new Proxy(realTx, {
                  get(txTarget, txProp, txReceiver) {
                    if (txProp === "bookingAuditEvent") {
                      return {
                        create: async () => {
                          throw new Error("SIMULATED_MID_TX_AUDIT_FAILURE");
                        },
                      };
                    }
                    return Reflect.get(txTarget, txProp, txReceiver);
                  },
                });
                return cb(proxiedTx);
              });
          }
          return Reflect.get(target, prop, receiver);
        },
      }) as unknown as PrismaClient;

      await expect(
        transitionBookingStatus(failingDb, {
          bookingId: bkRollback.id,
          actor: { id: travelerId, role: "TRAVELER" },
          action: "TRAVELER_CANCEL",
          idempotencyKey: rollbackKey,
          now: FIXED_NOW,
        })
      ).rejects.toThrow("SIMULATED_MID_TX_AUDIT_FAILURE");

      // Verify PostgreSQL rolled back BookingRequest, BookingOperationIdempotency, and BookingAuditEvent
      const afterRbBooking = await pg.bookingRequest.findUniqueOrThrow({
        where: { id: bkRollback.id },
      });
      expect(afterRbBooking.status).toBe("BALANCE_PAID");
      expect(afterRbBooking.escrowStatus).toBe("FULL_HELD");
      expect(afterRbBooking.refundAmountCny).toBe(0);
      expect(
        await pg.bookingOperationIdempotency.count({
          where: { bookingId: bkRollback.id },
        })
      ).toBe(0);
      expect(
        await pg.bookingAuditEvent.count({
          where: { bookingId: bkRollback.id },
        })
      ).toBe(0);

      // Retrying with the EXACT same Idempotency-Key after transient mid-tx failure succeeds cleanly
      const recovered = await transitionBookingStatus(pg, {
        bookingId: bkRollback.id,
        actor: { id: travelerId, role: "TRAVELER" },
        action: "TRAVELER_CANCEL",
        idempotencyKey: rollbackKey,
        now: FIXED_NOW,
      });
      expect(recovered.status).toBe(200);
      expect(recovered.replayed).toBe(false);
      expect(recovered.body.replayed).toBe(false);
      expect(recovered.body.booking.status).toBe("CANCELLED");
      expect(recovered.body.booking.refundAmountCny).toBe(800);
    });
  }
);
