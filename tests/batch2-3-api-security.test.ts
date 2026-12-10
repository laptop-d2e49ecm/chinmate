import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "crypto";

const { mockCookieStore, mockPrisma, mockTransitionBookingStatus } = vi.hoisted(
  () => ({
    mockCookieStore: {
      get: vi.fn(),
      set: vi.fn(),
      delete: vi.fn(),
    },
    mockPrisma: {
      user: {
        findUnique: vi.fn(),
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
      bookingMessage: {
        findMany: vi.fn(),
        create: vi.fn(),
      },
      $queryRaw: vi.fn(),
      $transaction: vi.fn(),
    },
    mockTransitionBookingStatus: vi.fn(),
  })
);

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => mockCookieStore),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/lib/notify", () => ({
  notifyOpsNewBooking: vi.fn(async () => undefined),
}));

vi.mock("@/lib/booking-status-service", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/lib/booking-status-service")
  >();
  return {
    ...actual,
    transitionBookingStatus: mockTransitionBookingStatus,
  };
});

import { createSessionToken } from "@/lib/auth";
import { BookingStatusHttpError } from "@/lib/booking-status-service";
import {
  GET as bookingsGet,
  POST as bookingsPost,
} from "@/app/api/bookings/route";
import { PATCH as bookingStatusPatch } from "@/app/api/bookings/[id]/status/route";
import {
  GET as bookingMessagesGet,
  POST as bookingMessagesPost,
} from "@/app/api/bookings/[id]/messages/route";

const TEST_SECRET = crypto.randomBytes(32).toString("hex");
const TEST_DB_URL =
  "postgresql://postgres.testref123456:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres";
const VALID_IDEM_KEY = "batch23-api-sec-idem-key-0001";

function authenticateAs(user: {
  id: string;
  email: string;
  preferredName: string;
  role: string;
}) {
  const token = createSessionToken(user.id, user.role);
  mockCookieStore.get.mockReturnValue({ value: token });
  mockPrisma.user.findUnique.mockResolvedValue(user);
}

function setProductionEnv() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("SESSION_SECRET", TEST_SECRET);
  vi.stubEnv("CHINMATE_RUNTIME_MODE", "production");
  vi.stubEnv("ALLOW_DEMO_AUTH", "false");
  vi.stubEnv("ALLOW_DEMO_PAYMENTS", "false");
  vi.stubEnv("DEMO_ALLOWED_DB_HOST", "");
  vi.stubEnv("DEMO_ALLOWED_SUPABASE_PROJECT_REF", "");
  vi.stubEnv("DATABASE_URL", TEST_DB_URL);
}

function setVerifiedDemoEnv() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("SESSION_SECRET", TEST_SECRET);
  vi.stubEnv("CHINMATE_RUNTIME_MODE", "demo");
  vi.stubEnv("CHINMATE_DB_ENV", "test");
  vi.stubEnv("ALLOW_DEMO_AUTH", "true");
  vi.stubEnv("ALLOW_DEMO_PAYMENTS", "true");
  vi.stubEnv(
    "DEMO_ALLOWED_DB_HOST",
    "aws-0-ap-southeast-1.pooler.supabase.com"
  );
  vi.stubEnv("DEMO_ALLOWED_SUPABASE_PROJECT_REF", "testref123456");
  vi.stubEnv("DATABASE_URL", TEST_DB_URL);
}

function makeRichBookingRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "booking-rich-1",
    bookingCode: "CM-20261225-ABC234",
    travelerId: "trav-A",
    hostId: "host-profile-A",
    date: "2027-06-15",
    startTime: "09:00",
    durationHours: 4,
    guests: 2,
    totalCny: 800,
    depositCny: 240,
    balanceCny: 560,
    paidAmountCny: 800,
    paidAmountBackfillUncertain: false,
    refundAmountCny: 0,
    displayCurrency: "USD",
    notes: "City walk",
    status: "BALANCE_PAID",
    escrowStatus: "FULL_HELD",
    disputeReason: "",
    disputeOutcome: "NONE",
    disputeResolutionNote: "",
    disputeResolvedBy: "admin-internal-id-1",
    disputeResolvedAt: null,
    cancelRequestStatus: "NONE",
    cancelRequestReason: "",
    cancelRequestedAt: null,
    cancelReviewedBy: "admin-internal-id-2",
    cancelReviewedAt: null,
    cancelReviewNote: "",
    reassignmentRequired: true,
    settledBy: "admin-internal-id-3",
    settledAt: null,
    settlementNote: "Internal finance ledger ref #9981",
    reconciledBy: "admin-internal-id-4",
    reconciledAt: new Date("2026-12-01T00:00:00Z"),
    reconciliationNote: "Internal bank statement reconciliation evidence",
    idempotencyKey: "traveler-secret-create-idem-key-9999",
    meetingPointEn: "Nanjing East Road Exit 2",
    meetingPointZh: "南京东路2号口",
    driverNoteZh: "",
    host: {
      id: "host-profile-A",
      userId: "host-user-A",
      displayName: "Claire Lin",
      city: { slug: "shanghai", nameEn: "Shanghai", nameZh: "上海" },
    },
    traveler: {
      id: "trav-A",
      preferredName: "Traveler A",
      email: "trav-a@example.com",
    },
    messages: [],
    ...overrides,
  };
}

