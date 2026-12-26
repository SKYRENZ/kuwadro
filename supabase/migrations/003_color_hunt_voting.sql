-- =============================================================================
-- Kuwadro — Color Hunt Voting & Mosaic 9 Support (Non-Destructive Migration)
-- =============================================================================
-- Run this script in Supabase Dashboard -> SQL Editor after 001 and 002.
-- Adds:
--   1. voting_enabled column on public.color_hunt_rooms (default false)
--   2. Expanded status check ('voting', 'results')
--   3. Expanded layout_id check ('mosaic')
--   4. public.color_hunt_votes table with strict constraints & RLS
--   5. service_role DML grants (anon/authenticated remain revoked)
-- =============================================================================

-- 1. Add voting_enabled flag (default OFF)
alter table public.color_hunt_rooms
  add column if not exists voting_enabled boolean not null default false;

-- 2. Expand allowed room statuses to include voting and results
alter table public.color_hunt_rooms
  drop constraint if exists color_hunt_rooms_status;
alter table public.color_hunt_rooms
  add constraint color_hunt_rooms_status
  check (status in ('lobby', 'in_game', 'comparison', 'voting', 'results', 'closed'));

-- 3. Expand allowed layout IDs to include unlocked Mosaic 9 ('mosaic')
alter table public.color_hunt_rooms
  drop constraint if exists color_hunt_rooms_layout_id;
alter table public.color_hunt_rooms
  add constraint color_hunt_rooms_layout_id
  check (layout_id in ('solo', '2-picture', '4-picture', 'strip', 'strip-4', 'strip-h-3', 'mosaic'));

-- 4. Votes table
create table if not exists public.color_hunt_votes (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.color_hunt_rooms (id) on delete cascade,
  voter_player_id uuid not null references public.color_hunt_players (id) on delete cascade,
  target_player_id uuid not null references public.color_hunt_players (id) on delete cascade,
  created_at timestamptz not null default now(),

  -- Prevent self-voting at the database level
  constraint color_hunt_votes_no_self_vote
    check (voter_player_id <> target_player_id),
  -- Exactly one vote per player per room
  constraint color_hunt_votes_unique_voter
    unique (room_id, voter_player_id)
);

create index if not exists idx_color_hunt_votes_room_id
  on public.color_hunt_votes (room_id);

-- 5. Row Level Security & Least-Privilege Grants
alter table public.color_hunt_votes enable row level security;

revoke all on table public.color_hunt_votes from public, anon, authenticated;
grant select, insert, update, delete on table public.color_hunt_votes to service_role;
