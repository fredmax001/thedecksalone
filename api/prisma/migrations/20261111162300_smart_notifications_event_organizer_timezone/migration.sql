-- CreateEnum
CREATE TYPE "NotificationPriority" AS ENUM ('CRITICAL', 'HIGH', 'NORMAL', 'LOW');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'RECOMMENDATION';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'INACTIVITY_NUDGE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'DJ_MILESTONE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'WEEKEND_WARMUP';

-- AlterEnum
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'EVENT_ORGANIZER';

-- AlterTable
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "allowWeekendNotifications" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS "daysOff" INTEGER[] DEFAULT ARRAY[0, 6]::INTEGER[],
ADD COLUMN IF NOT EXISTS "dndUntil" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "notificationFrequencyLimit" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN IF NOT EXISTS "preferredNotificationEnd" TEXT NOT NULL DEFAULT '21:00',
ADD COLUMN IF NOT EXISTS "preferredNotificationStart" TEXT NOT NULL DEFAULT '09:00',
ADD COLUMN IF NOT EXISTS "quietHoursEnd" TEXT DEFAULT '08:00',
ADD COLUMN IF NOT EXISTS "quietHoursStart" TEXT DEFAULT '22:00',
ADD COLUMN IF NOT EXISTS "timezone" TEXT NOT NULL DEFAULT 'Africa/Freetown',
ADD COLUMN IF NOT EXISTS "timezoneAutoDetected" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS "workingDays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5]::INTEGER[];

-- CreateTable
CREATE TABLE IF NOT EXISTS "user_engagement_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "favoriteGenres" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "topDjIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "activeHoursDistribution" JSONB NOT NULL DEFAULT '{}',
    "activeDaysDistribution" JSONB NOT NULL DEFAULT '{}',
    "totalMixesListened" INTEGER NOT NULL DEFAULT 0,
    "totalPlayTimeSeconds" INTEGER NOT NULL DEFAULT 0,
    "totalEventsViewed" INTEGER NOT NULL DEFAULT 0,
    "totalBookingsInitiated" INTEGER NOT NULL DEFAULT 0,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastListeningAt" TIMESTAMP(3),
    "lastNotificationOpenedAt" TIMESTAMP(3),
    "inactivityDays" INTEGER NOT NULL DEFAULT 0,
    "djUploadStreakWeeks" INTEGER NOT NULL DEFAULT 0,
    "djLastMixUploadedAt" TIMESTAMP(3),
    "djMilestonesAchieved" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_engagement_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "app_interaction_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "sessionId" TEXT,
    "eventType" TEXT NOT NULL,
    "entityId" TEXT,
    "entityType" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_interaction_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "notification_rules" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "targetRole" "Role",
    "priority" "NotificationPriority" NOT NULL DEFAULT 'NORMAL',
    "templateTitle" TEXT NOT NULL,
    "templateBody" TEXT NOT NULL,
    "actionUrlTemplate" TEXT,
    "cooldownHours" INTEGER NOT NULL DEFAULT 72,
    "respectQuietHours" BOOLEAN NOT NULL DEFAULT true,
    "respectDaysOff" BOOLEAN NOT NULL DEFAULT true,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "notification_logs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ruleId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "priority" "NotificationPriority" NOT NULL DEFAULT 'NORMAL',
    "channel" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "actionUrl" TEXT,
    "status" TEXT NOT NULL,
    "scheduledFor" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "user_engagement_profiles_userId_key" ON "user_engagement_profiles"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_engagement_profiles_userId_idx" ON "user_engagement_profiles"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_engagement_profiles_lastActiveAt_idx" ON "user_engagement_profiles"("lastActiveAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_engagement_profiles_inactivityDays_idx" ON "user_engagement_profiles"("inactivityDays");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "app_interaction_events_userId_createdAt_idx" ON "app_interaction_events"("userId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "app_interaction_events_eventType_createdAt_idx" ON "app_interaction_events"("eventType", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "notification_rules_code_key" ON "notification_rules"("code");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "notification_logs_idempotencyKey_key" ON "notification_logs"("idempotencyKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "notification_logs_userId_createdAt_idx" ON "notification_logs"("userId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "notification_logs_status_createdAt_idx" ON "notification_logs"("status", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "notification_logs_idempotencyKey_idx" ON "notification_logs"("idempotencyKey");

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_engagement_profiles_userId_fkey') THEN
    ALTER TABLE "user_engagement_profiles" ADD CONSTRAINT "user_engagement_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'app_interaction_events_userId_fkey') THEN
    ALTER TABLE "app_interaction_events" ADD CONSTRAINT "app_interaction_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_logs_ruleId_fkey') THEN
    ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "notification_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_logs_userId_fkey') THEN
    ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
