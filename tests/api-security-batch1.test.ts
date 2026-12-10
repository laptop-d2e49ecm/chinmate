import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockCookieStore, mockPrisma } = vi.hoisted(() => {
  const cookieMap = new Map<string, string>();
  const mockCookieStore = {
    get: vi.fn((name: string) => {
      const value = cookieMap.get(name);
      return value !== undefined ? { name, value } : undefined;
    }),
    set: vi.fn((name: string, value: string) => {
      cookieMap.set(name, value);
    }),
    delete: vi.fn((name: string) => {
      cookieMap.delete(name);
    }),
    _map: cookieMap,
  };

  const mockPrisma = {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    hostProfile: {
      findUnique: vi.fn(),
    },
    bookingRequest: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    bookingOperationIdempotency: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    bookingAuditEvent: {
      create: vi.fn(),
    },
  };
  mockPrisma.$transaction.mockImplementation(
    async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => cb(mockPrisma)
  );

  return { mockCookieStore, mockPrisma };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => mockCookieStore),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

import { createSessionToken, getCurrentUser, setSessionCookie } from "@/lib/auth";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as demoLoginPost } from "@/app/api/auth/demo-login/route";
import { GET as bookingsGet, POST as bookingsPost } from "@/app/api/bookings/route";
import { PATCH as bookingStatusPatch } from "@/app/api/bookings/[id]/status/route";

const PROD_SECRET = crypto.randomBytes(32).toString("hex");
const DEMO_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_POOLER_URL =
  "postgresql://postgres.testref1234567890:TestPass99@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres";
const PROD_POOLER_URL =
  "postgresql://postgres.prodref9876543210:ProdPass88@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres";

const originalEnv = { ...process.env };

function setProdEnv() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("CHINMATE_RUNTIME_MODE", "production");
  vi.stubEnv("CHINMATE_DB_ENV", "production");
  vi.stubEnv("DATABASE_URL", PROD_POOLER_URL);
  vi.stubEnv("SESSION_SECRET", PROD_SECRET);
  vi.stubEnv("ALLOW_DEMO_AUTH", "");
  vi.stubEnv("ALLOW_DEMO_PAYMENTS", "");
  vi.stubEnv("DEMO_ALLOWED_DB_HOST", "");
  vi.stubEnv("DEMO_ALLOWED_SUPABASE_PROJECT_REF", "");
}

function setVerifiedDemoEnv() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("CHINMATE_RUNTIME_MODE", "demo");
  vi.stubEnv("CHINMATE_DB_ENV", "test");
  vi.stubEnv("DATABASE_URL", TEST_POOLER_URL);
  vi.stubEnv("DEMO_ALLOWED_DB_HOST", "aws-1-ap-southeast-1.pooler.supabase.com");
  vi.stubEnv("DEMO_ALLOWED_SUPABASE_PROJECT_REF", "testref1234567890");
  vi.stubEnv("ALLOW_DEMO_AUTH", "true");
  vi.stubEnv("ALLOW_DEMO_PAYMENTS", "true");
  vi.stubEnv("SESSION_SECRET", DEMO_SECRET);
}

function authenticateAs(user: {
  id: string;
  email: string;
  preferredName: string;
  role: string;
}) {
  const token = createSessionToken(user.id, user.role);
  mockCookieStore._map.set("chinmate_session", token);
  mockPrisma.user.findUnique.mockResolvedValue(user);
}

