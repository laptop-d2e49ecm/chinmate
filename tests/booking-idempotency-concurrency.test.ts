import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  generateBookingCode,
  isBookingIntervalWithinDay,
  isServiceStartInFuture,
  isValidCalendarDate,
  isValidClockTime,
  validateIdempotencyKey,
} from "@/domain/booking";
import { parseHostAvailabilitySlots } from "@/lib/booking-service";

const { mockCookieStore, mockNotify, mockDb } = vi.hoisted(() => {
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

  const mockNotify = vi.fn(async () => {});

  interface StoredBooking {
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
    displayCurrency: string;
    notes: string;
    status: string;
    escrowStatus: string;
    host: { displayName: string; city: { nameZh: string } };
  }

  function createInMemoryDbMock() {
    const bookings: StoredBooking[] = [];
    let hostLockChain = Promise.resolve();
    const lockedSqlCalls: string[] = [];
    let forcedBookingCodeCollisions = 0;
    let forcedIdempotencyRaceOnce = false;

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
    ]);

    const hostRecord = {
      id: "host-sh-1",
      userId: "host-user-1",
      displayName: "Claire Lin",
      status: "APPROVED",
      hourlyRateCny: 160,
      minHours: 3,
      maxHours: 8,
      maxGuests: 4,
      availabilitySlotsJson: JSON.stringify(["09:00", "13:30", "17:00"]),
      city: { nameZh: "上海" },
    };

    const db = {
      _bookings: bookings,
      _lockedSqlCalls: lockedSqlCalls,
      _hostRecord: hostRecord,
      _setForcedBookingCodeCollisions(n: number) {
        forcedBookingCodeCollisions = n;
      },
      _setForcedIdempotencyRaceOnce(flag: boolean) {
        forcedIdempotencyRaceOnce = flag;
      },
      _reset() {
        bookings.length = 0;
        lockedSqlCalls.length = 0;
        forcedBookingCodeCollisions = 0;
        forcedIdempotencyRaceOnce = false;
        hostRecord.hourlyRateCny = 160;
        hostRecord.availabilitySlotsJson = JSON.stringify([
          "09:00",
          "13:30",
          "17:00",
        ]);
      },
      user: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          return users.get(where.id) ?? null;
        }),
      },
      bookingRequest: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: {
              travelerId_idempotencyKey?: {
                travelerId: string;
                idempotencyKey: string;
              };
            };
          }) => {
            const key = where.travelerId_idempotencyKey;
            if (!key) return null;
            return (
              bookings.find(
                (b) =>
                  b.travelerId === key.travelerId &&
                  b.idempotencyKey === key.idempotencyKey
              ) ?? null
            );
          }
        ),
      },
      $transaction: vi.fn(async <T,>(cb: (tx: unknown) => Promise<T>): Promise<T> => {
        // Simulate PostgreSQL per-Host FOR UPDATE row-lock serialization + strict 25P02 abort semantics
        let release!: () => void;
        const prev = hostLockChain;
        hostLockChain = new Promise<void>((r) => {
          release = r;
        });
        await prev;
        let txAborted = false;
        const assertNotAborted = () => {
          if (txAborted) {
            throw new Error(
              "SQLSTATE 25P02: current transaction is aborted, commands ignored until end of transaction block"
            );
          }
        };
        try {
          const tx = {
            $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...vals: unknown[]) => {
              assertNotAborted();
              const sql = strings.join("?").replace(/\s+/g, " ").trim();
              lockedSqlCalls.push(sql);
              const hostId = vals[0];
              if (hostId === hostRecord.id) return [{ id: hostRecord.id }];
              return [];
            }),
            hostProfile: {
              findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
                assertNotAborted();
                if (where.id !== hostRecord.id) return null;
                return {
                  ...hostRecord,
                  bookings: forcedIdempotencyRaceOnce
                    ? []
                    : bookings
                        .filter(
                          (b) =>
                            b.hostId === hostRecord.id &&
                            [
                              "SUBMITTED",
                              "CONFIRMED",
                              "DEPOSIT_PAID",
                              "BALANCE_PAID",
                            ].includes(b.status)
                        )
                        .map((b) => ({
                          date: b.date,
                          startTime: b.startTime,
                          durationHours: b.durationHours,
                          status: b.status,
                        })),
                };
              }),
            },
            bookingRequest: {
              findUnique: vi.fn(
                async ({
                  where,
                }: {
                  where: {
                    travelerId_idempotencyKey?: {
                      travelerId: string;
                      idempotencyKey: string;
                    };
                  };
                }) => {
                  assertNotAborted();
                  if (forcedIdempotencyRaceOnce) {
                    return null;
                  }
                  const key = where.travelerId_idempotencyKey;
                  if (!key) return null;
                  return (
                    bookings.find(
                      (b) =>
                        b.travelerId === key.travelerId &&
                        b.idempotencyKey === key.idempotencyKey
                    ) ?? null
                  );
                }
              ),
              create: vi.fn(
                async ({
                  data,
                }: {
                  data: Omit<StoredBooking, "id" | "host">;
                }) => {
                  assertNotAborted();
                  if (forcedIdempotencyRaceOnce) {
                    forcedIdempotencyRaceOnce = false;
                  }
                  if (forcedBookingCodeCollisions > 0) {
                    forcedBookingCodeCollisions--;
                    txAborted = true;
                    throw {
                      code: "P2002",
                      meta: { target: ["bookingCode"] },
                    };
                  }
                  const dupKey = bookings.find(
                    (b) =>
                      b.travelerId === data.travelerId &&
                      b.idempotencyKey === data.idempotencyKey
                  );
                  if (dupKey) {
                    txAborted = true;
                    throw {
                      code: "P2002",
                      meta: { target: ["travelerId", "idempotencyKey"] },
                    };
                  }
                  const created: StoredBooking = {
                    ...data,
                    id: `bk-${bookings.length + 1}`,
                    host: {
                      displayName: hostRecord.displayName,
                      city: hostRecord.city,
                    },
                  };
                  bookings.push(created);
                  return created;
                }
              ),
            },
          };
          return await cb(tx);
        } finally {
          release();
        }
      }),
    };

    return db;
  }

  return { mockCookieStore, mockNotify, mockDb: createInMemoryDbMock() };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => mockCookieStore),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockDb,
}));

