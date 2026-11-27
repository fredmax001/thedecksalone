-- Phase 2: Full-Platform Performance Optimization Indexes (Additive Only)

-- 1. DjProfile composite sorting & Hall of Fame indexes
CREATE INDEX IF NOT EXISTS "dj_profiles_isPublic_totalStreams_idx" ON "dj_profiles"("isPublic", "totalStreams");
CREATE INDEX IF NOT EXISTS "dj_profiles_isPublic_totalMixes_idx" ON "dj_profiles"("isPublic", "totalMixes");
CREATE INDEX IF NOT EXISTS "dj_profiles_isPublic_totalBookings_idx" ON "dj_profiles"("isPublic", "totalBookings");
CREATE INDEX IF NOT EXISTS "dj_profiles_isPublic_averageRating_idx" ON "dj_profiles"("isPublic", "averageRating");
CREATE INDEX IF NOT EXISTS "dj_profiles_hallOfFame_isPublic_rankingScore_idx" ON "dj_profiles"("hallOfFame", "isPublic", "rankingScore");

-- 2. Mix composite sorting, promotion, and import deduplication indexes
CREATE INDEX IF NOT EXISTS "mixes_isPublic_promotedUntil_createdAt_idx" ON "mixes"("isPublic", "promotedUntil", "createdAt");
CREATE INDEX IF NOT EXISTS "mixes_isPublic_downloads_createdAt_idx" ON "mixes"("isPublic", "downloads", "createdAt");
CREATE INDEX IF NOT EXISTS "mixes_djId_originalUrl_idx" ON "mixes"("djId", "originalUrl");
CREATE INDEX IF NOT EXISTS "mixes_djId_isPublic_releaseDate_createdAt_idx" ON "mixes"("djId", "isPublic", "releaseDate", "createdAt");

-- 3. Booking composite lookup indexes
CREATE INDEX IF NOT EXISTS "bookings_clientId_updatedAt_idx" ON "bookings"("clientId", "updatedAt");
CREATE INDEX IF NOT EXISTS "bookings_clientId_status_idx" ON "bookings"("clientId", "status");
CREATE INDEX IF NOT EXISTS "bookings_djId_createdAt_idx" ON "bookings"("djId", "createdAt");

-- 4. Message conversation, partner discovery, and unread count indexes
CREATE INDEX IF NOT EXISTS "messages_receiverId_readAt_deletedByReceiver_idx" ON "messages"("receiverId", "readAt", "deletedByReceiver");
CREATE INDEX IF NOT EXISTS "messages_senderId_receiverId_readAt_deletedByReceiver_idx" ON "messages"("senderId", "receiverId", "readAt", "deletedByReceiver");
CREATE INDEX IF NOT EXISTS "messages_senderId_deletedBySender_receiverId_idx" ON "messages"("senderId", "deletedBySender", "receiverId");
CREATE INDEX IF NOT EXISTS "messages_receiverId_deletedByReceiver_senderId_idx" ON "messages"("receiverId", "deletedByReceiver", "senderId");

-- 5. Event composite filtering & feed indexes
CREATE INDEX IF NOT EXISTS "events_publishStatus_type_date_idx" ON "events"("publishStatus", "type", "date");
CREATE INDEX IF NOT EXISTS "events_publishStatus_isOpenSlot_date_idx" ON "events"("publishStatus", "isOpenSlot", "date");
CREATE INDEX IF NOT EXISTS "events_status_createdAt_idx" ON "events"("status", "createdAt");

-- 6. Review & RankingHistory composite sort indexes
CREATE INDEX IF NOT EXISTS "reviews_djId_createdAt_idx" ON "reviews"("djId", "createdAt");
CREATE INDEX IF NOT EXISTS "reviews_userId_createdAt_idx" ON "reviews"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "ranking_history_djId_week_idx" ON "ranking_history"("djId", "week" DESC);

-- 7. Optional pg_trgm fast ILIKE search indexes (when pg_trgm extension is available)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_trgm') THEN
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
    CREATE INDEX IF NOT EXISTS "dj_profiles_stageName_trgm_idx" ON "dj_profiles" USING gin ("stageName" gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "dj_profiles_city_trgm_idx" ON "dj_profiles" USING gin ("city" gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "mixes_title_trgm_idx" ON "mixes" USING gin ("title" gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "events_title_trgm_idx" ON "events" USING gin ("title" gin_trgm_ops);
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    -- Ignore if current DB user lacks CREATE EXTENSION privileges
    NULL;
END $$;
