BEGIN;

-- Batch 2 (0003_booking_dispute_and_cancel_request)
-- 1. Adds 3-dimensional fulfillment/dispute/funds fields, simulated paidAmountCny,
--    Host cancel request + Admin review fields, and Admin independent settlement fields.
-- 2. Adds append-only BookingOperationIdempotency and BookingAuditEvent tables with
--    ON DELETE RESTRICT foreign keys and PostgreSQL BEFORE UPDATE OR DELETE triggers.
-- 3. Backfills only newly added columns (NEVER modifies historical totalCny/depositCny/
--    balanceCny/refundAmountCny). For uncertain historical rows, paidAmountCny receives
--    refundAmountCny solely as a temporary mathematical placeholder satisfying CHECK
--    constraints (NOT a proven real paid amount) and sets paidAmountBackfillUncertain=true.
-- 4. Adds all 26 named CHECK constraints (21 on BookingRequest, 2 on
--    BookingOperationIdempotency, 3 on BookingAuditEvent) using BIGINT for sum checks.

-- Step 1: Additive columns on BookingRequest
ALTER TABLE "BookingRequest"
  ADD COLUMN "paidAmountCny" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "paidAmountBackfillUncertain" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "reconciledBy" TEXT,
  ADD COLUMN "reconciledAt" TIMESTAMP(3),
  ADD COLUMN "reconciliationNote" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "disputeOutcome" TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN "disputeResolvedBy" TEXT,
  ADD COLUMN "disputeResolvedAt" TIMESTAMP(3),
  ADD COLUMN "disputeResolutionNote" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "cancelRequestStatus" TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN "cancelRequestReason" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "cancelRequestedAt" TIMESTAMP(3),
  ADD COLUMN "cancelReviewedBy" TEXT,
  ADD COLUMN "cancelReviewedAt" TIMESTAMP(3),
  ADD COLUMN "cancelReviewNote" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "reassignmentRequired" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "settledBy" TEXT,
  ADD COLUMN "settledAt" TIMESTAMP(3),
  ADD COLUMN "settlementNote" TEXT NOT NULL DEFAULT '';

-- Step 2: Create append-only BookingOperationIdempotency table
CREATE TABLE "BookingOperationIdempotency" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "responseStatus" INTEGER NOT NULL,
    "responseBody" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingOperationIdempotency_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BookingOperationIdempotency_operationId_key"
  ON "BookingOperationIdempotency"("operationId");

CREATE UNIQUE INDEX "BookingOperationIdempotency_bookingId_actorId_idempotencyKe_key"
  ON "BookingOperationIdempotency"("bookingId", "actorId", "idempotencyKey");

CREATE INDEX "BookingOperationIdempotency_bookingId_createdAt_idx"
  ON "BookingOperationIdempotency"("bookingId", "createdAt");

ALTER TABLE "BookingOperationIdempotency"
  ADD CONSTRAINT "BookingOperationIdempotency_bookingId_fkey"
  FOREIGN KEY ("bookingId") REFERENCES "BookingRequest"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Step 3: Create append-only BookingAuditEvent table
CREATE TABLE "BookingAuditEvent" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "fromValue" TEXT NOT NULL DEFAULT '',
    "toValue" TEXT NOT NULL DEFAULT '',
    "amountCny" INTEGER,
    "isSimulatedFunds" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingAuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BookingAuditEvent_bookingId_createdAt_idx"
  ON "BookingAuditEvent"("bookingId", "createdAt");

CREATE INDEX "BookingAuditEvent_operationId_idx"
  ON "BookingAuditEvent"("operationId");

CREATE INDEX "BookingAuditEvent_eventType_idx"
  ON "BookingAuditEvent"("eventType");

ALTER TABLE "BookingAuditEvent"
  ADD CONSTRAINT "BookingAuditEvent_bookingId_fkey"
  FOREIGN KEY ("bookingId") REFERENCES "BookingRequest"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "BookingAuditEvent"
  ADD CONSTRAINT "BookingAuditEvent_operationId_fkey"
  FOREIGN KEY ("operationId") REFERENCES "BookingOperationIdempotency"("operationId")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Step 4: Append-only immutability trigger function & triggers
CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is forbidden', TG_TABLE_NAME, TG_OP
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_booking_op_idempotency_immutable
  BEFORE UPDATE OR DELETE ON "BookingOperationIdempotency"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER trg_booking_audit_event_immutable
  BEFORE UPDATE OR DELETE ON "BookingAuditEvent"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_append_only_mutation();

