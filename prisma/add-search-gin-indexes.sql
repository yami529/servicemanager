-- ============================================================
-- Search Performance Fix: GIN trigram indexes for ILIKE queries
-- ============================================================
-- Prisma's `contains` + `mode: "insensitive"` generates `ILIKE '%text%'`.
-- Standard B-tree indexes cannot accelerate queries with a leading wildcard.
-- These GIN indexes (via the pg_trgm extension) solve that.
--
-- Run this against your PostgreSQL database:
--   psql $DATABASE_URL -f prisma/add-search-gin-indexes.sql
-- ============================================================

-- Enable trigram extension if not already present
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- MobileUser search fields (used in mobile-users page)
CREATE INDEX IF NOT EXISTS idx_mobile_users_username_trgm   ON fdh_mobile_users USING gin (username gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_mobile_users_phone_trgm      ON fdh_mobile_users USING gin ("phone_number" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_mobile_users_customer_trgm   ON fdh_mobile_users USING gin ("customer_number" gin_trgm_ops);

-- AdminWebUser search fields (used in admin-users page)
CREATE INDEX IF NOT EXISTS idx_admin_web_users_name_trgm    ON admin_web_users USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_admin_web_users_email_trgm   ON admin_web_users USING gin (email gin_trgm_ops);

-- DeviceLoginAttempt search field (used in login-attempts page)
CREATE INDEX IF NOT EXISTS idx_device_login_attempts_user_trgm ON fdh_device_login_attempts USING gin (username gin_trgm_ops);

-- ============================================================
-- Verify indexes were created
-- ============================================================
-- \di idx_*_trgm
