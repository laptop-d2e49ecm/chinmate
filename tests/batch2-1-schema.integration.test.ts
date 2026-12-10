import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifyIsolatedIntegrationTestDatabase } from "@/lib/runtime-mode";

/**
 * Batch 2.1 Dedicated Real PostgreSQL Schema, Constraint, Trigger & FK Test.
 *
 * Strictly isolated to Batch 2.1 database artifacts:
 *   - Does NOT import or invoke any Batch 2.2–2.5 business service
 *     (e.g., `transitionBookingStatus`).
 *   - Exercises PostgreSQL DDL directly via Prisma / raw SQL against an
 *     explicitly verified, isolated, non-Supabase local test database.
 */
const testDbCheck = verifyIsolatedIntegrationTestDatabase(process.env);
const testDbUrl = testDbCheck.ok
  ? process.env.TEST_POSTGRES_DATABASE_URL!.trim()
  : "";

const EXPECTED_CHECK_CONSTRAINTS: Record<string, string[]> = {
  BookingRequest: [
    "chk_booking_amounts_non_negative",
    "chk_booking_total_equals_split",
    "chk_booking_paid_lte_total",
    "chk_booking_refund_lte_paid",
    "chk_booking_status_valid",
    "chk_booking_escrow_status_valid",
    "chk_booking_dispute_outcome_valid",
    "chk_booking_cancel_request_status_valid",
    "chk_booking_deposit_paid_consistency",
    "chk_booking_balance_paid_consistency",
    "chk_booking_disputed_status_consistency",
    "chk_booking_dispute_resolved_status_consistency",
    "chk_booking_dispute_pending_consistency",
    "chk_booking_dispute_rejected_consistency",
    "chk_booking_dispute_partial_consistency",
    "chk_booking_dispute_full_consistency",
    "chk_booking_cancelled_approved_consistency",
    "chk_booking_no_pending_cancel_req_when_closed",
    "chk_booking_settled_fields_paired",
    "chk_booking_settled_requires_released_and_note",
    "chk_booking_settlement_note_requires_settled",
  ],
  BookingOperationIdempotency: [
    "chk_op_idem_actor_role_valid",
    "chk_op_idem_response_status",
  ],
  BookingAuditEvent: [
    "chk_audit_dimension_valid",
    "chk_audit_actor_role_valid",
    "chk_audit_amount_non_negative",
  ],
};

