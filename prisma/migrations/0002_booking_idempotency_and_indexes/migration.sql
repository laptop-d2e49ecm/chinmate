BEGIN;

-- Safe 3-step additive migration for traveler-scoped idempotency & slot lookup index.
-- Wrapped in an explicit transaction so any failure atomically rolls back all statements.
-- Zero destructive DDL, zero data deletion.

-- Step 1: Add nullable column so existing rows do not block schema change
ALTER TABLE "BookingRequest" ADD COLUMN "idempotencyKey" TEXT;

-- Step 2: Backfill existing rows deterministically with unique legacy keys
UPDATE "BookingRequest"
SET "idempotencyKey" = 'legacy-' || "id"
WHERE "idempotencyKey" IS NULL;

-- Step 3: Enforce NOT NULL, traveler-scoped unique constraint, and active slot query index
ALTER TABLE "BookingRequest" ALTER COLUMN "idempotencyKey" SET NOT NULL;

CREATE UNIQUE INDEX "BookingRequest_travelerId_idempotencyKey_key"
  ON "BookingRequest"("travelerId", "idempotencyKey");

CREATE INDEX "BookingRequest_hostId_date_status_idx"
  ON "BookingRequest"("hostId", "date", "status");

COMMIT;