-- Step 5: Historical backfill of ONLY newly added columns
-- Never fabricates depositCny/totalCny on uncertain historical rows.
UPDATE "BookingRequest"
SET
  "paidAmountCny" = CASE
    WHEN "status" IN ('SUBMITTED', 'CONFIRMED') AND "escrowStatus" = 'NONE' AND "refundAmountCny" = 0 THEN 0
    WHEN "status" = 'DEPOSIT_PAID' AND "escrowStatus" = 'DEPOSIT_HELD' AND "refundAmountCny" = 0 AND "depositCny" > 0 THEN "depositCny"
    WHEN "status" = 'BALANCE_PAID' AND "escrowStatus" = 'FULL_HELD' AND "refundAmountCny" = 0 AND "totalCny" > 0 THEN "totalCny"
    WHEN "status" = 'COMPLETED' AND "escrowStatus" = 'RELEASED_TO_HOST' AND "refundAmountCny" = 0 AND "totalCny" > 0 THEN "totalCny"
    WHEN "status" = 'CANCELLED' AND "escrowStatus" = 'NONE' AND "refundAmountCny" = 0 THEN 0
    -- Temporary mathematical placeholder solely to satisfy CHECK (refundAmountCny <= paidAmountCny);
    -- NOT a proven real paid amount or lower bound.
    ELSE "refundAmountCny"
  END,
  "paidAmountBackfillUncertain" = CASE
    WHEN "status" IN ('SUBMITTED', 'CONFIRMED') AND "escrowStatus" = 'NONE' AND "refundAmountCny" = 0 THEN false
    WHEN "status" = 'DEPOSIT_PAID' AND "escrowStatus" = 'DEPOSIT_HELD' AND "refundAmountCny" = 0 AND "depositCny" > 0 THEN false
    WHEN "status" = 'BALANCE_PAID' AND "escrowStatus" = 'FULL_HELD' AND "refundAmountCny" = 0 AND "totalCny" > 0 THEN false
    WHEN "status" = 'COMPLETED' AND "escrowStatus" = 'RELEASED_TO_HOST' AND "refundAmountCny" = 0 AND "totalCny" > 0 THEN false
    WHEN "status" = 'CANCELLED' AND "escrowStatus" = 'NONE' AND "refundAmountCny" = 0 THEN false
    ELSE true
  END,
  "disputeOutcome" = CASE
    WHEN "status" = 'DISPUTED' AND "escrowStatus" = 'DISPUTED_FROZEN' AND "refundAmountCny" = 0 THEN 'PENDING'
    ELSE 'NONE'
  END;

-- Step 6: Index on cancelRequestStatus
CREATE INDEX "BookingRequest_cancelRequestStatus_idx"
  ON "BookingRequest"("cancelRequestStatus");