describe("Batch 2.3 API & Tamper-Proofing Security Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setProductionEnv();
    mockCookieStore.get.mockReturnValue(undefined);
    mockPrisma.$queryRaw.mockResolvedValue([{ id: "host-profile-A" }]);
    mockPrisma.$transaction.mockImplementation(
      async (fn: (tx: typeof mockPrisma) => Promise<unknown>) => fn(mockPrisma)
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("1. Authentication, role authorization & cross-user isolation", () => {
    it("returns 401 when unauthenticated on bookings, status, and messages endpoints", async () => {
      expect((await bookingsGet()).status).toBe(401);
      expect(
        (
          await bookingsPost(
            new Request("https://chinmate.netlify.app/api/bookings", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({}),
            })
          )
        ).status
      ).toBe(401);
      expect(
        (
          await bookingStatusPatch(
            new Request(
              "https://chinmate.netlify.app/api/bookings/booking-1/status",
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "HOST_ACCEPT" }),
              }
            ),
            { params: Promise.resolve({ id: "booking-1" }) }
          )
        ).status
      ).toBe(401);
      expect(
        (
          await bookingMessagesGet(
            new Request(
              "https://chinmate.netlify.app/api/bookings/booking-1/messages"
            ),
            { params: Promise.resolve({ id: "booking-1" }) }
          )
        ).status
      ).toBe(401);
      expect(
        (
          await bookingMessagesPost(
            new Request(
              "https://chinmate.netlify.app/api/bookings/booking-1/messages",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content: "hello" }),
              }
            ),
            { params: Promise.resolve({ id: "booking-1" }) }
          )
        ).status
      ).toBe(401);
    });

    it("rejects unknown role and cross-user status/message access with 403", async () => {
      authenticateAs({
        id: "user-weird",
        email: "weird@example.com",
        preferredName: "Weird",
        role: "SUPERADMIN",
      });
      const weirdStatusRes = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({ action: "HOST_ACCEPT" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(weirdStatusRes.status).toBe(403);

      // Cross-user Traveler B cannot read or post messages on Traveler A's booking
      authenticateAs({
        id: "trav-B",
        email: "trav-b@example.com",
        preferredName: "Traveler B",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue({
        id: "booking-rich-1",
        travelerId: "trav-A",
        host: { userId: "host-user-A" },
      });
      const crossMsgGet = await bookingMessagesGet(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/messages"
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(crossMsgGet.status).toBe(403);

      const crossMsgPost = await bookingMessagesPost(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/messages",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: "intrusion" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(crossMsgPost.status).toBe(403);
      expect(mockPrisma.bookingMessage.create).not.toHaveBeenCalled();
    });
  });

  describe("2. POST /api/bookings anti-tampering, strict schema & unified replay shape", () => {
    const validBody = {
      hostId: "host-profile-A",
      date: "2027-06-15",
      startTime: "09:00",
      durationHours: 4,
      guests: 2,
      displayCurrency: "USD",
      notes: "Architecture tour",
    };

    beforeEach(() => {
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
    });

    it("explicitly rejects forged pricing, payment status, and identity fields with 400 FORBIDDEN_CLIENT_FIELDS", async () => {
      const tamperedPayloads = [
        { ...validBody, totalCny: 1 },
        { ...validBody, depositCny: 0, balanceCny: 1 },
        { ...validBody, paidAmountCny: 800 },
        { ...validBody, refundAmountCny: 800 },
        { ...validBody, status: "BALANCE_PAID" },
        { ...validBody, escrowStatus: "FULL_HELD" },
        { ...validBody, travelerId: "victim-traveler" },
        { ...validBody, userId: "victim-traveler", role: "ADMIN" },
        { ...validBody, idempotencyKey: "body-idem-override" },
        { ...validBody, settledBy: "admin-1" },
      ];

      for (const payload of tamperedPayloads) {
        const res = await bookingsPost(
          new Request("https://chinmate.netlify.app/api/bookings", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify(payload),
          })
        );
        expect(res.status).toBe(400);
        const json = await res.json();
        expect(json.code).toBe("FORBIDDEN_CLIENT_FIELDS");
      }

      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      expect(mockPrisma.bookingRequest.create).not.toHaveBeenCalled();
    });

    it("rejects unknown extra fields via .strict() and non-object JSON payloads with 400", async () => {
      const extraFieldRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": VALID_IDEM_KEY,
          },
          body: JSON.stringify({ ...validBody, unexpectedFlag: true }),
        })
      );
      expect(extraFieldRes.status).toBe(400);

      for (const raw of ["[]", '"string"', "123", "null"]) {
        const nonObjRes = await bookingsPost(
          new Request("https://chinmate.netlify.app/api/bookings", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: raw,
          })
        );
        expect(nonObjRes.status).toBe(400);
      }
      expect(mockPrisma.bookingRequest.create).not.toHaveBeenCalled();
    });

    it("returns replayed: false on 201 creation, replayed: true on 200 replay, 409 on payload conflict, and strips internal fields", async () => {
      const createdRecord = makeRichBookingRecord({
        status: "SUBMITTED",
        escrowStatus: "NONE",
        paidAmountCny: 0,
        notes: validBody.notes,
      });

      mockPrisma.bookingRequest.findUnique.mockResolvedValueOnce(null);
      mockPrisma.hostProfile.findUnique.mockResolvedValue({
        id: "host-profile-A",
        userId: "host-user-A",
        status: "APPROVED",
        minHours: 2,
        maxHours: 8,
        maxGuests: 4,
        hourlyRateCny: 200,
        availabilitySlotsJson: JSON.stringify(["09:00", "13:30"]),
        bookings: [],
      });
      mockPrisma.bookingRequest.create.mockResolvedValue(createdRecord);

      const firstRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": VALID_IDEM_KEY,
          },
          body: JSON.stringify(validBody),
        })
      );
      expect(firstRes.status).toBe(201);
      const firstJson = await firstRes.json();
      expect(firstJson.replayed).toBe(false);
      expect(firstJson.booking.idempotencyKey).toBeUndefined();
      expect(firstJson.booking.settledBy).toBeUndefined();
      expect(firstJson.booking.reconciledBy).toBeUndefined();
      expect(firstJson.booking.settlementNote).toBeUndefined();

      // Replay with same key & matching params -> 200 + replayed: true + X-Idempotent-Replay
      mockPrisma.bookingRequest.findUnique.mockResolvedValueOnce(createdRecord);
      const replayRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": VALID_IDEM_KEY,
          },
          body: JSON.stringify(validBody),
        })
      );
      expect(replayRes.status).toBe(200);
      expect(replayRes.headers.get("X-Idempotent-Replay")).toBe("true");
      const replayJson = await replayRes.json();
      expect(replayJson.replayed).toBe(true);
      expect(replayJson.booking.idempotencyKey).toBeUndefined();
      expect(replayJson.booking.reconciliationNote).toBeUndefined();

      // Same key with mismatched payload -> 409 IDEMPOTENCY_CONFLICT
      mockPrisma.bookingRequest.findUnique.mockResolvedValueOnce(createdRecord);
      const conflictRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": VALID_IDEM_KEY,
          },
          body: JSON.stringify({ ...validBody, notes: "Different notes" }),
        })
      );
      expect(conflictRes.status).toBe(409);
    });

    it("maps unexpected DB errors to sanitized 500 without leaking connection secrets", async () => {
      mockPrisma.bookingRequest.findUnique.mockRejectedValue(
        new Error(
          "FATAL: password authentication failed for postgresql://secret:pass@db.internal:5432/prod"
        )
      );

      const res = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": VALID_IDEM_KEY,
          },
          body: JSON.stringify(validBody),
        })
      );
      expect(res.status).toBe(500);
      const text = await res.text();
      expect(text).not.toContain("postgresql://");
      expect(text).not.toContain("secret");
      expect(text).not.toContain("FATAL");
    });
  });

  describe("3. PATCH /api/bookings/[id]/status validation, payment forgery priority & legacy boundary", () => {
    it("rejects invalid bookingId path parameters with 400 INVALID_BOOKING_ID", async () => {
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });

      for (const badId of ["", "   ", "bad id with spaces", "a".repeat(129), "id\nnewline"]) {
        const res = await bookingStatusPatch(
          new Request("https://chinmate.netlify.app/api/bookings/x/status", {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({ action: "TRAVELER_CANCEL" }),
          }),
          { params: Promise.resolve({ id: badId }) }
        );
        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("INVALID_BOOKING_ID");
      }
      expect(mockPrisma.bookingRequest.findUnique).not.toHaveBeenCalled();
    });

    it("prioritizes production PAYMENT_FORGERY_BLOCKED (403) before Zod validation and Idempotency-Key check", async () => {
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(
        makeRichBookingRecord({ status: "CONFIRMED", escrowStatus: "NONE", paidAmountCny: 0 })
      );

      // Missing Idempotency-Key AND containing forged paidAmountCny -> MUST still hit 403 PAYMENT_FORGERY_BLOCKED first
      for (const action of [
        "TRAVELER_SIMULATE_DEPOSIT_PAYMENT",
        "TRAVELER_SIMULATE_BALANCE_PAYMENT",
      ]) {
        const res = await bookingStatusPatch(
          new Request(
            "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action, paidAmountCny: 99999 }),
            }
          ),
          { params: Promise.resolve({ id: "booking-rich-1" }) }
        );
        expect(res.status).toBe(403);
        expect((await res.json()).code).toBe("PAYMENT_FORGERY_BLOCKED");
      }

      // Admin attempting simulated payment in prod also hits 403 PAYMENT_FORGERY_BLOCKED
      authenticateAs({
        id: "admin-1",
        email: "admin@example.com",
        preferredName: "Admin",
        role: "ADMIN",
      });
      const adminProdRes = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "TRAVELER_SIMULATE_DEPOSIT_PAYMENT" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(adminProdRes.status).toBe(403);
      expect((await adminProdRes.json()).code).toBe("PAYMENT_FORGERY_BLOCKED");
      expect(mockTransitionBookingStatus).not.toHaveBeenCalled();
    });

    it("blocks ADMIN from triggering simulated payments even in verified demo mode (403)", async () => {
      setVerifiedDemoEnv();
      authenticateAs({
        id: "admin-1",
        email: "admin@example.com",
        preferredName: "Admin",
        role: "ADMIN",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(
        makeRichBookingRecord({ status: "CONFIRMED", escrowStatus: "NONE", paidAmountCny: 0 })
      );

      const res = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({ action: "TRAVELER_SIMULATE_DEPOSIT_PAYMENT" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(res.status).toBe(403);
      expect(mockTransitionBookingStatus).not.toHaveBeenCalled();
    });

    it("enforces expanded FORBIDDEN_CLIENT_KEYS and action-specific strict Zod validation", async () => {
      setVerifiedDemoEnv();
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(
        makeRichBookingRecord()
      );

      // 1. Traveler attempting to inject amount/identity/escrow keys
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      const forbiddenInjections = [
        { action: "TRAVELER_SIMULATE_DEPOSIT_PAYMENT", paidAmountCny: 10 },
        { action: "TRAVELER_CANCEL", refundAmountCny: 800 },
        { action: "TRAVELER_CANCEL", totalCny: 100 },
        { action: "TRAVELER_CANCEL", depositCny: 0 },
        { action: "TRAVELER_CANCEL", balanceCny: 0 },
        { action: "TRAVELER_CANCEL", escrowStatus: "REFUNDED" },
        { action: "TRAVELER_CANCEL", status: "CANCELLED" },
        { action: "TRAVELER_CANCEL", userId: "admin-1" },
        { action: "TRAVELER_CANCEL", role: "ADMIN" },
        { action: "TRAVELER_CANCEL", travelerId: "trav-B" },
        { action: "TRAVELER_CANCEL", idempotencyKey: "forged-key" },
      ];
      for (const body of forbiddenInjections) {
        const res = await bookingStatusPatch(
          new Request(
            "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "Idempotency-Key": VALID_IDEM_KEY,
              },
              body: JSON.stringify(body),
            }
          ),
          { params: Promise.resolve({ id: "booking-rich-1" }) }
        );
        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("FORBIDDEN_CLIENT_FIELDS");
      }

      // 2. Host strict schemas: HOST_ACCEPT rejects extra field; HOST_REQUEST_CANCEL rejects blank reason
      authenticateAs({
        id: "host-user-A",
        email: "host-a@example.com",
        preferredName: "Host A",
        role: "HOST",
      });
      const hostExtraRes = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({ action: "HOST_ACCEPT", bonusField: "x" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(hostExtraRes.status).toBe(400);

      const hostBlankCancelReason = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({
              action: "HOST_REQUEST_CANCEL",
              cancelRequestReason: "   ",
            }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(hostBlankCancelReason.status).toBe(400);

      // 3. Admin strict schemas: ADMIN_APPROVE_HOST_CANCEL forbids refundPercent; ADMIN_RESOLVE_DISPUTE validates int 0..100; ADMIN_RECONCILE validates int >= 0
      authenticateAs({
        id: "admin-1",
        email: "admin@example.com",
        preferredName: "Admin",
        role: "ADMIN",
      });
      const adminHostCancelPercent = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({
              action: "ADMIN_APPROVE_HOST_CANCEL",
              reviewNote: "Verified host illness",
              refundPercent: 50,
            }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(adminHostCancelPercent.status).toBe(400);
      expect((await adminHostCancelPercent.json()).code).toBe(
        "FORBIDDEN_CLIENT_FIELDS"
      );

      for (const badAdminPayload of [
        {
          action: "ADMIN_RESOLVE_DISPUTE",
          refundPercent: 33.5,
          resolutionNote: "Float not allowed",
        },
        {
          action: "ADMIN_RESOLVE_DISPUTE",
          refundPercent: 101,
          resolutionNote: "Out of bounds",
        },
        {
          action: "ADMIN_RESOLVE_DISPUTE",
          refundPercent: 50,
          resolutionNote: "   ",
        },
        {
          action: "ADMIN_CONFIRM_SETTLEMENT",
          settlementNote: "",
        },
        {
          action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
          verifiedPaidAmountCny: -1,
          reconciliationNote: "Negative not allowed",
        },
        {
          action: "ADMIN_RECONCILE_HISTORICAL_PAYMENT",
          verifiedPaidAmountCny: 800,
          reconciliationNote: "   ",
        },
        {
          action: "ADMIN_REJECT_HOST_CANCEL",
          reviewNote: "ok",
          unknownExtra: 1,
        },
      ]) {
        const res = await bookingStatusPatch(
          new Request(
            "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "Idempotency-Key": VALID_IDEM_KEY,
              },
              body: JSON.stringify(badAdminPayload),
            }
          ),
          { params: Promise.resolve({ id: "booking-rich-1" }) }
        );
        expect(res.status).toBe(400);
      }

      expect(mockTransitionBookingStatus).not.toHaveBeenCalled();
    });

    it("blocks Host from directly cancelling paid/held/uncertain bookings via legacy nextStatus (403) and tightens legacy fields", async () => {
      authenticateAs({
        id: "host-user-A",
        email: "host-a@example.com",
        preferredName: "Host A",
        role: "HOST",
      });

      // Paid booking
      mockPrisma.bookingRequest.findUnique.mockResolvedValueOnce(
        makeRichBookingRecord({
          status: "DEPOSIT_PAID",
          escrowStatus: "DEPOSIT_HELD",
          paidAmountCny: 240,
        })
      );
      const paidCancelRes = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({ nextStatus: "CANCELLED" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(paidCancelRes.status).toBe(403);
      expect((await paidCancelRes.json()).code).toBe(
        "HOST_DIRECT_CANCEL_PAID_FORBIDDEN"
      );

      // Historical uncertain booking with paidAmountCny = 0 placeholder MUST NOT be treated as unpaid
      mockPrisma.bookingRequest.findUnique.mockResolvedValueOnce(
        makeRichBookingRecord({
          status: "CONFIRMED",
          escrowStatus: "NONE",
          paidAmountCny: 0,
          paidAmountBackfillUncertain: true,
        })
      );
      const uncertainHostCancelRes = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({ nextStatus: "CANCELLED" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(uncertainHostCancelRes.status).toBe(403);
      expect((await uncertainHostCancelRes.json()).code).toBe(
        "HOST_DIRECT_CANCEL_PAID_FORBIDDEN"
      );

      // Non-dispute legacy transition must reject extraneous disputeReason
      mockPrisma.bookingRequest.findUnique.mockResolvedValueOnce(
        makeRichBookingRecord({
          status: "SUBMITTED",
          escrowStatus: "NONE",
          paidAmountCny: 0,
        })
      );
      const legacyExtraDisputeReason = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({
              nextStatus: "CONFIRMED",
              disputeReason: "Should not be accepted on CONFIRMED",
            }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(legacyExtraDisputeReason.status).toBe(400);

      // Traveler paid legacy CANCELLED / REFUNDED must be rejected with 400 LEGACY_STATUS_TRANSITION_REJECTED
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(
        makeRichBookingRecord({
          status: "BALANCE_PAID",
          escrowStatus: "FULL_HELD",
          paidAmountCny: 800,
        })
      );
      for (const nextStatus of ["CANCELLED", "REFUNDED"]) {
        const res = await bookingStatusPatch(
          new Request(
            "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "Idempotency-Key": VALID_IDEM_KEY,
              },
              body: JSON.stringify({ nextStatus }),
            }
          ),
          { params: Promise.resolve({ id: "booking-rich-1" }) }
        );
        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe(
          "LEGACY_STATUS_TRANSITION_REJECTED"
        );
      }

      expect(mockTransitionBookingStatus).not.toHaveBeenCalled();
    });

    it("enforces Idempotency-Key format, forwards replay headers, and maps 409/500 errors cleanly", async () => {
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(
        makeRichBookingRecord()
      );

      // Missing / short / invalid characters
      for (const badKey of [null, "short-key", "invalid space key 123456", "k".repeat(129)]) {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (badKey !== null) headers["Idempotency-Key"] = badKey;

        const res = await bookingStatusPatch(
          new Request(
            "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
            {
              method: "PATCH",
              headers,
              body: JSON.stringify({ action: "TRAVELER_CANCEL" }),
            }
          ),
          { params: Promise.resolve({ id: "booking-rich-1" }) }
        );
        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("INVALID_IDEMPOTENCY_KEY");
      }

      // Replay response -> 200 + X-Idempotent-Replay: true + replayed: true
      mockTransitionBookingStatus.mockResolvedValueOnce({
        status: 200,
        replayed: true,
        body: {
          booking: makeRichBookingRecord({ status: "CANCELLED" }),
          operationId: "op_replay_1",
          replayed: true,
          fundsNotice: {
            isSimulated: true,
            paidAmountCny: 800,
            refundAmountCny: 800,
            remainingAmountCny: 0,
            message: "Simulated server ledger record only.",
          },
          auditEvents: [
            {
              id: "evt_1",
              bookingId: "booking-rich-1",
              operationId: "op_replay_1",
              eventType: "TRAVELER_CANCELLED",
              dimension: "FULFILLMENT",
              actorId: "trav-A",
              actorRole: "TRAVELER",
              fromValue: "BALANCE_PAID",
              toValue: "CANCELLED",
              amountCny: null,
              isSimulatedFunds: false,
              note: "",
            },
          ],
        },
      });
      const replayRes = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({ action: "TRAVELER_CANCEL" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(replayRes.status).toBe(200);
      expect(replayRes.headers.get("X-Idempotent-Replay")).toBe("true");
      const replayJson = await replayRes.json();
      expect(replayJson.replayed).toBe(true);

      // Idempotency conflict -> 409
      mockTransitionBookingStatus.mockRejectedValueOnce(
        new BookingStatusHttpError(
          409,
          "Idempotency-Key was already used with different request parameters.",
          "IDEMPOTENCY_CONFLICT"
        )
      );
      const conflictRes = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({ action: "TRAVELER_CANCEL" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(conflictRes.status).toBe(409);
      expect((await conflictRes.json()).code).toBe("IDEMPOTENCY_CONFLICT");

      // Unexpected DB exception -> sanitized 500
      mockTransitionBookingStatus.mockRejectedValueOnce(
        new Error("PrismaClientKnownRequestError: raw SQL details leaked here")
      );
      const errRes = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({ action: "TRAVELER_CANCEL" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(errRes.status).toBe(500);
      const errText = await errRes.text();
      expect(errText).not.toContain("PrismaClientKnownRequestError");
      expect(errText).not.toContain("raw SQL");
    });
  });

  describe("4. Role-based response sanitization & uncertain historical refund preview block", () => {
    it("sanitizes internal admin/idempotency fields for TRAVELER and HOST on GET /api/bookings, retains for ADMIN", async () => {
      const richRecord = makeRichBookingRecord();

      // TRAVELER
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValue([richRecord]);
      const travRes = await bookingsGet();
      expect(travRes.status).toBe(200);
      const travBooking = (await travRes.json()).bookings[0];
      expect(travBooking.idempotencyKey).toBeUndefined();
      expect(travBooking.reconciledBy).toBeUndefined();
      expect(travBooking.reconciledAt).toBeUndefined();
      expect(travBooking.reconciliationNote).toBeUndefined();
      expect(travBooking.settledBy).toBeUndefined();
      expect(travBooking.settlementNote).toBeUndefined();
      expect(travBooking.disputeResolvedBy).toBeUndefined();
      expect(travBooking.cancelReviewedBy).toBeUndefined();
      expect(travBooking.reassignmentRequired).toBeUndefined();
      // Business fields needed by UI remain present
      expect(travBooking.status).toBe("BALANCE_PAID");
      expect(travBooking.escrowStatus).toBe("FULL_HELD");
      expect(travBooking.paidAmountCny).toBe(800);

      // HOST
      authenticateAs({
        id: "host-user-A",
        email: "host-a@example.com",
        preferredName: "Host A",
        role: "HOST",
      });
      mockPrisma.hostProfile.findUnique.mockResolvedValue({
        id: "host-profile-A",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValue([richRecord]);
      const hostRes = await bookingsGet();
      expect(hostRes.status).toBe(200);
      const hostBooking = (await hostRes.json()).bookings[0];
      expect(hostBooking.idempotencyKey).toBeUndefined();
      expect(hostBooking.settledBy).toBeUndefined();
      expect(hostBooking.settlementNote).toBeUndefined();
      expect(hostBooking.reconciledBy).toBeUndefined();
      expect(hostBooking.reassignmentRequired).toBeUndefined();

      // ADMIN retains full operational fields
      authenticateAs({
        id: "admin-1",
        email: "admin@example.com",
        preferredName: "Admin",
        role: "ADMIN",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValue([richRecord]);
      const adminRes = await bookingsGet();
      expect(adminRes.status).toBe(200);
      const adminBooking = (await adminRes.json()).bookings[0];
      expect(adminBooking.idempotencyKey).toBe(
        "traveler-secret-create-idem-key-9999"
      );
      expect(adminBooking.settledBy).toBe("admin-internal-id-3");
      expect(adminBooking.settlementNote).toBe(
        "Internal finance ledger ref #9981"
      );
      expect(adminBooking.reconciledBy).toBe("admin-internal-id-4");
      expect(adminBooking.reconciliationNote).toBe(
        "Internal bank statement reconciliation evidence"
      );
      expect(adminBooking.reassignmentRequired).toBe(true);
    });

    it("sanitizes PATCH booking & auditEvents[].actorId for TRAVELER/HOST while retaining for ADMIN", async () => {
      const mockServiceResult = {
        status: 200,
        replayed: false,
        body: {
          booking: makeRichBookingRecord({ status: "CANCELLED" }),
          operationId: "op_1",
          replayed: false,
          fundsNotice: {
            isSimulated: true,
            paidAmountCny: 800,
            refundAmountCny: 800,
            remainingAmountCny: 0,
            message: "Simulated ledger.",
          },
          auditEvents: [
            {
              id: "evt_1",
              bookingId: "booking-rich-1",
              operationId: "op_1",
              eventType: "TEST_EVENT",
              dimension: "FULFILLMENT",
              actorId: "internal-actor-id-777",
              actorRole: "TRAVELER",
              fromValue: "BALANCE_PAID",
              toValue: "CANCELLED",
              amountCny: null,
              isSimulatedFunds: false,
              note: "",
            },
          ],
        },
      };

      // TRAVELER PATCH
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue(
        makeRichBookingRecord()
      );
      mockTransitionBookingStatus.mockResolvedValueOnce(mockServiceResult);

      const travPatch = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({ action: "TRAVELER_CANCEL" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(travPatch.status).toBe(200);
      const travPatchJson = await travPatch.json();
      expect(travPatchJson.booking.idempotencyKey).toBeUndefined();
      expect(travPatchJson.booking.settledBy).toBeUndefined();
      expect(travPatchJson.booking.reconciledBy).toBeUndefined();
      expect(travPatchJson.auditEvents[0].actorId).toBeUndefined();
      expect(travPatchJson.auditEvents[0].actorRole).toBe("TRAVELER");

      // ADMIN PATCH retains all fields including auditEvents[].actorId
      authenticateAs({
        id: "admin-1",
        email: "admin@example.com",
        preferredName: "Admin",
        role: "ADMIN",
      });
      mockTransitionBookingStatus.mockResolvedValueOnce(mockServiceResult);

      const adminPatch = await bookingStatusPatch(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/status",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": VALID_IDEM_KEY,
            },
            body: JSON.stringify({
              action: "ADMIN_CONFIRM_SETTLEMENT",
              settlementNote: "Verified ledger",
            }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(adminPatch.status).toBe(200);
      const adminPatchJson = await adminPatch.json();
      expect(adminPatchJson.booking.idempotencyKey).toBe(
        "traveler-secret-create-idem-key-9999"
      );
      expect(adminPatchJson.booking.settledBy).toBe("admin-internal-id-3");
      expect(adminPatchJson.auditEvents[0].actorId).toBe(
        "internal-actor-id-777"
      );
    });

    it("proves GET and POST Prisma queries omit auditEvents/operationIdempotencies and sanitizes nested auditEvents defense-in-depth on final JSON responses", async () => {
      const nestedAuditEvents = [
        {
          id: "evt_nested_1",
          bookingId: "booking-rich-1",
          operationId: "op_nested_1",
          eventType: "ADMIN_DISPUTE_RESOLVED",
          dimension: "DISPUTE",
          actorId: "admin-secret-actor-999",
          actorRole: "ADMIN",
          fromValue: "PENDING",
          toValue: "PARTIAL_REFUND",
          amountCny: 400,
          isSimulatedFunds: true,
          note: "Admin arbitration",
        },
      ];
      const nestedIdempotencies = [
        {
          id: "idem_nested_1",
          bookingId: "booking-rich-1",
          actorId: "trav-A",
          idempotencyKey: "nested-secret-op-key",
        },
      ];
      const recordWithNested = makeRichBookingRecord({
        status: "SUBMITTED",
        escrowStatus: "NONE",
        paidAmountCny: 0,
        notes: "Nested check",
        auditEvents: nestedAuditEvents,
        operationIdempotencies: nestedIdempotencies,
      });

      // 1. GET /api/bookings for TRAVELER: verify Prisma include does NOT request auditEvents/operationIdempotencies AND defense-in-depth strips actorId/operationIdempotencies in final JSON
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValueOnce([recordWithNested]);
      const travGetRes = await bookingsGet();
      expect(travGetRes.status).toBe(200);
      const findManyArg = mockPrisma.bookingRequest.findMany.mock.calls.at(-1)?.[0];
      expect(findManyArg?.include?.auditEvents).toBeUndefined();
      expect(findManyArg?.include?.operationIdempotencies).toBeUndefined();
      const travGetBooking = (await travGetRes.json()).bookings[0];
      expect(travGetBooking.operationIdempotencies).toBeUndefined();
      expect(travGetBooking.auditEvents[0].actorId).toBeUndefined();
      expect(travGetBooking.auditEvents[0].actorRole).toBe("ADMIN");

      // 2. GET /api/bookings for HOST: defense-in-depth strips actorId & operationIdempotencies
      authenticateAs({
        id: "host-user-A",
        email: "host-a@example.com",
        preferredName: "Host A",
        role: "HOST",
      });
      mockPrisma.hostProfile.findUnique.mockResolvedValueOnce({
        id: "host-profile-A",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValueOnce([recordWithNested]);
      const hostGetRes = await bookingsGet();
      expect(hostGetRes.status).toBe(200);
      const hostGetBooking = (await hostGetRes.json()).bookings[0];
      expect(hostGetBooking.operationIdempotencies).toBeUndefined();
      expect(hostGetBooking.auditEvents[0].actorId).toBeUndefined();
      expect(hostGetBooking.auditEvents[0].eventType).toBe("ADMIN_DISPUTE_RESOLVED");

      // 3. GET /api/bookings for ADMIN: retains full nested auditEvents[].actorId & operationIdempotencies
      authenticateAs({
        id: "admin-1",
        email: "admin@example.com",
        preferredName: "Admin",
        role: "ADMIN",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValueOnce([recordWithNested]);
      const adminGetRes = await bookingsGet();
      expect(adminGetRes.status).toBe(200);
      const adminGetBooking = (await adminGetRes.json()).bookings[0];
      expect(adminGetBooking.auditEvents[0].actorId).toBe("admin-secret-actor-999");
      expect(adminGetBooking.operationIdempotencies).toHaveLength(1);

      // 4. POST /api/bookings for TRAVELER: verify Prisma create include does NOT request auditEvents/operationIdempotencies AND defense-in-depth strips nested sensitive fields
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValueOnce(null);
      mockPrisma.hostProfile.findUnique.mockResolvedValueOnce({
        id: "host-profile-A",
        userId: "host-user-A",
        status: "APPROVED",
        minHours: 2,
        maxHours: 8,
        maxGuests: 4,
        hourlyRateCny: 200,
        availabilitySlotsJson: JSON.stringify(["09:00", "13:30"]),
        bookings: [],
      });
      mockPrisma.bookingRequest.create.mockResolvedValueOnce(recordWithNested);

      const postRes = await bookingsPost(
        new Request("https://chinmate.netlify.app/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": "batch23-nested-audit-check-0001",
          },
          body: JSON.stringify({
            hostId: "host-profile-A",
            date: "2027-06-15",
            startTime: "09:00",
            durationHours: 4,
            guests: 2,
            displayCurrency: "USD",
            notes: "Nested check",
          }),
        })
      );
      expect(postRes.status).toBe(201);
      const createArg = mockPrisma.bookingRequest.create.mock.calls.at(-1)?.[0];
      expect(createArg?.include?.auditEvents).toBeUndefined();
      expect(createArg?.include?.operationIdempotencies).toBeUndefined();
      const postJson = await postRes.json();
      expect(postJson.booking.operationIdempotencies).toBeUndefined();
      expect(postJson.booking.auditEvents[0].actorId).toBeUndefined();
      expect(postJson.booking.auditEvents[0].eventType).toBe("ADMIN_DISPUTE_RESOLVED");
    });

    it("blocks cancelPolicy refund preview calculation on GET /api/bookings when paidAmountBackfillUncertain is true", async () => {
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findMany.mockResolvedValue([
        makeRichBookingRecord({
          status: "BALANCE_PAID",
          escrowStatus: "FULL_HELD",
          totalCny: 800,
          depositCny: 240,
          balanceCny: 560,
          paidAmountCny: 800, // Temporary placeholder on uncertain historical row
          paidAmountBackfillUncertain: true,
        }),
      ]);

      const res = await bookingsGet();
      expect(res.status).toBe(200);
      const booking = (await res.json()).bookings[0];
      expect(booking.cancelPolicy.cancellable).toBe(false);
      expect(booking.cancelPolicy.reconciliationRequired).toBe(true);
      expect(booking.cancelPolicy.refundAmountCny).toBe(0);
      expect(booking.cancelPolicy.retainedAmountCny).toBe(0);
    });
  });

  describe("5. GET/POST /api/bookings/[id]/messages hardening", () => {
    beforeEach(() => {
      authenticateAs({
        id: "trav-A",
        email: "trav-a@example.com",
        preferredName: "Traveler A",
        role: "TRAVELER",
      });
      mockPrisma.bookingRequest.findUnique.mockResolvedValue({
        id: "booking-rich-1",
        travelerId: "trav-A",
        host: { userId: "host-user-A" },
      });
    });

    it("rejects invalid bookingId, malformed JSON, non-object JSON, unknown fields, and whitespace-only content with 400", async () => {
      const badIdGet = await bookingMessagesGet(
        new Request("https://chinmate.netlify.app/api/bookings/bad/messages"),
        { params: Promise.resolve({ id: "   " }) }
      );
      expect(badIdGet.status).toBe(400);
      expect((await badIdGet.json()).code).toBe("INVALID_BOOKING_ID");

      const badJsonRes = await bookingMessagesPost(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/messages",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{broken-json",
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(badJsonRes.status).toBe(400);

      const arrayJsonRes = await bookingMessagesPost(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/messages",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(["hello"]),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(arrayJsonRes.status).toBe(400);

      const unknownFieldRes = await bookingMessagesPost(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/messages",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: "Hi", senderRole: "ADMIN" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(unknownFieldRes.status).toBe(400);

      const whitespaceRes = await bookingMessagesPost(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/messages",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: "   \n\t  " }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(whitespaceRes.status).toBe(400);
      expect(mockPrisma.bookingMessage.create).not.toHaveBeenCalled();
    });

    it("trims valid message content, enforces server-side sender identity, and sanitizes DB 500 errors", async () => {
      mockPrisma.bookingMessage.create.mockResolvedValueOnce({
        id: "msg-1",
        bookingId: "booking-rich-1",
        senderId: "trav-A",
        senderRole: "TRAVELER",
        content: "See you at exit 2!",
        sender: { preferredName: "Traveler A" },
      });

      const okRes = await bookingMessagesPost(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/messages",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: "  See you at exit 2!  " }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(okRes.status).toBe(201);
      expect(mockPrisma.bookingMessage.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            bookingId: "booking-rich-1",
            senderId: "trav-A",
            senderRole: "TRAVELER",
            content: "See you at exit 2!",
          },
        })
      );

      mockPrisma.bookingMessage.create.mockRejectedValueOnce(
        new Error("DB timeout internal-host-10.0.0.1")
      );
      const errRes = await bookingMessagesPost(
        new Request(
          "https://chinmate.netlify.app/api/bookings/booking-rich-1/messages",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: "Trigger error" }),
          }
        ),
        { params: Promise.resolve({ id: "booking-rich-1" }) }
      );
      expect(errRes.status).toBe(500);
      const errText = await errRes.text();
      expect(errText).not.toContain("10.0.0.1");
      expect(errText).not.toContain("DB timeout");
    });
  });
});