vi.mock("@/lib/notify", () => ({
  notifyOpsNewBooking: mockNotify,
}));

import { createSessionToken } from "@/lib/auth";
import { POST as bookingsPost } from "@/app/api/bookings/route";

const PROD_SECRET = crypto.randomBytes(32).toString("hex");

function authAs(userId: "trav-A" | "trav-B") {
  const token = createSessionToken(userId, "TRAVELER");
  mockCookieStore._map.set("chinmate_session", token);
}

function futureDateStr(daysAhead = 14): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

describe("Batch 3: Booking Date/Time, Idempotency Key & High-Entropy Code Helpers", () => {
  it("validates calendar dates, clock times, and future Beijing Time service start", () => {
    expect(isValidCalendarDate("2026-02-28")).toBe(true);
    expect(isValidCalendarDate("2024-02-29")).toBe(true);
    expect(isValidCalendarDate("2026-02-29")).toBe(false);
    expect(isValidCalendarDate("2026-02-31")).toBe(false);
    expect(isValidCalendarDate("2026-04-31")).toBe(false);
    expect(isValidCalendarDate("2026-13-01")).toBe(false);

    expect(isValidClockTime("00:00")).toBe(true);
    expect(isValidClockTime("23:59")).toBe(true);
    expect(isValidClockTime("24:00")).toBe(false);
    expect(isValidClockTime("25:99")).toBe(false);

    const fixedNow = new Date("2026-12-10T12:00:00+08:00");
    expect(isServiceStartInFuture("2026-12-10", "13:00", fixedNow)).toBe(true);
    expect(isServiceStartInFuture("2026-12-10", "11:59", fixedNow)).toBe(false);
    expect(isServiceStartInFuture("2026-02-31", "09:00", fixedNow)).toBe(false);

    expect(isBookingIntervalWithinDay("17:00", 7)).toBe(true);
    expect(isBookingIntervalWithinDay("17:00", 8)).toBe(false);
    expect(isBookingIntervalWithinDay("22:00", 3)).toBe(false);
  });

  it("verifies 0001_init and 0002_booking_idempotency_and_indexes have strictly separated non-overlapping responsibilities", () => {
    const m0001 = fs.readFileSync(
      path.resolve(process.cwd(), "prisma/migrations/0001_init/migration.sql"),
      "utf8"
    );
    const m0002 = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "prisma/migrations/0002_booking_idempotency_and_indexes/migration.sql"
      ),
      "utf8"
    );

    const m0001Executable = m0001
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("--"));
    expect(m0001Executable[0]).toBe("BEGIN;");
    expect(m0001Executable[m0001Executable.length - 1]).toBe("COMMIT;");
    expect(m0001).not.toContain("idempotencyKey");
    expect(m0001).not.toContain("BookingRequest_travelerId_idempotencyKey_key");
    expect(m0001).not.toContain("BookingRequest_hostId_date_status_idx");

    const m0002Lines = m0002
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("--"));
    expect(m0002Lines[0]).toBe("BEGIN;");
    expect(m0002Lines[m0002Lines.length - 1]).toBe("COMMIT;");

    const m0002Executable = m0002Lines.join("\n");
    expect(m0002Executable).toContain('ADD COLUMN "idempotencyKey" TEXT');
    expect(m0002Executable).toContain("SET \"idempotencyKey\" = 'legacy-' || \"id\"");
    expect(m0002Executable).toContain('ALTER COLUMN "idempotencyKey" SET NOT NULL');
    expect(m0002Executable).toContain("BookingRequest_travelerId_idempotencyKey_key");
    expect(m0002Executable).toContain("BookingRequest_hostId_date_status_idx");
    expect(m0002Executable).not.toMatch(/\bDROP\s+(TABLE|COLUMN)\b/i);
  });

  it("validates idempotency keys and generates high-entropy booking codes", () => {
    expect(validateIdempotencyKey("short-123")).toBeNull();
    expect(validateIdempotencyKey("bad key with spaces!!")).toBeNull();
    expect(validateIdempotencyKey("bk-550e8400-e29b-41d4-a716-446655440000")).toBe(
      "bk-550e8400-e29b-41d4-a716-446655440000"
    );

    const code = generateBookingCode(new Date("2026-12-10T00:00:00Z"));
    expect(code).toMatch(/^CM-20261210-[A-HJ-NP-Z2-9]{6}$/);
  });

  it("parses Host availability slots fail-closed on empty, invalid JSON, non-array, or invalid clock entries", () => {
    expect(parseHostAvailabilitySlots('["09:00","13:30"]')).toEqual({
      ok: true,
      slots: ["09:00", "13:30"],
    });
    expect(parseHostAvailabilitySlots("[]")).toEqual({ ok: true, slots: [] });
    expect(parseHostAvailabilitySlots("{broken-json")).toEqual({
      ok: false,
      reason: "INVALID_JSON",
    });
    expect(parseHostAvailabilitySlots('{"09:00":true}')).toEqual({
      ok: false,
      reason: "NOT_ARRAY",
    });
    expect(parseHostAvailabilitySlots("null")).toEqual({
      ok: false,
      reason: "NOT_ARRAY",
    });
    expect(parseHostAvailabilitySlots('["09:00","25:99"]')).toEqual({
      ok: false,
      reason: "INVALID_SLOT_ENTRY",
    });
    expect(parseHostAvailabilitySlots("[900]")).toEqual({
      ok: false,
      reason: "INVALID_SLOT_ENTRY",
    });
  });
});

