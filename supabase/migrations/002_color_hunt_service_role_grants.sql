-- =============================================================================
-- Kuwadro — Color Hunt Service Role Grants (Fix for Postgres Error 42501)
-- =============================================================================
-- Run this non-destructive script in Supabase Dashboard -> SQL Editor.
--
-- Root cause:
--   001_color_hunt.sql enabled RLS and revoked access from anon/authenticated,
--   but did not explicitly GRANT table privileges to service_role.
--   Without table-level GRANTs, Postgres rejects queries with:
--     42501: permission denied for table color_hunt_rooms
--   before RLS policies are even evaluated.
--
-- Security model preserved:
--   - RLS remains ENABLED on all Color Hunt tables.
--   - anon, authenticated, and public remain REVOKED (default deny).
--   - Only service_role (used strictly server-side by Next.js API routes via
--     SUPABASE_SECRET_KEY) receives DML privileges.
-- =============================================================================

-- Ensure service_role can resolve objects in the public schema
grant usage on schema public to service_role;

-- Keep direct browser/public access strictly denied
revoke all on table public.color_hunt_rooms from public, anon, authenticated;
revoke all on table public.color_hunt_players from public, anon, authenticated;
revoke all on table public.color_hunt_submissions from public, anon, authenticated;

-- Grant minimum required DML privileges strictly to server-side service_role
grant select, insert, update, delete on table public.color_hunt_rooms to service_role;
grant select, insert, update, delete on table public.color_hunt_players to service_role;
grant select, insert, update, delete on table public.color_hunt_submissions to service_role;

-- Ensure cleanup helper RPC remains restricted to service_role
revoke execute on function public.cleanup_expired_color_hunt_rooms() from public, anon, authenticated;
grant execute on function public.cleanup_expired_color_hunt_rooms() to service_role;
