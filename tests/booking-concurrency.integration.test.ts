import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BookingHttpError,
  createBookingRequest,
} from "@/lib/booking-service";
import { verifyIsolatedIntegrationTestDatabase } from "@/lib/runtime-mode";

/**
 * Real PostgreSQL Concurrency & Traveler-Scoped Idempotency Integration Test.
 *
 * Calls the EXACT same production service (`createBookingRequest`) used by
 * `POST /api/bookings`.
 *
 * Strict DB Identity Guard:
 * Runs ONLY when `verifyIsolatedIntegrationTestDatabase(process.env)` succeeds:
 *   - TEST_POSTGRES_ALLOW_ISOLATED_DB=true
 *   - Default Host restriction: ONLY local loopback hosts (127.0.0.1, localhost, ::1)
 *     unless TEST_POSTGRES_ALLOW_REMOTE_HOST=true is explicitly set
 *   - TEST_POSTGRES_DATABASE_URL points to a non-Supabase (ALWAYS forbidden), non-6543 PG server
 *   - Parsed host === TEST_POSTGRES_EXPECTED_HOST
 *   - Parsed databaseName === TEST_POSTGRES_EXPECTED_DB_NAME (and contains "test")
 *   - Parsed target identity (host/port/dbName/projectRef) differs from DATABASE_URL
 */
const testDbCheck = verifyIsolatedIntegrationTestDatabase(process.env);
const testDbUrl = testDbCheck.ok
  ? process.env.TEST_POSTGRES_DATABASE_URL!.trim()
  : "";