describe("Batch 3: Forced Traveler-Scoped Idempotency, Row Lock & Collision Retry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieStore._map.clear();
    mockDb._reset();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CHINMATE_RUNTIME_MODE", "production");
    vi.stubEnv("SESSION_SECRET", PROD_SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects missing/invalid Idempotency-Key, invalid date/time, past date, and non-open Host slots (400)", async () => {
    authAs("trav-A");
    const validDate = futureDateStr(15);

    const noKeyRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: validDate,
          startTime: "09:00",
          durationHours: 4,
          guests: 2,
        }),
      })
    );
    expect(noKeyRes.status).toBe(400);
    expect((await noKeyRes.json()).code).toBe("INVALID_IDEMPOTENCY_KEY");

    const badDateRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "valid-idem-key-000001",
        },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: "2026-02-31",
          startTime: "09:00",
          durationHours: 4,
          guests: 2,
        }),
      })
    );
    expect(badDateRes.status).toBe(400);
    expect((await badDateRes.json()).code).toBe("INVALID_DATE");

    const badTimeRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "valid-idem-key-000002",
        },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: validDate,
          startTime: "25:99",
          durationHours: 4,
          guests: 2,
        }),
      })
    );
    expect(badTimeRes.status).toBe(400);
    expect((await badTimeRes.json()).code).toBe("INVALID_TIME");

    const pastRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "valid-idem-key-000003",
        },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: "2020-01-01",
          startTime: "09:00",
          durationHours: 4,
          guests: 2,
        }),
      })
    );
    expect(pastRes.status).toBe(400);
    expect((await pastRes.json()).code).toBe("PAST_SERVICE_TIME");

    const badSlotRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "valid-idem-key-000004",
        },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: validDate,
          startTime: "11:00",
          durationHours: 4,
          guests: 2,
        }),
      })
    );
    expect(badSlotRes.status).toBe(400);
    expect((await badSlotRes.json()).code).toBe("INVALID_START_SLOT");

    const overnightRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "valid-idem-key-000005",
        },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: validDate,
          startTime: "17:00",
          durationHours: 8,
          guests: 2,
        }),
      })
    );
    expect(overnightRes.status).toBe(400);
    expect((await overnightRes.json()).code).toBe("BOOKING_INTERVAL_EXCEEDS_DAY");
  });

  it("replays identical retry with 200 (no duplicate row or alert) and rejects changed params with 409", async () => {
    authAs("trav-A");
    const targetDate = futureDateStr(20);
    const key = "retry-idem-key-traveler-a-001";
    const payload = {
      hostId: "host-sh-1",
      date: targetDate,
      startTime: "09:00",
      durationHours: 4,
      guests: 2,
      displayCurrency: "USD",
      notes: "No spicy food please",
    };

    const first = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify(payload),
      })
    );
    expect(first.status).toBe(201);
    const firstJson = await first.json();
    expect(mockDb._lockedSqlCalls[0]).toContain("FOR UPDATE");
    expect(mockNotify).toHaveBeenCalledTimes(1);

    // Same traveler retries exact same request (with whitespace padding around notes) -> 200 idempotent replay
    const second = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({ ...payload, notes: "  No spicy food please  " }),
      })
    );
    expect(second.status).toBe(200);
    expect(second.headers.get("X-Idempotent-Replay")).toBe("true");
    const secondJson = await second.json();
    expect(secondJson.booking.id).toBe(firstJson.booking.id);
    expect(mockDb._bookings).toHaveLength(1);
    expect(mockNotify).toHaveBeenCalledTimes(1);

    // Same traveler reuses same key with modified durationHours, notes, or displayCurrency -> 409 conflict
    for (const mutated of [
      { ...payload, durationHours: 6 },
      { ...payload, notes: "Extra spicy hotpot" },
      { ...payload, displayCurrency: "EUR" },
    ]) {
      const mismatch = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": key },
          body: JSON.stringify(mutated),
        })
      );
      expect(mismatch.status).toBe(409);
      expect((await mismatch.json()).code).toBe("IDEMPOTENCY_CONFLICT");
    }
  });

  it("allows two different travelers to use the exact same Idempotency-Key independently", async () => {
    const sharedKey = "shared-idem-key-across-users-999";
    const targetDate = futureDateStr(25);

    authAs("trav-A");
    const resA = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": sharedKey },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: targetDate,
          startTime: "09:00",
          durationHours: 3,
          guests: 2,
        }),
      })
    );
    expect(resA.status).toBe(201);

    authAs("trav-B");
    const resB = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": sharedKey },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: targetDate,
          startTime: "13:30",
          durationHours: 3,
          guests: 2,
        }),
      })
    );
    expect(resB.status).toBe(201);
    expect(mockDb._bookings).toHaveLength(2);
    expect(mockDb._bookings[0].travelerId).toBe("trav-A");
    expect(mockDb._bookings[1].travelerId).toBe("trav-B");
  });

  it("recovers cleanly outside aborted transaction on P2002 bookingCode collisions (bounded) and concurrent idempotency races", async () => {
    authAs("trav-A");
    const targetDate = futureDateStr(30);
    mockDb._setForcedBookingCodeCollisions(2);

    const okRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "collision-retry-key-0001",
        },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: targetDate,
          startTime: "09:00",
          durationHours: 4,
          guests: 2,
        }),
      })
    );
    expect(okRes.status).toBe(201);
    expect(mockDb._bookings).toHaveLength(1);

    // Exhausting all 3 bookingCode attempts fails safely with 500 (bounded retries)
    mockDb._setForcedBookingCodeCollisions(5);
    const exhaustedRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "collision-retry-key-0002",
        },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: futureDateStr(31),
          startTime: "09:00",
          durationHours: 4,
          guests: 2,
        }),
      })
    );
    expect(exhaustedRes.status).toBe(500);
    mockDb._setForcedBookingCodeCollisions(0);

    // Concurrent P2002 on (travelerId, idempotencyKey) recovers outside rolled-back tx (no 25P02!)
    mockDb._setForcedIdempotencyRaceOnce(true);
    const raceReplayRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "collision-retry-key-0001",
        },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: targetDate,
          startTime: "09:00",
          durationHours: 4,
          guests: 2,
        }),
      })
    );
    expect(raceReplayRes.status).toBe(200);
    expect(raceReplayRes.headers.get("X-Idempotent-Replay")).toBe("true");

    // Concurrent P2002 with mismatched params recovers outside rolled-back tx and returns 409
    mockDb._setForcedIdempotencyRaceOnce(true);
    const raceConflictRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "collision-retry-key-0001",
        },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: targetDate,
          startTime: "09:00",
          durationHours: 6,
          guests: 2,
        }),
      })
    );
    expect(raceConflictRes.status).toBe(409);
    expect((await raceConflictRes.json()).code).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("serializes concurrent overlapping requests under Host row lock so strictly 1 succeeds and all others return 409", async () => {
    authAs("trav-A");
    const targetDate = futureDateStr(35);

    const requests = Array.from({ length: 5 }, (_, idx) =>
      bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": `concurrent-overlap-key-000${idx}`,
          },
          body: JSON.stringify({
            hostId: "host-sh-1",
            date: targetDate,
            startTime: "09:00",
            durationHours: 4,
            guests: 2,
          }),
        })
      )
    );

    const responses = await Promise.all(requests);
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(mockDb._bookings).toHaveLength(1);
  });

  it("still replays matching idempotent retry (200) and rejects param mismatch (409) AFTER service start time passes", async () => {
    vi.useFakeTimers();
    try {
      // 1. Submit 5 seconds BEFORE 09:00 Beijing Time service start
      vi.setSystemTime(new Date("2027-03-01T08:59:55+08:00"));
      authAs("trav-A");
      const key = "post-start-replay-key-0001";
      const payload = {
        hostId: "host-sh-1",
        date: "2027-03-01",
        startTime: "09:00",
        durationHours: 4,
        guests: 2,
        displayCurrency: "USD",
        notes: "Arrive on time",
      };

      const createdRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": key },
          body: JSON.stringify(payload),
        })
      );
      expect(createdRes.status).toBe(201);
      const createdJson = await createdRes.json();

      // 2. Advance wall clock to 5 minutes AFTER service start time
      vi.setSystemTime(new Date("2027-03-01T09:05:00+08:00"));

      // Same key + same params -> MUST replay 200 (NOT 400 PAST_SERVICE_TIME)
      const replayRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": key },
          body: JSON.stringify(payload),
        })
      );
      expect(replayRes.status).toBe(200);
      expect(replayRes.headers.get("X-Idempotent-Replay")).toBe("true");
      expect((await replayRes.json()).booking.id).toBe(createdJson.booking.id);

      // Same key + changed notes -> MUST reject 409 IDEMPOTENCY_CONFLICT (NOT 400)
      const mismatchRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": key },
          body: JSON.stringify({ ...payload, notes: "Changed after start" }),
        })
      );
      expect(mismatchRes.status).toBe(409);
      expect((await mismatchRes.json()).code).toBe("IDEMPOTENCY_CONFLICT");

      // Brand-new key for already-started slot -> MUST reject 400 PAST_SERVICE_TIME
      const newPastRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": "post-start-brand-new-key-0002",
          },
          body: JSON.stringify(payload),
        })
      );
      expect(newPastRes.status).toBe(400);
      expect((await newPastRes.json()).code).toBe("PAST_SERVICE_TIME");
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails closed when Host availabilitySlotsJson is empty, malformed JSON, non-array, or contains invalid times", async () => {
    authAs("trav-A");
    const targetDate = futureDateStr(40);

    // 1. Empty slots array -> MUST reject 400 HOST_NO_AVAILABLE_SLOTS (never fail open)
    mockDb._hostRecord.availabilitySlotsJson = "[]";
    const emptySlotsRes = await bookingsPost(
      new Request("https://chinmate.netlify.app/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "fail-closed-slots-empty-0001",
        },
        body: JSON.stringify({
          hostId: "host-sh-1",
          date: targetDate,
          startTime: "09:00",
          durationHours: 4,
          guests: 2,
        }),
      })
    );
    expect(emptySlotsRes.status).toBe(400);
    expect((await emptySlotsRes.json()).code).toBe("HOST_NO_AVAILABLE_SLOTS");

    // 2. Malformed JSON / non-array / invalid clock entry -> MUST reject 400 HOST_AVAILABILITY_INVALID
    for (const [idx, badJson] of [
      "{not-valid-json",
      '{"09:00":true}',
      '["09:00","25:99"]',
    ].entries()) {
      mockDb._hostRecord.availabilitySlotsJson = badJson;
      const badRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": `fail-closed-slots-bad-000${idx}`,
          },
          body: JSON.stringify({
            hostId: "host-sh-1",
            date: targetDate,
            startTime: "09:00",
            durationHours: 4,
            guests: 2,
          }),
        })
      );
      expect(badRes.status).toBe(400);
      expect((await badRes.json()).code).toBe("HOST_AVAILABILITY_INVALID");
    }

    expect(mockDb._bookings).toHaveLength(0);
  });
});
