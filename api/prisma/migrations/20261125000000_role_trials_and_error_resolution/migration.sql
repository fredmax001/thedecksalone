-- Role-specific free trial tracking (Listeners & Event Organizers 1-month trial + Promo Campaign + Idempotent Reminders)
-- Preserves existing 14-day DJ free trial untouched.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "trialActivatedAt" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "trialExpiresAt" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "trialSource" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "trialConsumed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "trialPromoNotifiedAt" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "trialReminder7dSentAt" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "trialReminder24hSentAt" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "trialExpiredNotifiedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "users_trialExpiresAt_idx" ON "users"("trialExpiresAt");
CREATE INDEX IF NOT EXISTS "users_trialConsumed_idx" ON "users"("trialConsumed");

-- Admin Diagnostics resolution workflow columns on system_error_logs
ALTER TABLE "system_error_logs" ADD COLUMN IF NOT EXISTS "resolutionStatus" TEXT NOT NULL DEFAULT 'OPEN';
ALTER TABLE "system_error_logs" ADD COLUMN IF NOT EXISTS "assignedTo" TEXT;
ALTER TABLE "system_error_logs" ADD COLUMN IF NOT EXISTS "resolutionNotes" TEXT;
ALTER TABLE "system_error_logs" ADD COLUMN IF NOT EXISTS "resolvedAt" TIMESTAMP(3);
ALTER TABLE "system_error_logs" ADD COLUMN IF NOT EXISTS "resolvedBy" TEXT;

CREATE INDEX IF NOT EXISTS "system_error_logs_resolutionStatus_idx" ON "system_error_logs"("resolutionStatus");
