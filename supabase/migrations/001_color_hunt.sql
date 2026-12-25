-- =============================================================================
-- Kuwadro — Color Hunt Database Schema, RLS, Storage & Cleanup (CH.7)
-- =============================================================================
-- Run this script in the Supabase Dashboard -> SQL Editor.
-- All guest/host authentication is enforced server-side via Next.js API routes
-- using SUPABASE_SECRET_KEY and SHA-256 hashed opaque session tokens.
-- Direct browser access via anon/authenticated roles is intentionally denied.
-- =============================================================================

-- Required for gen_random_uuid()
create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Rooms Table
-- -----------------------------------------------------------------------------
create table if not exists public.color_hunt_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  host_id uuid,
  layout_id text not null,
  max_players integer not null default 4,
  color_assignment_mode text not null default 'random',
  allow_duplicate_colors boolean not null default false,
  status text not null default 'lobby',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '6 hours'),

  constraint color_hunt_rooms_code_format
    check (room_code ~ '^KWD-[A-HJ-NP-Z2-9]{4}$'),
  constraint color_hunt_rooms_max_players_range
    check (max_players between 2 and 10),
  constraint color_hunt_rooms_color_mode
    check (color_assignment_mode in ('manual', 'random')),
  constraint color_hunt_rooms_status
    check (status in ('lobby', 'in_game', 'comparison', 'closed')),
  constraint color_hunt_rooms_layout_id
    check (layout_id in ('solo', '2-picture', '4-picture', 'strip', 'strip-4', 'strip-h-3'))
);

create index if not exists idx_color_hunt_rooms_expires_at
  on public.color_hunt_rooms (expires_at);

create index if not exists idx_color_hunt_rooms_status
  on public.color_hunt_rooms (status);

-- Keep updated_at current automatically
create or replace function public.set_color_hunt_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_color_hunt_rooms_updated_at on public.color_hunt_rooms;
create trigger trg_color_hunt_rooms_updated_at
  before update on public.color_hunt_rooms
  for each row execute function public.set_color_hunt_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Players Table
-- -----------------------------------------------------------------------------
create table if not exists public.color_hunt_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.color_hunt_rooms (id) on delete cascade,
  display_name text not null,
  assigned_color text,
  is_host boolean not null default false,
  is_ready boolean not null default false,
  capture_progress integer not null default 0,
  has_submitted boolean not null default false,
  session_token_hash text not null,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),

  constraint color_hunt_players_name_length
    check (char_length(trim(display_name)) between 2 and 24),
  constraint color_hunt_players_progress_non_negative
    check (capture_progress >= 0)
);

-- Prevent duplicate display names (case-insensitive) inside the same room
create unique index if not exists idx_color_hunt_players_unique_name
  on public.color_hunt_players (room_id, lower(display_name));

-- Fast token hash lookup for authenticated API actions
create index if not exists idx_color_hunt_players_token_hash
  on public.color_hunt_players (room_id, session_token_hash);

-- Only one host per room
create unique index if not exists idx_color_hunt_players_single_host
  on public.color_hunt_players (room_id)
  where is_host = true;

-- Add FK from rooms.host_id -> players.id (nullable during creation)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'fk_color_hunt_rooms_host_id'
  ) then
    alter table public.color_hunt_rooms
      add constraint fk_color_hunt_rooms_host_id
      foreign key (host_id)
      references public.color_hunt_players (id)
      on delete set null;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Submissions Table (Completed Layouts Only)
-- -----------------------------------------------------------------------------
create table if not exists public.color_hunt_submissions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.color_hunt_rooms (id) on delete cascade,
  player_id uuid not null references public.color_hunt_players (id) on delete cascade,
  image_path text not null,
  mime_type text not null,
  size_bytes integer not null,
  submitted_at timestamptz not null default now(),

  constraint color_hunt_submissions_mime_type
    check (mime_type in ('image/webp', 'image/jpeg', 'image/png')),
  constraint color_hunt_submissions_size_limit
    check (size_bytes > 0 and size_bytes <= 3145728),
  -- Prevent duplicate submissions per player per room
  constraint color_hunt_submissions_unique_player
    unique (room_id, player_id)
);

create index if not exists idx_color_hunt_submissions_room_id
  on public.color_hunt_submissions (room_id);

-- -----------------------------------------------------------------------------
-- 4. Row Level Security (Default Deny for Direct Browser Access)
-- -----------------------------------------------------------------------------
alter table public.color_hunt_rooms enable row level security;
alter table public.color_hunt_players enable row level security;
alter table public.color_hunt_submissions enable row level security;

-- Explicitly revoke direct anon/authenticated table access so all mutations
-- and private room reads go through authorized Next.js API routes.
revoke all on table public.color_hunt_rooms from anon, authenticated;
revoke all on table public.color_hunt_players from anon, authenticated;
revoke all on table public.color_hunt_submissions from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Private Storage Bucket for Completed Color Hunt Submissions
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'color-hunt-submissions',
  'color-hunt-submissions',
  false,
  3145728,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- 6. Expiration Cleanup Helper
-- -----------------------------------------------------------------------------
-- Deletes expired/closed Color Hunt rooms (cascades to players & submissions).
-- Storage objects for those rooms should be removed by a server cron/worker
-- before calling this function so no orphaned files remain.
create or replace function public.cleanup_expired_color_hunt_rooms()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  delete from public.color_hunt_rooms
  where expires_at <= now()
     or (status = 'closed' and updated_at < now() - interval '1 hour');

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

-- Restrict cleanup RPC strictly to service_role
revoke execute on function public.cleanup_expired_color_hunt_rooms() from public, anon, authenticated;
grant execute on function public.cleanup_expired_color_hunt_rooms() to service_role;
