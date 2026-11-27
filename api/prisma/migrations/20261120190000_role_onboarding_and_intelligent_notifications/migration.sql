-- AlterEnum: Add granular notification types
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'COMMENT_REPLIED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MIX_DOWNLOADED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MIX_UPLOAD_FAILED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENT_CREATED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENT_UPDATED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENT_CANCELLED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SECURITY_ALERT';

-- AlterTable: Add multi-role and persistent onboarding columns to users
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "roles" TEXT[] DEFAULT ARRAY['USER']::TEXT[],
  ADD COLUMN IF NOT EXISTS "onboardingVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "onboardingState" JSONB,
  ADD COLUMN IF NOT EXISTS "onboardingStartedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "onboardingCompletedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "listenerActivatedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "djFirstMixPublishedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "organiserProfileCompletedAt" TIMESTAMP(3);

-- Backfill roles array from existing primary role column so existing users preserve their role
UPDATE "users"
SET "roles" = CASE
  WHEN "role"::text = 'USER' THEN ARRAY['USER']::TEXT[]
  ELSE ARRAY['USER', "role"::text]::TEXT[]
END
WHERE "roles" IS NULL OR array_length("roles", 1) IS NULL;

-- AlterTable: Add intelligent notification metadata columns to notifications
ALTER TABLE "notifications"
  ADD COLUMN IF NOT EXISTS "category" TEXT DEFAULT 'SYSTEM',
  ADD COLUMN IF NOT EXISTS "priority" "NotificationPriority" NOT NULL DEFAULT 'NORMAL',
  ADD COLUMN IF NOT EXISTS "readAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "dismissedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "actorId" TEXT,
  ADD COLUMN IF NOT EXISTS "groupKey" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "notifications_userId_category_createdAt_idx" ON "notifications"("userId", "category", "createdAt");
CREATE INDEX IF NOT EXISTS "notifications_userId_groupKey_idx" ON "notifications"("userId", "groupKey");