describe.skipIf(!testDbCheck.ok)(
  "Batch 3: Real PostgreSQL Concurrency & Idempotency Integration (Shared Production Service)",
  () => {
    const pg = new PrismaClient({
      datasources: { db: { url: testDbUrl } },
    });

    const runTag = crypto.randomBytes(4).toString("hex");
    // Deterministic reference clock so all real-PG tests remain permanently
    // runnable regardless of real wall-clock year or local timezone.
    const DETERMINISTIC_NOW = new Date("2026-06-01T08:00:00+08:00");
    let cityId = "";
    let host1Id = "";
    let host2Id = "";
    let host1UserId = "";
    let host2UserId = "";
    let travAId = "";
    let travBId = "";

    beforeAll(async () => {
      const city = await pg.city.create({
        data: {
          slug: `pg-test-city-${runTag}`,
          region: "Test",
          nameEn: "Test City",
          nameZh: "测试城市",
          summaryEn: "Test",
          summaryZh: "测试",
          highlightsEn: "[]",
          highlightsZh: "[]",
          heroImage: "/images/cities/shanghai.svg",
        },
      });
      cityId = city.id;

      const [uHost1, uHost2, uA, uB] = await Promise.all([
        pg.user.create({
          data: {
            email: `pg-host1-${runTag}@example.com`,
            passwordHash: "hash",
            preferredName: "PG Host 1",
            role: "HOST",
          },
        }),
        pg.user.create({
          data: {
            email: `pg-host2-${runTag}@example.com`,
            passwordHash: "hash",
            preferredName: "PG Host 2",
            role: "HOST",
          },
        }),
        pg.user.create({
          data: {
            email: `pg-trava-${runTag}@example.com`,
            passwordHash: "hash",
            preferredName: "PG Trav A",
            role: "TRAVELER",
          },
        }),
        pg.user.create({
          data: {
            email: `pg-travb-${runTag}@example.com`,
            passwordHash: "hash",
            preferredName: "PG Trav B",
            role: "TRAVELER",
          },
        }),
      ]);
      host1UserId = uHost1.id;
      host2UserId = uHost2.id;
      travAId = uA.id;
      travBId = uB.id;

      const [host1, host2] = await Promise.all([
        pg.hostProfile.create({
          data: {
            userId: host1UserId,
            cityId,
            displayName: "PG Concurrency Host 1",
            taglineEn: "Test 1",
            taglineZh: "测试 1",
            bioEn: "Test 1",
            bioZh: "测试 1",
            gender: "WOMAN",
            languagesJson: '["English"]',
            specialtiesJson: '["city-walk"]',
            hourlyRateCny: 160,
            minHours: 3,
            maxHours: 8,
            maxGuests: 4,
            availabilitySlotsJson: '["09:00","13:30","17:00"]',
            avatarUrl: "/images/hosts/host-1.svg",
            galleryJson: "[]",
            status: "APPROVED",
          },
        }),
        pg.hostProfile.create({
          data: {
            userId: host2UserId,
            cityId,
            displayName: "PG Concurrency Host 2",
            taglineEn: "Test 2",
            taglineZh: "测试 2",
            bioEn: "Test 2",
            bioZh: "测试 2",
            gender: "MAN",
            languagesJson: '["English"]',
            specialtiesJson: '["food"]',
            hourlyRateCny: 180,
            minHours: 3,
            maxHours: 8,
            maxGuests: 4,
            availabilitySlotsJson: '["09:00","13:30","17:00"]',
            avatarUrl: "/images/hosts/host-2.svg",
            galleryJson: "[]",
            status: "APPROVED",
          },
        }),
      ]);
      host1Id = host1.id;
      host2Id = host2.id;
    });

    afterAll(async () => {
      const hostIds = [host1Id, host2Id].filter(Boolean);
      if (hostIds.length > 0) {
        await pg.bookingRequest.deleteMany({ where: { hostId: { in: hostIds } } });
        await pg.hostProfile.deleteMany({ where: { id: { in: hostIds } } });
      }
      if (cityId) {
        await pg.city.deleteMany({ where: { id: cityId } });
      }
      await pg.user.deleteMany({
        where: {
          id: { in: [host1UserId, host2UserId, travAId, travBId].filter(Boolean) },
        },
      });
      await pg.$disconnect();
    });

    async function invokeProductionBooking(params: {
      travelerId: string;
      idempotencyKey: string;
      hostId?: string;
      date: string;
      startTime: string;
      durationHours: number;
      guests?: number;
      displayCurrency?: string;
      notes?: string;
      now?: Date;
    }): Promise<{ status: number; code?: string; bookingId?: string }> {
      try {
        const res = await createBookingRequest(pg, {
          travelerId: params.travelerId,
          idempotencyKey: params.idempotencyKey,
          now: params.now ?? DETERMINISTIC_NOW,
          input: {
            hostId: params.hostId ?? host1Id,
            date: params.date,
            startTime: params.startTime,
            durationHours: params.durationHours,
            guests: params.guests ?? 2,
            displayCurrency: params.displayCurrency ?? "USD",
            notes: params.notes ?? "",
          },
        });
        return {
          status: res.replayed ? 200 : 201,
          bookingId: res.booking.id,
        };
      } catch (err) {
        if (err instanceof BookingHttpError) {
          return { status: err.status, code: err.code };
        }
        throw err;
      }
    }

    it("allows two different travelers to reuse the exact same Idempotency-Key in PostgreSQL", async () => {
      const sharedKey = `pg-shared-key-${runTag}-0001`;
      const [resA, resB] = await Promise.all([
        invokeProductionBooking({
          travelerId: travAId,
          idempotencyKey: sharedKey,
          date: "2026-06-10",
          startTime: "09:00",
          durationHours: 3,
          displayCurrency: "USD",
          notes: "Coffee walk",
        }),
        invokeProductionBooking({
          travelerId: travBId,
          idempotencyKey: sharedKey,
          date: "2026-06-10",
          startTime: "13:30",
          durationHours: 3,
          displayCurrency: "EUR",
          notes: "Museum visit",
        }),
      ]);
      expect(resA.status).toBe(201);
      expect(resB.status).toBe(201);
      expect(resA.bookingId).not.toBe(resB.bookingId);
    });

    it("enforces full-field idempotency replay and rejects duration, notes, or displayCurrency changes with 409", async () => {
      const key = `pg-retry-key-${runTag}-0002`;
      const base = {
        travelerId: travAId,
        idempotencyKey: key,
        date: "2026-06-12",
        startTime: "09:00",
        durationHours: 4,
        guests: 2,
        displayCurrency: "USD",
        notes: "No spicy food",
      };

      const first = await invokeProductionBooking(base);
      const replay = await invokeProductionBooking({
        ...base,
        notes: "  No spicy food  ",
      });
      const diffDuration = await invokeProductionBooking({
        ...base,
        durationHours: 6,
      });
      const diffNotes = await invokeProductionBooking({
        ...base,
        notes: "Extra spicy hotpot",
      });
      const diffCurrency = await invokeProductionBooking({
        ...base,
        displayCurrency: "EUR",
      });

      expect(first.status).toBe(201);
      expect(replay.status).toBe(200);
      expect(replay.bookingId).toBe(first.bookingId);
      expect(diffDuration).toMatchObject({
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
      });
      expect(diffNotes).toMatchObject({
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
      });
      expect(diffCurrency).toMatchObject({
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
      });
    });

    it("prevents double-booking under real concurrent overlapping PostgreSQL FOR UPDATE transactions", async () => {
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          invokeProductionBooking({
            travelerId: i % 2 === 0 ? travAId : travBId,
            idempotencyKey: `pg-race-key-${runTag}-000${i}`,
            date: "2026-06-15",
            startTime: "09:00",
            durationHours: 4,
          })
        )
      );
      const statuses = results.map((r) => r.status).sort();
      expect(statuses).toEqual([201, 409, 409, 409, 409, 409]);
      expect(
        results.filter((r) => r.status === 409).every((r) => r.code === "SLOT_CONFLICT")
      ).toBe(true);

      const stored = await pg.bookingRequest.findMany({
        where: { hostId: host1Id, date: "2026-06-15" },
      });
      expect(stored).toHaveLength(1);
    });

    it("recovers cleanly outside aborted transaction on concurrent cross-Host P2002 (travelerId, idempotencyKey) race without 25P02", async () => {
      const crossHostKey = `pg-cross-host-race-${runTag}-0003`;
      const [r1, r2] = await Promise.all([
        invokeProductionBooking({
          travelerId: travAId,
          idempotencyKey: crossHostKey,
          hostId: host1Id,
          date: "2026-06-20",
          startTime: "09:00",
          durationHours: 3,
        }),
        invokeProductionBooking({
          travelerId: travAId,
          idempotencyKey: crossHostKey,
          hostId: host2Id,
          date: "2026-06-20",
          startTime: "09:00",
          durationHours: 3,
        }),
      ]);

      const sorted = [r1, r2].sort((a, b) => a.status - b.status);
      expect(sorted[0].status).toBe(201);
      expect(sorted[1]).toMatchObject({
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
      });

      const stored = await pg.bookingRequest.findMany({
        where: { travelerId: travAId, idempotencyKey: crossHostKey },
      });
      expect(stored).toHaveLength(1);
    });

    it("replays matching retry (200) and flags param mismatch (409) in PostgreSQL even after service start time has passed", async () => {
      const key = `pg-post-start-key-${runTag}-0004`;
      const beforeStart = new Date("2026-06-25T08:59:55+08:00");
      const afterStart = new Date("2026-06-25T09:05:00+08:00");

      const created = await invokeProductionBooking({
        travelerId: travAId,
        idempotencyKey: key,
        date: "2026-06-25",
        startTime: "09:00",
        durationHours: 3,
        displayCurrency: "USD",
        notes: "Morning coffee",
        now: beforeStart,
      });
      expect(created.status).toBe(201);

      const replayedAfterStart = await invokeProductionBooking({
        travelerId: travAId,
        idempotencyKey: key,
        date: "2026-06-25",
        startTime: "09:00",
        durationHours: 3,
        displayCurrency: "USD",
        notes: "Morning coffee",
        now: afterStart,
      });
      expect(replayedAfterStart.status).toBe(200);
      expect(replayedAfterStart.bookingId).toBe(created.bookingId);

      const conflictAfterStart = await invokeProductionBooking({
        travelerId: travAId,
        idempotencyKey: key,
        date: "2026-06-25",
        startTime: "09:00",
        durationHours: 3,
        displayCurrency: "EUR",
        notes: "Morning coffee",
        now: afterStart,
      });
      expect(conflictAfterStart).toMatchObject({
        status: 409,
        code: "IDEMPOTENCY_CONFLICT",
      });

      const brandNewPast = await invokeProductionBooking({
        travelerId: travBId,
        idempotencyKey: `pg-post-start-new-${runTag}-0005`,
        date: "2026-06-25",
        startTime: "09:00",
        durationHours: 3,
        now: afterStart,
      });
      expect(brandNewPast).toMatchObject({
        status: 400,
        code: "PAST_SERVICE_TIME",
      });
    });
  }
);