describe("Batch 1: API Security Controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => cb(mockPrisma)
    );
    mockPrisma.$queryRaw.mockResolvedValue([{ id: "host-profile-A" }]);
    mockCookieStore._map.clear();
    setProdEnv();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    process.env = { ...originalEnv };
  });

  describe("Demo session blocking in production & reserved domain registration", () => {
    it("blocks stale demo admin session cookie in getCurrentUser() under production mode", async () => {
      authenticateAs({
        id: "admin-demo-1",
        email: "admin@chinmate.demo",
        preferredName: "Spencer (Admin)",
        role: "ADMIN",
      });

      const user = await getCurrentUser();
      expect(user).toBeNull();
    });

    it("rejects session cookie signed with independent demo secret when verified in production", async () => {
      setVerifiedDemoEnv();
      const demoSignedToken = createSessionToken("real-user-1", "TRAVELER");
      mockCookieStore._map.set("chinmate_session", demoSignedToken);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: "real-user-1",
        email: "alice@example.com",
        preferredName: "Alice",
        role: "TRAVELER",
      });

      // Switch to production with independent PROD_SECRET
      setProdEnv();
      const user = await getCurrentUser();
      expect(user).toBeNull();
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
    });

    it("blocks stale demo session when demo mode points to wrong Supabase project ref", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      setVerifiedDemoEnv();
      process.env.DATABASE_URL = PROD_POOLER_URL; // Wrong project ref

      authenticateAs({
        id: "admin-demo-1",
        email: "admin@chinmate.demo",
        preferredName: "Spencer (Admin)",
        role: "ADMIN",
      });

      const user = await getCurrentUser();
      expect(user).toBeNull();
      warnSpy.mockRestore();
    });

    it("allows real non-demo user session in production mode", async () => {
      authenticateAs({
        id: "real-user-1",
        email: "alice@example.com",
        preferredName: "Alice",
        role: "TRAVELER",
      });

      const user = await getCurrentUser();
      expect(user?.id).toBe("real-user-1");
    });

    it("always enforces Secure cookie attribute in production with no bypass env var", async () => {
      setProdEnv();
      vi.stubEnv("ALLOW_INSECURE_LOCAL_COOKIE", "true");
      await setSessionCookie("real-user-1", "TRAVELER");
      expect(mockCookieStore.set).toHaveBeenCalledWith(
        "chinmate_session",
        expect.any(String),
        expect.objectContaining({
          httpOnly: true,
          sameSite: "lax",
          secure: true,
        })
      );
    });

    it("rejects @chinmate.demo login in production mode with 403", async () => {
      const req = new Request("https://chinmate.netlify.app/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin@chinmate.demo",
          password: "demo1234",
        }),
      });
      const res = await loginPost(req);
      expect(res.status).toBe(403);
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
    });

    it("rejects registering reserved @chinmate.demo and *.chinmate.demo domains in all modes", async () => {
      setVerifiedDemoEnv();
      for (const email of ["new@chinmate.demo", "ops@sub.chinmate.demo"]) {
        const req = new Request("https://chinmate.netlify.app/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            preferredName: "Attacker",
            email,
            password: "StrongPassword123",
          }),
        });
        const res = await registerPost(req);
        expect(res.status).toBe(403);
      }
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/auth/demo-login server-side demo authentication", () => {
    it("blocks demo-login in production mode (403) without touching DB or setting cookie", async () => {
      const req = new Request("https://chinmate.netlify.app/api/auth/demo-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "ADMIN" }),
      });
      const res = await demoLoginPost(req);
      expect(res.status).toBe(403);
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
      expect(mockCookieStore.set).not.toHaveBeenCalled();
    });

    it("blocks demo-login when DB project ref mismatches or ALLOW_DEMO_AUTH is disabled (403)", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      setVerifiedDemoEnv();
      vi.stubEnv("DATABASE_URL", PROD_POOLER_URL);

      const badDbRes = await demoLoginPost(
        new Request("https://chinmate.netlify.app/api/auth/demo-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "TRAVELER" }),
        })
      );
      expect(badDbRes.status).toBe(403);

      setVerifiedDemoEnv();
      vi.stubEnv("ALLOW_DEMO_AUTH", "false");
      const disabledRes = await demoLoginPost(
        new Request("https://chinmate.netlify.app/api/auth/demo-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "HOST" }),
        })
      );
      expect(disabledRes.status).toBe(403);
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it("rejects invalid role and malformed JSON with 400 in verified demo mode", async () => {
      setVerifiedDemoEnv();

      const invalidRoleRes = await demoLoginPost(
        new Request("https://chinmate.netlify.app/api/auth/demo-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "SUPERUSER" }),
        })
      );
      expect(invalidRoleRes.status).toBe(400);

      const badJsonRes = await demoLoginPost(
        new Request("https://chinmate.netlify.app/api/auth/demo-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{invalid-json",
        })
      );
      expect(badJsonRes.status).toBe(400);
    });

    it("authenticates mapped demo account ONLY in verified demo env and rejects tampered DB records", async () => {
      setVerifiedDemoEnv();
      mockPrisma.user.findUnique.mockResolvedValue({
        id: "admin-demo-1",
        email: "admin@chinmate.demo",
        preferredName: "Spencer (Admin)",
        role: "ADMIN",
      });

      const okRes = await demoLoginPost(
        new Request("https://chinmate.netlify.app/api/auth/demo-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "ADMIN" }),
        })
      );
      expect(okRes.status).toBe(200);
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { email: "admin@chinmate.demo" } })
      );
      expect(mockCookieStore.set).toHaveBeenCalledWith(
        "chinmate_session",
        expect.any(String),
        expect.objectContaining({ httpOnly: true, sameSite: "lax", secure: true })
      );

      // Fail-closed if DB record role doesn't match requested role
      mockCookieStore.set.mockClear();
      mockPrisma.user.findUnique.mockResolvedValue({
        id: "tampered-1",
        email: "real@example.com",
        preferredName: "Real User",
        role: "ADMIN",
      });
      const tamperedRes = await demoLoginPost(
        new Request("https://chinmate.netlify.app/api/auth/demo-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "ADMIN" }),
        })
      );
      expect(tamperedRes.status).toBe(403);
      expect(mockCookieStore.set).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/bookings role authorization", () => {
    const validBookingBody = {
      hostId: "host-profile-A",
      date: "2026-12-28",
      startTime: "09:00",
      durationHours: 4,
      guests: 2,
      displayCurrency: "USD",
      notes: "City walk",
    };

    it("blocks HOST, ADMIN, and unknown roles from creating traveler bookings (403)", async () => {
      for (const role of ["HOST", "ADMIN", "SUPERUSER"]) {
        authenticateAs({
          id: `user-${role}`,
          email: `${role.toLowerCase()}@example.com`,
          preferredName: role,
          role,
        });

        const res = await bookingsPost(
          new Request("https://chinmate.netlify.app/api/bookings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(validBookingBody),
          })
        );
        expect(res.status).toBe(403);
      }
      expect(mockPrisma.bookingRequest.create).not.toHaveBeenCalled();
    });

    it("allows TRAVELER to create a booking (201), rejects self-booking (403), and returns 400 on malformed JSON", async () => {
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });

      const badJsonRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": "batch1-role-check-bad-json-001",
          },
          body: "{bad-json",
        })
      );
      expect(badJsonRes.status).toBe(400);

      // Defense-in-depth: block self-booking if host.userId === user.id
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(null);
      mockPrisma.hostProfile.findUnique.mockResolvedValue({
        id: "host-profile-A",
        userId: "trav-A",
        status: "APPROVED",
        minHours: 3,
        maxHours: 8,
        maxGuests: 4,
        hourlyRateCny: 160,
        availabilitySlotsJson: JSON.stringify(["09:00", "13:30"]),
        bookings: [],
      });
      const selfRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": "batch1-role-check-self-book-002",
          },
          body: JSON.stringify(validBookingBody),
        })
      );
      expect(selfRes.status).toBe(403);

      // Normal traveler booking succeeds
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(null);
      mockPrisma.hostProfile.findUnique.mockResolvedValue({
        id: "host-profile-A",
        userId: "host-user-A",
        status: "APPROVED",
        minHours: 3,
        maxHours: 8,
        maxGuests: 4,
        hourlyRateCny: 160,
        availabilitySlotsJson: JSON.stringify(["09:00", "13:30"]),
        bookings: [],
      });
      mockPrisma.bookingRequest.create.mockResolvedValue({
        id: "booking-new-1",
        bookingCode: "CM-20261210-ABC234",
        date: validBookingBody.date,
        startTime: validBookingBody.startTime,
        durationHours: validBookingBody.durationHours,
        guests: validBookingBody.guests,
        totalCny: 640,
        depositCny: 192,
        balanceCny: 448,
        notes: validBookingBody.notes,
        status: "SUBMITTED",
        host: {
          displayName: "Claire Lin",
          city: { nameZh: "上海" },
        },
      });
      const okRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": "batch1-role-check-valid-book-003",
          },
          body: JSON.stringify(validBookingBody),
        })
      );
      expect(okRes.status).toBe(201);
      expect(mockPrisma.bookingRequest.create).toHaveBeenCalledTimes(1);
    });
  });

  describe("GET /api/bookings object-level authorization", () => {
    it("scopes TRAVELER bookings strictly to own travelerId", async () => {
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValue([]);

      const res = await bookingsGet();
      expect(res.status).toBe(200);
      expect(mockPrisma.bookingRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { travelerId: "trav-A" } })
      );
    });

    it("scopes HOST bookings strictly to assigned hostProfile.id", async () => {
      authenticateAs({
        id: "host-user-A",
        email: "host-a@example.com",
        preferredName: "Host A",
        role: "HOST",
      });
      mockPrisma.hostProfile.findUnique.mockResolvedValue({ id: "host-profile-A" });
      mockPrisma.bookingRequest.findMany.mockResolvedValue([]);

      const res = await bookingsGet();
      expect(res.status).toBe(200);
      expect(mockPrisma.bookingRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { hostId: "host-profile-A" } })
      );
    });

    it("returns empty array without querying all bookings if HOST has no hostProfile", async () => {
      authenticateAs({
        id: "host-user-orphan",
        email: "orphan-host@example.com",
        preferredName: "Orphan Host",
        role: "HOST",
      });
      mockPrisma.hostProfile.findUnique.mockResolvedValue(null);

      const res = await bookingsGet();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ bookings: [] });
      expect(mockPrisma.bookingRequest.findMany).not.toHaveBeenCalled();
    });

    it("allows ONLY ADMIN to view all bookings and rejects unknown roles with 403", async () => {
      authenticateAs({
        id: "admin-real",
        email: "ops@example.com",
        preferredName: "Real Admin",
        role: "ADMIN",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValue([]);
      const adminRes = await bookingsGet();
      expect(adminRes.status).toBe(200);
      expect(mockPrisma.bookingRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} })
      );

      authenticateAs({
        id: "weird-1",
        email: "weird@example.com",
        preferredName: "Weird",
        role: "SUPERUSER",
      });
      const weirdRes = await bookingsGet();
      expect(weirdRes.status).toBe(403);
    });
  });

  describe("PATCH /api/bookings/[id]/status ownership, role matrix & payment forgery block", () => {
    const sampleBooking = {
      id: "booking-1",
      travelerId: "trav-A",
      status: "CONFIRMED",
      escrowStatus: "NONE",
      totalCny: 640,
      depositCny: 192,
      balanceCny: 448,
      paidAmountCny: 0,
      paidAmountBackfillUncertain: false,
      refundAmountCny: 0,
      disputeOutcome: "NONE",
      cancelRequestStatus: "NONE",
      settledBy: null,
      settledAt: null,
      settlementNote: "",
      date: "2026-12-25",
      startTime: "09:00",
      host: {
        userId: "host-user-A",
        city: { slug: "shanghai" },
      },
    };

    it("blocks Traveler B from mutating Traveler A's booking (403)", async () => {
      authenticateAs({
        id: "trav-B",
        email: "trav-b@example.com",
        preferredName: "Traveler B",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(sampleBooking);

      const req = new Request("https://chinmate.netlify.app/api/bookings/booking-1/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nextStatus: "CANCELLED" }),
      });
      const res = await bookingStatusPatch(req, {
        params: Promise.resolve({ id: "booking-1" }),
      });
      expect(res.status).toBe(403);
      expect(mockPrisma.bookingRequest.update).not.toHaveBeenCalled();
    });

    it("blocks Host B from confirming Host A's booking (403)", async () => {
      authenticateAs({
        id: "host-user-B",
        email: "host-b@example.com",
        preferredName: "Host B",
        role: "HOST",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue({
        ...sampleBooking,
        status: "SUBMITTED",
      });

      const req = new Request("https://chinmate.netlify.app/api/bookings/booking-1/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nextStatus: "CONFIRMED" }),
      });
      const res = await bookingStatusPatch(req, {
        params: Promise.resolve({ id: "booking-1" }),
      });
      expect(res.status).toBe(403);
      expect(mockPrisma.bookingRequest.update).not.toHaveBeenCalled();
    });

    it("blocks Traveler A from forging DEPOSIT_PAID or BALANCE_PAID in production (403)", async () => {
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(sampleBooking);

      const depReq = new Request(
        "https://chinmate.netlify.app/api/bookings/booking-1/status",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nextStatus: "DEPOSIT_PAID" }),
        }
      );
      const depRes = await bookingStatusPatch(depReq, {
        params: Promise.resolve({ id: "booking-1" }),
      });
      expect(depRes.status).toBe(403);
      expect((await depRes.json()).code).toBe("PAYMENT_FORGERY_BLOCKED");

      mockPrisma.bookingRequest.findUnique.mockResolvedValue({
        ...sampleBooking,
        status: "DEPOSIT_PAID",
      });
      const balReq = new Request(
        "https://chinmate.netlify.app/api/bookings/booking-1/status",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nextStatus: "BALANCE_PAID" }),
        }
      );
      const balRes = await bookingStatusPatch(balReq, {
        params: Promise.resolve({ id: "booking-1" }),
      });
      expect(balRes.status).toBe(403);
      expect((await balRes.json()).code).toBe("PAYMENT_FORGERY_BLOCKED");
      expect(mockPrisma.bookingRequest.update).not.toHaveBeenCalled();
    });

    it("blocks payment forgery even if demo flags are set when DB identity mismatches", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      setVerifiedDemoEnv();
      process.env.DATABASE_URL = PROD_POOLER_URL; // Mismatched project ref

      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(sampleBooking);

      const req = new Request(
        "https://chinmate.netlify.app/api/bookings/booking-1/status",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nextStatus: "DEPOSIT_PAID" }),
        }
      );
      const res = await bookingStatusPatch(req, {
        params: Promise.resolve({ id: "booking-1" }),
      });
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("PAYMENT_FORGERY_BLOCKED");
      warnSpy.mockRestore();
    });

    it("allows simulated DEPOSIT_PAID ONLY in verified isolated test/demo environment", async () => {
      setVerifiedDemoEnv();
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(sampleBooking);
      mockPrisma.bookingOperationIdempotency.findUnique.mockResolvedValue(null);
      mockPrisma.bookingOperationIdempotency.create.mockResolvedValue({ id: "op-rec-1" });
      mockPrisma.bookingAuditEvent.create.mockResolvedValue({ id: "aud-1" });
      mockPrisma.bookingRequest.update.mockResolvedValue({
        ...sampleBooking,
        status: "DEPOSIT_PAID",
        escrowStatus: "DEPOSIT_HELD",
        paidAmountCny: 192,
      });

      const req = new Request(
        "https://chinmate.netlify.app/api/bookings/booking-1/status",
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": "batch1-demo-deposit-key-0001",
          },
          body: JSON.stringify({ nextStatus: "DEPOSIT_PAID" }),
        }
      );
      const res = await bookingStatusPatch(req, {
        params: Promise.resolve({ id: "booking-1" }),
      });
      expect(res.status).toBe(200);
      expect(mockPrisma.bookingRequest.update).toHaveBeenCalledTimes(1);
    });

    it("blocks Traveler from disallowed role transition (CONFIRMED), blocks ADMIN payment forgery in prod, and returns 400 on malformed JSON", async () => {
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue({
        ...sampleBooking,
        status: "SUBMITTED",
      });
      const roleRes = await bookingStatusPatch(
        new Request("https://chinmate.netlify.app/api/bookings/booking-1/status", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nextStatus: "CONFIRMED" }),
        }),
        { params: Promise.resolve({ id: "booking-1" }) }
      );
      expect(roleRes.status).toBe(403);

      const badJsonRes = await bookingStatusPatch(
        new Request("https://chinmate.netlify.app/api/bookings/booking-1/status", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: "{not-json",
        }),
        { params: Promise.resolve({ id: "booking-1" }) }
      );
      expect(badJsonRes.status).toBe(400);

      authenticateAs({
        id: "admin-real",
        email: "ops@example.com",
        preferredName: "Admin",
        role: "ADMIN",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(sampleBooking);
      const adminPayRes = await bookingStatusPatch(
        new Request("https://chinmate.netlify.app/api/bookings/booking-1/status", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nextStatus: "DEPOSIT_PAID" }),
        }),
        { params: Promise.resolve({ id: "booking-1" }) }
      );
      expect(adminPayRes.status).toBe(403);
      expect((await adminPayRes.json()).code).toBe("PAYMENT_FORGERY_BLOCKED");
    });
  });
});