-- Step 7: All 26 named PostgreSQL CHECK constraints (validated immediately; no NOT VALID)
-- 7a. BookingRequest (21 constraints)
ALTER TABLE "BookingRequest"
  ADD CONSTRAINT "chk_booking_amounts_non_negative"
    CHECK ("totalCny" >= 0 AND "depositCny" >= 0 AND "balanceCny" >= 0 AND "paidAmountCny" >= 0 AND "refundAmountCny" >= 0),
  ADD CONSTRAINT "chk_booking_total_equals_split"
    CHECK ("totalCny"::BIGINT = ("depositCny"::BIGINT + "balanceCny"::BIGINT)),
  ADD CONSTRAINT "chk_booking_paid_lte_total"
    CHECK ("paidAmountCny" <= "totalCny"),
  ADD CONSTRAINT "chk_booking_refund_lte_paid"
    CHECK ("refundAmountCny" <= "paidAmountCny"),
  ADD CONSTRAINT "chk_booking_status_valid"
    CHECK ("status" IN ('SUBMITTED','CONFIRMED','DEPOSIT_PAID','BALANCE_PAID','DISPUTED','DISPUTE_RESOLVED','COMPLETED','CANCELLED','REFUNDED')),
  ADD CONSTRAINT "chk_booking_escrow_status_valid"
    CHECK ("escrowStatus" IN ('NONE','DEPOSIT_HELD','FULL_HELD','DISPUTED_FROZEN','PENDING_SETTLEMENT','PARTIALLY_REFUNDED_PENDING_SETTLEMENT','RELEASED_TO_HOST','REFUNDED')),
  ADD CONSTRAINT "chk_booking_dispute_outcome_valid"
    CHECK ("disputeOutcome" IN ('NONE','PENDING','REJECTED_0_PERCENT','PARTIAL_REFUND','FULL_REFUND')),
  ADD CONSTRAINT "chk_booking_cancel_request_status_valid"
    CHECK ("cancelRequestStatus" IN ('NONE','PENDING','APPROVED','REJECTED','SUPERSEDED')),
  ADD CONSTRAINT "chk_booking_deposit_paid_consistency"
    CHECK (("status" <> 'DEPOSIT_PAID') OR ("paidAmountBackfillUncertain" = true) OR ("escrowStatus" = 'DEPOSIT_HELD' AND "depositCny" > 0 AND "paidAmountCny" = "depositCny" AND "refundAmountCny" = 0)),
  ADD CONSTRAINT "chk_booking_balance_paid_consistency"
    CHECK (("status" <> 'BALANCE_PAID') OR ("paidAmountBackfillUncertain" = true) OR ("escrowStatus" = 'FULL_HELD' AND "totalCny" > 0 AND "paidAmountCny" = "totalCny" AND "refundAmountCny" = 0)),
  ADD CONSTRAINT "chk_booking_disputed_status_consistency"
    CHECK (("status" <> 'DISPUTED') OR ("paidAmountBackfillUncertain" = true) OR ("disputeOutcome" = 'PENDING' AND "escrowStatus" = 'DISPUTED_FROZEN' AND "refundAmountCny" = 0 AND "paidAmountCny" = "totalCny" AND "totalCny" > 0)),
  ADD CONSTRAINT "chk_booking_dispute_resolved_status_consistency"
    CHECK (("status" <> 'DISPUTE_RESOLVED') OR ("paidAmountBackfillUncertain" = true) OR ("disputeOutcome" IN ('REJECTED_0_PERCENT','PARTIAL_REFUND','FULL_REFUND') AND "paidAmountCny" = "totalCny" AND "totalCny" > 0)),
  ADD CONSTRAINT "chk_booking_dispute_pending_consistency"
    CHECK (("disputeOutcome" <> 'PENDING') OR ("paidAmountBackfillUncertain" = true) OR ("status" = 'DISPUTED' AND "escrowStatus" = 'DISPUTED_FROZEN' AND "refundAmountCny" = 0)),
  ADD CONSTRAINT "chk_booking_dispute_rejected_consistency"
    CHECK (("disputeOutcome" <> 'REJECTED_0_PERCENT') OR ("paidAmountBackfillUncertain" = true) OR ("status" = 'DISPUTE_RESOLVED' AND "paidAmountCny" = "totalCny" AND "totalCny" > 0 AND "refundAmountCny" = 0 AND "escrowStatus" IN ('PENDING_SETTLEMENT','RELEASED_TO_HOST'))),
  ADD CONSTRAINT "chk_booking_dispute_partial_consistency"
    CHECK (("disputeOutcome" <> 'PARTIAL_REFUND') OR ("paidAmountBackfillUncertain" = true) OR ("status" = 'DISPUTE_RESOLVED' AND "paidAmountCny" = "totalCny" AND "totalCny" > 0 AND "refundAmountCny" > 0 AND "refundAmountCny" < "totalCny" AND "escrowStatus" IN ('PARTIALLY_REFUNDED_PENDING_SETTLEMENT','RELEASED_TO_HOST'))),
  ADD CONSTRAINT "chk_booking_dispute_full_consistency"
    CHECK (("disputeOutcome" <> 'FULL_REFUND') OR ("paidAmountBackfillUncertain" = true) OR ("status" = 'DISPUTE_RESOLVED' AND "paidAmountCny" = "totalCny" AND "totalCny" > 0 AND "refundAmountCny" = "totalCny" AND "escrowStatus" = 'REFUNDED' AND "settledBy" IS NULL AND "settledAt" IS NULL)),
  ADD CONSTRAINT "chk_booking_cancelled_approved_consistency"
    CHECK (("cancelRequestStatus" <> 'APPROVED') OR ("paidAmountBackfillUncertain" = true) OR ("status" = 'CANCELLED' AND "escrowStatus" = 'REFUNDED' AND "paidAmountCny" > 0 AND "refundAmountCny" = "paidAmountCny" AND "settledBy" IS NULL AND "settledAt" IS NULL)),
  ADD CONSTRAINT "chk_booking_no_pending_cancel_req_when_closed"
    CHECK (NOT ("status" IN ('CANCELLED','COMPLETED','REFUNDED','DISPUTED','DISPUTE_RESOLVED') AND "cancelRequestStatus" = 'PENDING')),
  ADD CONSTRAINT "chk_booking_settled_fields_paired"
    CHECK (("settledBy" IS NULL AND "settledAt" IS NULL) OR ("settledBy" IS NOT NULL AND "settledAt" IS NOT NULL)),
  ADD CONSTRAINT "chk_booking_settled_requires_released_and_note"
    CHECK (("settledBy" IS NULL) OR ("escrowStatus" = 'RELEASED_TO_HOST' AND length(btrim("settlementNote")) > 0)),
  ADD CONSTRAINT "chk_booking_settlement_note_requires_settled"
    CHECK (("settlementNote" = '') OR ("settledBy" IS NOT NULL AND "settledAt" IS NOT NULL));

-- 7b. BookingOperationIdempotency (2 constraints)
ALTER TABLE "BookingOperationIdempotency"
  ADD CONSTRAINT "chk_op_idem_actor_role_valid"
    CHECK ("actorRole" IN ('TRAVELER','HOST','ADMIN')),
  ADD CONSTRAINT "chk_op_idem_response_status"
    CHECK ("responseStatus" >= 200 AND "responseStatus" < 600);

-- 7c. BookingAuditEvent (3 constraints)
ALTER TABLE "BookingAuditEvent"
  ADD CONSTRAINT "chk_audit_dimension_valid"
    CHECK ("dimension" IN ('FULFILLMENT','FUNDS','DISPUTE','CANCEL_REQUEST','RECONCILIATION')),
  ADD CONSTRAINT "chk_audit_actor_role_valid"
    CHECK ("actorRole" IN ('TRAVELER','HOST','ADMIN')),
  ADD CONSTRAINT "chk_audit_amount_non_negative"
    CHECK ("amountCny" IS NULL OR "amountCny" >= 0);

COMMIT;
