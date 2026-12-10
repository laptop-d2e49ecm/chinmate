import type { PrismaClient } from "@prisma/client";
import {
  generateBookingCode,
  hasSlotConflict,
  isBookingIntervalWithinDay,
  isServiceStartInFuture,
  isValidCalendarDate,
  isValidClockTime,
  splitDepositAndBalance,
  validateIdempotencyKey,
} from "@/domain/booking";
import { normalizeCurrency } from "@/domain/currency";

export const MAX_BOOKING_CODE_ATTEMPTS = 3;

export interface CreateBookingInput {
  hostId: string;
  date: string;
  startTime: string;
  durationHours: number;
  guests: number;
  displayCurrency?: string;
  notes?: string;
}

export class BookingHttpError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function isPrismaUniqueError(
  err: unknown
): err is { code: string; meta?: { target?: string[] | string } } {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

function getUniqueTargets(err: {
  meta?: { target?: string[] | string };
}): string[] {
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.map(String);
  if (typeof target === "string") return [target];
  return [];
}

export type ParsedAvailabilitySlots =
  | { ok: true; slots: string[] }
  | { ok: false; reason: "INVALID_JSON" | "NOT_ARRAY" | "INVALID_SLOT_ENTRY" };

/**
 * Fail-closed parser for HostProfile.availabilitySlotsJson.
 * Rejects malformed JSON, non-arrays, and any non-string or invalid HH:MM entry.
 */
export function parseHostAvailabilitySlots(
  raw: string
): ParsedAvailabilitySlots {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "INVALID_JSON" };
  }

  if (!Array.isArray(parsed)) {
    return { ok: false, reason: "NOT_ARRAY" };
  }

  const slots: string[] = [];
  for (const item of parsed) {
    if (typeof item !== "string" || !isValidClockTime(item)) {
      return { ok: false, reason: "INVALID_SLOT_ENTRY" };
    }
    slots.push(item);
  }

  return { ok: true, slots };
}

/**
 * Full-field normalized idempotency comparison: covers hostId, date, startTime,
 * durationHours, guests, normalized displayCurrency, and trimmed notes.
 */
export function matchesBookingRequestPayload(
  existing: {
    hostId: string;
    date: string;
    startTime: string;
    durationHours: number;
    guests: number;
    displayCurrency: string;
    notes: string;
  },
  incoming: {
    hostId: string;
    date: string;
    startTime: string;
    durationHours: number;
    guests: number;
    displayCurrency: string;
    notes: string;
  }
): boolean {
  return (
    existing.hostId === incoming.hostId &&
    existing.date === incoming.date &&
    existing.startTime === incoming.startTime &&
    existing.durationHours === incoming.durationHours &&
    existing.guests === incoming.guests &&
    existing.displayCurrency === incoming.displayCurrency &&
    existing.notes === incoming.notes
  );
}

/**
 * Shared production booking creation service used by both POST /api/bookings
 * and real PostgreSQL concurrency/idempotency integration tests.
 */