describe.skipIf(!testDbCheck.ok)(
  "Batch 2.1: Real PostgreSQL Schema, 26 CHECK Constraints, Append-Only Triggers & RESTRICT FKs",
  () => {
    const pg = new PrismaClient({
      datasources: { db: { url: testDbUrl } },
    });

    const runTag = crypto.randomBytes(4).toString("hex");
    let cityId = "";
    let hostId = "";
    let hostUserId = "";
    let travelerId = "";

    beforeAll(async () => {
      const city = await pg.city.create({
        data: {
          slug: `b21-city-${runTag}`,
          region: "Test",
          nameEn: "Batch 2.1 City",
          nameZh: "测试城市",
          summaryEn: "Batch 2.1 PG verification",
          summaryZh: "Batch 2.1 数据库验证",
          highlightsEn: "[]",
          highlightsZh: "[]",
          heroImage: "/images/cities/shanghai.svg",
        },
      });
      cityId = city.id;

      const [uHost, uTrav] = await Promise.all([
        pg.user.create({
          data: {
            email: `b21-host-${runTag}@example.com`,
            passwordHash: "hash",
            preferredName: "B21 Host",
            role: "HOST",
          },
        }),
        pg.user.create({
          data: {
            email: `b21-trav-${runTag}@example.com`,
            passwordHash: "hash",
            preferredName: "B21 Traveler",
            role: "TRAVELER",
          },
        }),
      ]);
      hostUserId = uHost.id;
      travelerId = uTrav.id;

      const host = await pg.hostProfile.create({
        data: {
          userId: hostUserId,
          cityId,
          displayName: "B21 Verification Host",
          taglineEn: "Test",
          taglineZh: "测试",
          bioEn: "Test",
          bioZh: "测试",
          gender: "WOMAN",
          languagesJson: '["English"]',
          specialtiesJson: '["city-walk"]',
          hourlyRateCny: 160,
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
      // Only remove non-audited bookings; immutable audited rows remain in the
      // disposable isolated test database and are destroyed when the DB stops.
      if (hostId) {
        const audited = await pg.bookingOperationIdempotency.findMany({
          select: { bookingId: true },
        });
        const protectedIds = audited.map((r) => r.bookingId);
        await pg.bookingRequest.deleteMany({
          where: {
            hostId,
            ...(protectedIds.length > 0 ? { id: { notIn: protectedIds } } : {}),
          },
        });
      }
      await pg.$disconnect();
    });

    function baseBookingData(suffix: string) {
      return {
        bookingCode: `CM-B21-${runTag.slice(0, 4)}-${suffix}`,
        travelerId,
        hostId,
        idempotencyKey: `b21-key-${runTag}-${suffix}`,
        date: "2026-07-10",
        startTime: "09:00",
        durationHours: 4,
        guests: 2,
        totalCny: 640,
        depositCny: 192,
        balanceCny: 448,
      };
    }

    it("verifies all 26 named CHECK constraints exist, are validated (not NOT VALID), and FKs use ON DELETE RESTRICT + ON UPDATE RESTRICT", async () => {
      const checkRows = await pg.$queryRaw<
        Array<{
          table_name: string;
          constraint_name: string;
          convalidated: boolean;
        }>
      >`
        SELECT
          c.relname AS table_name,
          con.conname AS constraint_name,
          con.convalidated AS convalidated
        FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND con.contype = 'c'
          AND c.relname IN ('BookingRequest', 'BookingOperationIdempotency', 'BookingAuditEvent')
        ORDER BY c.relname, con.conname
      `;

      const expectedTotal = Object.values(EXPECTED_CHECK_CONSTRAINTS).reduce(
        (sum, names) => sum + names.length,
        0
      );
      expect(expectedTotal).toBe(26);
      expect(checkRows).toHaveLength(26);
      expect(checkRows.every((r) => r.convalidated === true)).toBe(true);

      for (const [tableName, expectedNames] of Object.entries(
        EXPECTED_CHECK_CONSTRAINTS
      )) {
        const actualNames = checkRows
          .filter((r) => r.table_name === tableName)
          .map((r) => r.constraint_name)
          .sort();
        expect(actualNames).toEqual([...expectedNames].sort());
      }

      const fkRows = await pg.$queryRaw<
        Array<{
          constraint_name: string;
          confdeltype: string;
          confupdtype: string;
        }>
      >`
        SELECT
          con.conname AS constraint_name,
          con.confdeltype::text AS confdeltype,
          con.confupdtype::text AS confupdtype
        FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND con.contype = 'f'
          AND con.conname IN (
            'BookingOperationIdempotency_bookingId_fkey',
            'BookingAuditEvent_bookingId_fkey',
            'BookingAuditEvent_operationId_fkey'
          )
        ORDER BY con.conname
      `;

      expect(fkRows).toHaveLength(3);
      for (const fk of fkRows) {
        // PostgreSQL pg_constraint codes: 'r' = RESTRICT
        expect(fk.confdeltype, `${fk.constraint_name} ON DELETE`).toBe("r");
        expect(fk.confupdtype, `${fk.constraint_name} ON UPDATE`).toBe("r");
      }
    });

    it("enforces BIGINT overflow-safe split, non-negative/bound amounts, and DEPOSIT_PAID/BALANCE_PAID consistency", async () => {
      // Valid large BIGINT split (sum fits in INT4 and uses BIGINT addition safely)
      const validBig = await pg.bookingRequest.create({
        data: {
          ...baseBookingData("BIGOK"),
          totalCny: 2_000_000_000,
          depositCny: 600_000_000,
          balanceCny: 1_400_000_000,
          paidAmountCny: 600_000_000,
          status: "DEPOSIT_PAID",
          escrowStatus: "DEPOSIT_HELD",
        },
      });
      expect(validBig.paidAmountCny).toBe(600_000_000);

      // Valid BALANCE_PAID row
      const validBal = await pg.bookingRequest.create({
        data: {
          ...baseBookingData("BALOK"),
          status: "BALANCE_PAID",
          escrowStatus: "FULL_HELD",
          paidAmountCny: 640,
          refundAmountCny: 0,
        },
      });
      expect(validBal.status).toBe("BALANCE_PAID");

      // Overflow-safe split mismatch: 1.5e9 + 1.5e9 exceeds INT4 max without BIGINT cast;
      // PostgreSQL must report CHECK violation rather than integer out-of-range.
      let bigErrMsg = "";
      try {
        await pg.bookingRequest.create({
          data: {
            ...baseBookingData("BIGBAD"),
            totalCny: 2_000_000_000,
            depositCny: 1_500_000_000,
            balanceCny: 1_500_000_000,
          },
        });
      } catch (err) {
        bigErrMsg = String(err);
      }
      const dbErrSection =
        bigErrMsg.split("Error occurred during query execution:")[1] ??
        bigErrMsg;
      expect(dbErrSection).toMatch(/code:\s*"23514"/);
      expect(dbErrSection).toMatch(/chk_booking_total_equals_split/i);
      expect(dbErrSection).not.toMatch(/code:\s*"22003"|out of range/i);

      const invalidAmountAndPaidCases: Array<{
        label: string;
        data: Record<string, unknown>;
      }> = [
        {
          label: "Negative paidAmountCny",
          data: { ...baseBookingData("NEG1"), paidAmountCny: -1 },
        },
        {
          label: "paidAmountCny > totalCny",
          data: { ...baseBookingData("PGT1"), paidAmountCny: 641 },
        },
        {
          label: "refundAmountCny > paidAmountCny",
          data: {
            ...baseBookingData("RGT1"),
            paidAmountCny: 192,
            refundAmountCny: 193,
          },
        },
        {
          label: "Invalid status enum",
          data: { ...baseBookingData("BADST"), status: "UNKNOWN_STATUS" },
        },
        {
          label: "Invalid escrowStatus enum",
          data: { ...baseBookingData("BADES"), escrowStatus: "UNKNOWN_ESCROW" },
        },
        {
          label: "DEPOSIT_PAID + FULL_HELD",
          data: {
            ...baseBookingData("DP1"),
            status: "DEPOSIT_PAID",
            escrowStatus: "FULL_HELD",
            paidAmountCny: 192,
          },
        },
        {
          label: "DEPOSIT_PAID + paidAmountCny != depositCny",
          data: {
            ...baseBookingData("DP2"),
            status: "DEPOSIT_PAID",
            escrowStatus: "DEPOSIT_HELD",
            paidAmountCny: 100,
          },
        },
        {
          label: "BALANCE_PAID + DEPOSIT_HELD",
          data: {
            ...baseBookingData("BP1"),
            status: "BALANCE_PAID",
            escrowStatus: "DEPOSIT_HELD",
            paidAmountCny: 640,
          },
        },
        {
          label: "BALANCE_PAID + paidAmountCny != totalCny",
          data: {
            ...baseBookingData("BP2"),
            status: "BALANCE_PAID",
            escrowStatus: "FULL_HELD",
            paidAmountCny: 192,
          },
        },
      ];

      for (const tc of invalidAmountAndPaidCases) {
        await expect(
          pg.bookingRequest.create({ data: tc.data as never }),
          tc.label
        ).rejects.toThrow(/check constraint|23514/i);
      }
    });

    it("enforces all 4 DISPUTE_RESOLVED full-payment CHECKs and bidirectional DISPUTED CHECKs (both valid and invalid rows)", async () => {
      // --- VALID rows (MUST SUCCEED) ---
      const validDisputeRows: Array<{
        label: string;
        data: Record<string, unknown>;
      }> = [
        {
          label: "Valid DISPUTED + PENDING + DISPUTED_FROZEN + paid=total",
          data: {
            ...baseBookingData("VDS1"),
            status: "DISPUTED",
            escrowStatus: "DISPUTED_FROZEN",
            disputeOutcome: "PENDING",
            paidAmountCny: 640,
            refundAmountCny: 0,
          },
        },
        {
          label: "Valid DISPUTE_RESOLVED + REJECTED_0_PERCENT + PENDING_SETTLEMENT + paid=total + refund=0",
          data: {
            ...baseBookingData("VDR0"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PENDING_SETTLEMENT",
            disputeOutcome: "REJECTED_0_PERCENT",
            paidAmountCny: 640,
            refundAmountCny: 0,
          },
        },
        {
          label: "Valid DISPUTE_RESOLVED + REJECTED_0_PERCENT + RELEASED_TO_HOST + settled fields",
          data: {
            ...baseBookingData("VDR0S"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "RELEASED_TO_HOST",
            disputeOutcome: "REJECTED_0_PERCENT",
            paidAmountCny: 640,
            refundAmountCny: 0,
            settledBy: "admin-1",
            settledAt: new Date("2026-07-12T10:00:00Z"),
            settlementNote: "Independent settlement verified",
          },
        },
        {
          label: "Valid DISPUTE_RESOLVED + PARTIAL_REFUND + PARTIALLY_REFUNDED_PENDING_SETTLEMENT + 0 < refund < total",
          data: {
            ...baseBookingData("VDRP"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
            disputeOutcome: "PARTIAL_REFUND",
            paidAmountCny: 640,
            refundAmountCny: 320,
          },
        },
        {
          label: "Valid DISPUTE_RESOLVED + PARTIAL_REFUND + RELEASED_TO_HOST + settled fields",
          data: {
            ...baseBookingData("VDRPS"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "RELEASED_TO_HOST",
            disputeOutcome: "PARTIAL_REFUND",
            paidAmountCny: 640,
            refundAmountCny: 320,
            settledBy: "admin-1",
            settledAt: new Date("2026-07-12T10:00:00Z"),
            settlementNote: "Settled remaining balance to host",
          },
        },
        {
          label: "Valid DISPUTE_RESOLVED + FULL_REFUND + REFUNDED + paid=total + refund=total + unsettled",
          data: {
            ...baseBookingData("VDRF"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "REFUNDED",
            disputeOutcome: "FULL_REFUND",
            paidAmountCny: 640,
            refundAmountCny: 640,
            settledBy: null,
            settledAt: null,
            settlementNote: "",
          },
        },
        {
          label: "Valid historical uncertain compatibility (paidAmountBackfillUncertain=true)",
          data: {
            ...baseBookingData("VUNC"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PENDING_SETTLEMENT",
            disputeOutcome: "NONE",
            paidAmountCny: 0,
            refundAmountCny: 0,
            paidAmountBackfillUncertain: true,
          },
        },
      ];

      for (const tc of validDisputeRows) {
        const created = await pg.bookingRequest.create({
          data: tc.data as never,
        });
        expect(created.id, tc.label).toBeTruthy();
      }

      // --- INVALID rows (MUST FAIL with 23514) ---
      const invalidDisputeRows: Array<{
        label: string;
        data: Record<string, unknown>;
      }> = [
        // 1. chk_booking_dispute_resolved_status_consistency
        {
          label: "DISPUTE_RESOLVED + disputeOutcome=NONE (uncertain=false)",
          data: {
            ...baseBookingData("IDR1"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PENDING_SETTLEMENT",
            disputeOutcome: "NONE",
            paidAmountCny: 640,
          },
        },
        {
          label: "DISPUTE_RESOLVED + disputeOutcome=PENDING",
          data: {
            ...baseBookingData("IDR2"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PENDING_SETTLEMENT",
            disputeOutcome: "PENDING",
            paidAmountCny: 640,
          },
        },
        {
          label: "DISPUTE_RESOLVED + REJECTED_0_PERCENT + paidAmountCny < totalCny",
          data: {
            ...baseBookingData("IDR3"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PENDING_SETTLEMENT",
            disputeOutcome: "REJECTED_0_PERCENT",
            paidAmountCny: 192,
            refundAmountCny: 0,
          },
        },
        {
          label: "DISPUTE_RESOLVED + REJECTED_0_PERCENT + totalCny = 0",
          data: {
            ...baseBookingData("IDR4"),
            totalCny: 0,
            depositCny: 0,
            balanceCny: 0,
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PENDING_SETTLEMENT",
            disputeOutcome: "REJECTED_0_PERCENT",
            paidAmountCny: 0,
            refundAmountCny: 0,
          },
        },
        // 2. chk_booking_dispute_rejected_consistency
        {
          label: "REJECTED_0_PERCENT + refundAmountCny > 0",
          data: {
            ...baseBookingData("IRJ1"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PENDING_SETTLEMENT",
            disputeOutcome: "REJECTED_0_PERCENT",
            paidAmountCny: 640,
            refundAmountCny: 100,
          },
        },
        {
          label: "REJECTED_0_PERCENT + status=COMPLETED",
          data: {
            ...baseBookingData("IRJ2"),
            status: "COMPLETED",
            escrowStatus: "RELEASED_TO_HOST",
            disputeOutcome: "REJECTED_0_PERCENT",
            paidAmountCny: 640,
            refundAmountCny: 0,
          },
        },
        {
          label: "REJECTED_0_PERCENT + escrowStatus=REFUNDED",
          data: {
            ...baseBookingData("IRJ3"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "REFUNDED",
            disputeOutcome: "REJECTED_0_PERCENT",
            paidAmountCny: 640,
            refundAmountCny: 0,
          },
        },
        // 3. chk_booking_dispute_partial_consistency
        {
          label: "PARTIAL_REFUND + paidAmountCny < totalCny",
          data: {
            ...baseBookingData("IPR1"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
            disputeOutcome: "PARTIAL_REFUND",
            paidAmountCny: 400,
            refundAmountCny: 200,
          },
        },
        {
          label: "PARTIAL_REFUND + refundAmountCny = 0",
          data: {
            ...baseBookingData("IPR2"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
            disputeOutcome: "PARTIAL_REFUND",
            paidAmountCny: 640,
            refundAmountCny: 0,
          },
        },
        {
          label: "PARTIAL_REFUND + refundAmountCny = totalCny",
          data: {
            ...baseBookingData("IPR3"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PARTIALLY_REFUNDED_PENDING_SETTLEMENT",
            disputeOutcome: "PARTIAL_REFUND",
            paidAmountCny: 640,
            refundAmountCny: 640,
          },
        },
        {
          label: "PARTIAL_REFUND + escrowStatus=REFUNDED",
          data: {
            ...baseBookingData("IPR4"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "REFUNDED",
            disputeOutcome: "PARTIAL_REFUND",
            paidAmountCny: 640,
            refundAmountCny: 320,
          },
        },
        // 4. chk_booking_dispute_full_consistency
        {
          label: "FULL_REFUND + paidAmountCny < totalCny (even when refund == paid)",
          data: {
            ...baseBookingData("IFR1"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "REFUNDED",
            disputeOutcome: "FULL_REFUND",
            paidAmountCny: 192,
            refundAmountCny: 192,
          },
        },
        {
          label: "FULL_REFUND + refundAmountCny < totalCny",
          data: {
            ...baseBookingData("IFR2"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "REFUNDED",
            disputeOutcome: "FULL_REFUND",
            paidAmountCny: 640,
            refundAmountCny: 320,
          },
        },
        {
          label: "FULL_REFUND + escrowStatus=PENDING_SETTLEMENT",
          data: {
            ...baseBookingData("IFR3"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "PENDING_SETTLEMENT",
            disputeOutcome: "FULL_REFUND",
            paidAmountCny: 640,
            refundAmountCny: 640,
          },
        },
        {
          label: "FULL_REFUND + settledBy/settledAt non-null",
          data: {
            ...baseBookingData("IFR4"),
            status: "DISPUTE_RESOLVED",
            escrowStatus: "REFUNDED",
            disputeOutcome: "FULL_REFUND",
            paidAmountCny: 640,
            refundAmountCny: 640,
            settledBy: "admin-1",
            settledAt: new Date("2026-07-12T10:00:00Z"),
            settlementNote: "Should not settle full refund",
          },
        },
        // Bidirectional DISPUTED / PENDING checks
        {
          label: "DISPUTED + disputeOutcome=NONE",
          data: {
            ...baseBookingData("IDS1"),
            status: "DISPUTED",
            escrowStatus: "DISPUTED_FROZEN",
            disputeOutcome: "NONE",
            paidAmountCny: 640,
          },
        },
        {
          label: "DISPUTED + paidAmountCny < totalCny",
          data: {
            ...baseBookingData("IDS2"),
            status: "DISPUTED",
            escrowStatus: "DISPUTED_FROZEN",
            disputeOutcome: "PENDING",
            paidAmountCny: 192,
          },
        },
        {
          label: "disputeOutcome=PENDING + status=BALANCE_PAID",
          data: {
            ...baseBookingData("IDP1"),
            status: "BALANCE_PAID",
            escrowStatus: "FULL_HELD",
            disputeOutcome: "PENDING",
            paidAmountCny: 640,
          },
        },
      ];

      for (const tc of invalidDisputeRows) {
        await expect(
          pg.bookingRequest.create({ data: tc.data as never }),
          tc.label
        ).rejects.toThrow(/check constraint|23514/i);
      }
    });

    it("enforces cancel request, settlement, and child table CHECK constraints", async () => {
      // Valid approved Host cancel request (status=CANCELLED, escrow=REFUNDED, refund=paid)
      const validCancel = await pg.bookingRequest.create({
        data: {
          ...baseBookingData("VCAN"),
          status: "CANCELLED",
          escrowStatus: "REFUNDED",
          cancelRequestStatus: "APPROVED",
          paidAmountCny: 640,
          refundAmountCny: 640,
        },
      });
      expect(validCancel.status).toBe("CANCELLED");

      const invalidCases: Array<{
        label: string;
        data: Record<string, unknown>;
      }> = [
        {
          label: "cancelRequestStatus=APPROVED + escrowStatus=PENDING_SETTLEMENT",
          data: {
            ...baseBookingData("ICAN1"),
            status: "CANCELLED",
            escrowStatus: "PENDING_SETTLEMENT",
            cancelRequestStatus: "APPROVED",
            paidAmountCny: 640,
            refundAmountCny: 640,
          },
        },
        {
          label: "Orphaned PENDING cancel request on CANCELLED",
          data: {
            ...baseBookingData("ICAN2"),
            status: "CANCELLED",
            escrowStatus: "NONE",
            cancelRequestStatus: "PENDING",
            paidAmountCny: 0,
          },
        },
        {
          label: "settledBy without settledAt",
          data: {
            ...baseBookingData("IST1"),
            status: "DISPUTE_RESOLVED",
            disputeOutcome: "REJECTED_0_PERCENT",
            escrowStatus: "RELEASED_TO_HOST",
            paidAmountCny: 640,
            settledBy: "admin-1",
            settledAt: null,
            settlementNote: "Note",
          },
        },
        {
          label: "settledBy set with empty settlementNote",
          data: {
            ...baseBookingData("IST2"),
            status: "DISPUTE_RESOLVED",
            disputeOutcome: "REJECTED_0_PERCENT",
            escrowStatus: "RELEASED_TO_HOST",
            paidAmountCny: 640,
            settledBy: "admin-1",
            settledAt: new Date("2026-07-12T10:00:00Z"),
            settlementNote: "   ",
          },
        },
        {
          label: "settlementNote non-empty while settledBy/settledAt NULL",
          data: {
            ...baseBookingData("IST3"),
            status: "COMPLETED",
            escrowStatus: "RELEASED_TO_HOST",
            paidAmountCny: 640,
            settledBy: null,
            settledAt: null,
            settlementNote: "Unexpected note",
          },
        },
      ];

      for (const tc of invalidCases) {
        await expect(
          pg.bookingRequest.create({ data: tc.data as never }),
          tc.label
        ).rejects.toThrow(/check constraint|23514/i);
      }

      // Child table CHECK constraints (BookingOperationIdempotency + BookingAuditEvent)
      await expect(
        pg.bookingOperationIdempotency.create({
          data: {
            bookingId: validCancel.id,
            actorId: travelerId,
            actorRole: "SUPERADMIN",
            action: "TRAVELER_CANCEL",
            idempotencyKey: `b21-bad-role-${runTag}`,
            operationId: `op-bad-role-${runTag}`,
            requestHash: "hash",
            responseStatus: 200,
            responseBody: "{}",
          },
        })
      ).rejects.toThrow(/chk_op_idem_actor_role_valid|23514/i);

      await expect(
        pg.bookingOperationIdempotency.create({
          data: {
            bookingId: validCancel.id,
            actorId: travelerId,
            actorRole: "TRAVELER",
            action: "TRAVELER_CANCEL",
            idempotencyKey: `b21-bad-status-${runTag}`,
            operationId: `op-bad-status-${runTag}`,
            requestHash: "hash",
            responseStatus: 199,
            responseBody: "{}",
          },
        })
      ).rejects.toThrow(/chk_op_idem_response_status|23514/i);

      const validOpId = `op-child-chk-${runTag}`;
      await pg.bookingOperationIdempotency.create({
        data: {
          bookingId: validCancel.id,
          actorId: travelerId,
          actorRole: "TRAVELER",
          action: "TRAVELER_CANCEL",
          idempotencyKey: `b21-valid-op-${runTag}`,
          operationId: validOpId,
          requestHash: "hash",
          responseStatus: 200,
          responseBody: "{}",
        },
      });

      await expect(
        pg.bookingAuditEvent.create({
          data: {
            bookingId: validCancel.id,
            operationId: validOpId,
            eventType: "TEST_EVT",
            dimension: "INVALID_DIM",
            actorId: travelerId,
            actorRole: "TRAVELER",
          },
        })
      ).rejects.toThrow(/chk_audit_dimension_valid|23514/i);

      await expect(
        pg.bookingAuditEvent.create({
          data: {
            bookingId: validCancel.id,
            operationId: validOpId,
            eventType: "TEST_EVT",
            dimension: "FUNDS",
            actorId: travelerId,
            actorRole: "SUPERADMIN",
          },
        })
      ).rejects.toThrow(/chk_audit_actor_role_valid|23514/i);

      await expect(
        pg.bookingAuditEvent.create({
          data: {
            bookingId: validCancel.id,
            operationId: validOpId,
            eventType: "TEST_EVT",
            dimension: "FUNDS",
            actorId: travelerId,
            actorRole: "TRAVELER",
            amountCny: -10,
          },
        })
      ).rejects.toThrow(/chk_audit_amount_non_negative|23514/i);
    });

    it("enforces append-only UPDATE/DELETE triggers (55000), ON DELETE RESTRICT (23503), ON UPDATE RESTRICT (23503), and FK insert rejection (23503)", async () => {
      // Pure DB inserts (no Batch 2.2 service)
      const bk = await pg.bookingRequest.create({
        data: {
          ...baseBookingData("IMM1"),
          status: "BALANCE_PAID",
          escrowStatus: "FULL_HELD",
          paidAmountCny: 640,
        },
      });

      const opId = `op-imm-${runTag}`;
      await pg.bookingOperationIdempotency.create({
        data: {
          bookingId: bk.id,
          actorId: travelerId,
          actorRole: "TRAVELER",
          action: "TRAVELER_CONFIRM_COMPLETION",
          idempotencyKey: `b21-imm-idem-${runTag}`,
          operationId: opId,
          requestHash: "sha256-test",
          responseStatus: 200,
          responseBody: '{"ok":true}',
        },
      });

      await pg.bookingAuditEvent.create({
        data: {
          bookingId: bk.id,
          operationId: opId,
          eventType: "FULFILLMENT_CONFIRMED",
          dimension: "FULFILLMENT",
          actorId: travelerId,
          actorRole: "TRAVELER",
          fromValue: "BALANCE_PAID",
          toValue: "COMPLETED",
          isSimulatedFunds: false,
          note: "Direct DB fixture",
        },
      });

      // 1. Append-only triggers on BookingAuditEvent (SQLSTATE 55000)
      await expect(
        pg.$executeRaw`UPDATE "BookingAuditEvent" SET "note" = 'tampered' WHERE "bookingId" = ${bk.id}`
      ).rejects.toThrow(/append-only|55000/i);
      await expect(
        pg.$executeRaw`DELETE FROM "BookingAuditEvent" WHERE "bookingId" = ${bk.id}`
      ).rejects.toThrow(/append-only|55000/i);

      // 2. Append-only triggers on BookingOperationIdempotency (SQLSTATE 55000)
      await expect(
        pg.$executeRaw`UPDATE "BookingOperationIdempotency" SET "responseStatus" = 500 WHERE "bookingId" = ${bk.id}`
      ).rejects.toThrow(/append-only|55000/i);
      await expect(
        pg.$executeRaw`DELETE FROM "BookingOperationIdempotency" WHERE "bookingId" = ${bk.id}`
      ).rejects.toThrow(/append-only|55000/i);

      // 3. ON DELETE RESTRICT on BookingRequest (SQLSTATE 23503)
      await expect(
        pg.bookingRequest.delete({ where: { id: bk.id } })
      ).rejects.toThrow(/foreign key constraint|23503/i);

      // 4. ON UPDATE RESTRICT on BookingRequest.id (SQLSTATE 23503, not cascade)
      const renamedId = `${bk.id}_renamed`;
      await expect(
        pg.$executeRaw`UPDATE "BookingRequest" SET "id" = ${renamedId} WHERE "id" = ${bk.id}`
      ).rejects.toThrow(/foreign key constraint|23503/i);

      // 5. Foreign key rejection on invalid parent references (SQLSTATE 23503)
      await expect(
        pg.bookingOperationIdempotency.create({
          data: {
            bookingId: "nonexistent_booking_fk",
            actorId: travelerId,
            actorRole: "TRAVELER",
            action: "TRAVELER_CANCEL",
            idempotencyKey: `b21-fk-op-${runTag}`,
            operationId: `op-fk-bad-bk-${runTag}`,
            requestHash: "hash",
            responseStatus: 200,
            responseBody: "{}",
          },
        })
      ).rejects.toThrow(/foreign key constraint|23503/i);

      await expect(
        pg.bookingAuditEvent.create({
          data: {
            bookingId: "nonexistent_booking_fk",
            operationId: opId,
            eventType: "FULFILLMENT_CONFIRMED",
            dimension: "FULFILLMENT",
            actorId: travelerId,
            actorRole: "TRAVELER",
          },
        })
      ).rejects.toThrow(/foreign key constraint|23503/i);

      await expect(
        pg.bookingAuditEvent.create({
          data: {
            bookingId: bk.id,
            operationId: "op_nonexistent_fk_check",
            eventType: "FULFILLMENT_CONFIRMED",
            dimension: "FULFILLMENT",
            actorId: travelerId,
            actorRole: "TRAVELER",
          },
        })
      ).rejects.toThrow(/foreign key constraint|23503/i);
    });
  }
);