export async function createBookingRequest(
  db: PrismaClient,
  params: {
    travelerId: string;
    idempotencyKey: string | null | undefined;
    input: CreateBookingInput;
    now?: Date;
  }
) {
  const idempotencyKey = validateIdempotencyKey(params.idempotencyKey);
  if (!idempotencyKey) {
    throw new BookingHttpError(
      400,
      "A valid Idempotency-Key header (16-128 chars, A-Z/a-z/0-9/_/-) is required.",
      "INVALID_IDEMPOTENCY_KEY"
    );
  }

  const { input } = params;

  if (!isValidCalendarDate(input.date)) {
    throw new BookingHttpError(400, "Invalid calendar date.", "INVALID_DATE");
  }

  if (!isValidClockTime(input.startTime)) {
    throw new BookingHttpError(400, "Invalid start time.", "INVALID_TIME");
  }

  if (!isBookingIntervalWithinDay(input.startTime, input.durationHours)) {
    throw new BookingHttpError(
      400,
      "Booking interval (startTime + durationHours) must end at or before 24:00 on the selected date.",
      "BOOKING_INTERVAL_EXCEEDS_DAY"
    );
  }

  const normalizedPayload = {
    hostId: input.hostId,
    date: input.date,
    startTime: input.startTime,
    durationHours: input.durationHours,
    guests: input.guests,
    displayCurrency: normalizeCurrency(input.displayCurrency),
    notes: (input.notes || "").trim(),
  };

  // Retry loop lives OUTSIDE db.$transaction so any PostgreSQL P2002 error
  // cleanly rolls back its transaction instead of triggering SQLSTATE 25P02.
  for (let attempt = 1; attempt <= MAX_BOOKING_CODE_ATTEMPTS; attempt++) {
    try {
      const txResult = await db.$transaction(async (tx) => {
        // 1. Serialize concurrent requests targeting the same Host via PostgreSQL row lock
        const lockedHosts = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "HostProfile" WHERE "id" = ${normalizedPayload.hostId} FOR UPDATE
        `;

        // 2. Traveler-scoped idempotency lookup inside the locked transaction BEFORE
        // rejecting past service start times, so legitimate retries arriving after the
        // service start boundary still replay (200) or detect param mismatch (409).
        const existingByKey = await tx.bookingRequest.findUnique({
          where: {
            travelerId_idempotencyKey: {
              travelerId: params.travelerId,
              idempotencyKey,
            },
          },
          include: {
            host: { include: { city: true } },
          },
        });

        if (existingByKey) {
          if (!matchesBookingRequestPayload(existingByKey, normalizedPayload)) {
            throw new BookingHttpError(
              409,
              "This Idempotency-Key was already used with different booking parameters.",
              "IDEMPOTENCY_CONFLICT"
            );
          }
          return { replayed: true as const, booking: existingByKey };
        }

        // 3. Enforce future Beijing Time service start for genuinely NEW booking requests
        if (!isServiceStartInFuture(input.date, input.startTime, params.now)) {
          throw new BookingHttpError(
            400,
            "Service start time must be in the future (Beijing Time UTC+8).",
            "PAST_SERVICE_TIME"
          );
        }

        if (!lockedHosts || lockedHosts.length === 0) {
          throw new BookingHttpError(
            404,
            "Selected Host is currently unavailable."
          );
        }

        // 3. Load Host details & active bookings on the target date under the row lock
        const host = await tx.hostProfile.findUnique({
          where: { id: normalizedPayload.hostId },
          include: {
            bookings: {
              where: {
                date: normalizedPayload.date,
                status: {
                  in: [
                    "SUBMITTED",
                    "CONFIRMED",
                    "DEPOSIT_PAID",
                    "BALANCE_PAID",
                  ],
                },
              },
              select: {
                date: true,
                startTime: true,
                durationHours: true,
                status: true,
              },
            },
          },
        });

        if (!host || host.status !== "APPROVED") {
          throw new BookingHttpError(
            404,
            "Selected Host is currently unavailable."
          );
        }

        if (host.userId === params.travelerId) {
          throw new BookingHttpError(
            403,
            "Cannot submit a booking request to yourself."
          );
        }

        if (host.hourlyRateCny <= 0) {
          throw new BookingHttpError(
            400,
            "Selected Host does not have a valid hourly rate configured."
          );
        }

        const parsedSlots = parseHostAvailabilitySlots(
          host.availabilitySlotsJson
        );
        if (!parsedSlots.ok) {
          throw new BookingHttpError(
            400,
            "Selected Host does not have valid availability slots configured.",
            "HOST_AVAILABILITY_INVALID"
          );
        }
        if (parsedSlots.slots.length === 0) {
          throw new BookingHttpError(
            400,
            "Selected Host currently has no available time slots.",
            "HOST_NO_AVAILABLE_SLOTS"
          );
        }
        if (!parsedSlots.slots.includes(normalizedPayload.startTime)) {
          throw new BookingHttpError(
            400,
            "Selected start time is not in this Host's available time slots.",
            "INVALID_START_SLOT"
          );
        }

        if (
          normalizedPayload.durationHours < host.minHours ||
          normalizedPayload.durationHours > host.maxHours
        ) {
          throw new BookingHttpError(
            400,
            `Duration must be between ${host.minHours} and ${host.maxHours} hours for this Host.`
          );
        }

        if (normalizedPayload.guests > host.maxGuests) {
          throw new BookingHttpError(
            400,
            `This Host accepts up to ${host.maxGuests} travelers.`
          );
        }

        if (
          hasSlotConflict(host.bookings, {
            date: normalizedPayload.date,
            startTime: normalizedPayload.startTime,
            durationHours: normalizedPayload.durationHours,
          })
        ) {
          throw new BookingHttpError(
            409,
            "This time slot overlaps an existing booking request. Please pick another start time or date.",
            "SLOT_CONFLICT"
          );
        }

        const totalCny = host.hourlyRateCny * normalizedPayload.durationHours;
        const { depositCny, balanceCny } = splitDepositAndBalance(totalCny, 0.3);

        const booking = await tx.bookingRequest.create({
          data: {
            bookingCode: generateBookingCode(params.now),
            travelerId: params.travelerId,
            hostId: host.id,
            idempotencyKey,
            date: normalizedPayload.date,
            startTime: normalizedPayload.startTime,
            durationHours: normalizedPayload.durationHours,
            guests: normalizedPayload.guests,
            totalCny,
            depositCny,
            balanceCny,
            displayCurrency: normalizedPayload.displayCurrency,
            notes: normalizedPayload.notes,
            status: "SUBMITTED",
            escrowStatus: "NONE",
          },
          include: {
            host: { include: { city: true } },
          },
        });

        return { replayed: false as const, booking };
      });

      return txResult;
    } catch (err) {
      if (isPrismaUniqueError(err)) {
        const targets = getUniqueTargets(err);
        const isBookingCodeCollision = targets.some((t) =>
          t.toLowerCase().includes("bookingcode")
        );
        if (isBookingCodeCollision && attempt < MAX_BOOKING_CODE_ATTEMPTS) {
          continue;
        }

        const isIdempotencyCollision = targets.some((t) =>
          t.toLowerCase().includes("idempotencykey")
        );
        if (isIdempotencyCollision) {
          // Query OUTSIDE the rolled-back transaction so PostgreSQL never hits 25P02
          const concurrentExisting = await db.bookingRequest.findUnique({
            where: {
              travelerId_idempotencyKey: {
                travelerId: params.travelerId,
                idempotencyKey,
              },
            },
            include: {
              host: { include: { city: true } },
            },
          });
          if (concurrentExisting) {
            if (
              !matchesBookingRequestPayload(
                concurrentExisting,
                normalizedPayload
              )
            ) {
              throw new BookingHttpError(
                409,
                "This Idempotency-Key was already used with different booking parameters.",
                "IDEMPOTENCY_CONFLICT"
              );
            }
            return { replayed: true as const, booking: concurrentExisting };
          }
        }
      }
      throw err;
    }
  }

  throw new BookingHttpError(
    500,
    "Unable to generate a unique booking code. Please retry."
  );
}
