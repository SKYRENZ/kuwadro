/**
 * Server-side Color Hunt room store (persistent Supabase PostgreSQL + private Storage).
 *
 * Uses Supabase via getSupabaseAdmin() whenever SUPABASE_URL and SUPABASE_SECRET_KEY
 * are configured, ensuring rooms remain accessible across all Vercel serverless
 * instances and player devices.
 *
 * Falls back to a process-local globalThis Map ONLY when Supabase env vars are
 * absent (local offline development). Never falls back silently on DB errors.
 */

import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getLayoutById, LAYOUTS } from '@/lib/layouts';
import {
  type ComparisonSubmission,
  type CreateRoomInput,
  type GamePlayerPublic,
  type GameRoomPublic,
  type GameRoomStatus,
  HUNT_COLORS,
  isValidRoomCodeFormat,
  MAX_MAX_PLAYERS,
  MIN_MAX_PLAYERS,
  normalizeRoomCode,
  ROOM_EXPIRATION_HOURS,
  sanitizeDisplayName,
  type VotingSummary,
} from '@/lib/colorHunt/types';
import {
  COLOR_HUNT_STORAGE_BUCKET,
  getSupabaseAdmin,
} from '@/lib/colorHunt/supabaseAdmin';

interface StoredPlayer extends GamePlayerPublic {
  sessionTokenHash: string;
}

interface StoredSubmission {
  id: string;
  roomId: string;
  playerId: string;
  imageDataUrl: string;
  submittedAt: string;
}

interface StoredVote {
  id: string;
  roomId: string;
  voterPlayerId: string;
  targetPlayerId: string;
  createdAt: string;
}

interface StoredRoom {
  id: string;
  roomCode: string;
  hostId: string;
  layoutId: GameRoomPublic['layoutId'];
  maxPlayers: number;
  colorAssignmentMode: GameRoomPublic['colorAssignmentMode'];
  allowDuplicateColors: boolean;
  votingEnabled: boolean;
  status: GameRoomStatus;
  createdAt: string;
  expiresAt: string;
  players: StoredPlayer[];
  submissions: StoredSubmission[];
  votes: StoredVote[];
}

interface DbRoomRow {
  id: string;
  room_code: string;
  host_id: string | null;
  layout_id: string;
  max_players: number;
  color_assignment_mode: 'manual' | 'random';
  allow_duplicate_colors: boolean;
  voting_enabled?: boolean;
  status: GameRoomStatus;
  created_at: string;
  expires_at: string;
}

interface DbVoteRow {
  id: string;
  room_id: string;
  voter_player_id: string;
  target_player_id: string;
  created_at: string;
}

interface DbPlayerRow {
  id: string;
  room_id: string;
  display_name: string;
  assigned_color: string | null;
  is_host: boolean;
  is_ready: boolean;
  capture_progress: number;
  has_submitted: boolean;
  session_token_hash: string;
  joined_at: string;
}

interface DbSubmissionRow {
  id: string;
  room_id: string;
  player_id: string;
  image_path: string;
  mime_type: string;
  size_bytes: number;
  submitted_at: string;
}

export type ActionResult<T> =
  | ({ ok: true } & T)
  | { ok: false; status: number; code: string; error: string };

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALLOWED_IMAGE_DATA_URL = /^data:(image\/(png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;
const MAX_SUBMISSION_BYTES = 3 * 1024 * 1024; // 3 MB decoded limit

function generateCandidateCode(): string {
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `KWD-${suffix}`;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeCompareHash(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isValidColorId(colorId: unknown): colorId is string {
  return (
    typeof colorId === 'string' && HUNT_COLORS.some((c) => c.id === colorId)
  );
}

function pickRandomColor(
  players: ReadonlyArray<{ id: string; assignedColor: string | null }>,
  allowDuplicateColors: boolean,
  excludePlayerId?: string
): string | null {
  const taken = new Set(
    players
      .filter((p) => p.id !== excludePlayerId && p.assignedColor !== null)
      .map((p) => p.assignedColor as string)
  );

  const pool = allowDuplicateColors
    ? HUNT_COLORS
    : HUNT_COLORS.filter((c) => !taken.has(c.id));

  if (pool.length === 0) return null;
  const idx = crypto.randomInt(0, pool.length);
  return pool[idx].id;
}

function mapDbPlayer(row: DbPlayerRow): GamePlayerPublic {
  return {
    id: row.id,
    displayName: row.display_name,
    assignedColor: row.assigned_color,
    isHost: row.is_host,
    isReady: row.is_ready,
    captureProgress: row.capture_progress,
    hasSubmitted: row.has_submitted,
  };
}

function mapDbRoom(room: DbRoomRow, players: DbPlayerRow[]): GameRoomPublic {
  const host = players.find((p) => p.is_host);
  const resolvedLayout = getLayoutById(room.layout_id);
  return {
    id: room.id,
    roomCode: room.room_code,
    layoutId: resolvedLayout.id,
    maxPlayers: room.max_players,
    colorAssignmentMode: room.color_assignment_mode,
    allowDuplicateColors: room.allow_duplicate_colors,
    votingEnabled: Boolean(room.voting_enabled),
    status: room.status,
    createdAt: room.created_at,
    expiresAt: room.expires_at,
    playerCount: players.length,
    hostName: host?.display_name ?? 'Host',
    players: players.map(mapDbPlayer),
  };
}

function parseDataUrl(
  imageDataUrl: unknown
): { mimeType: string; ext: string; buffer: Buffer } | null {
  if (typeof imageDataUrl !== 'string') return null;
  const match = ALLOWED_IMAGE_DATA_URL.exec(imageDataUrl);
  if (!match) return null;
  const mimeType = match[1];
  const base64Data = match[3];
  const buffer = Buffer.from(base64Data, 'base64');
  const ext =
    mimeType === 'image/webp'
      ? 'webp'
      : mimeType === 'image/jpeg'
      ? 'jpg'
      : 'png';
  return { mimeType, ext, buffer };
}

export function validateCreateRoomInput(raw: unknown):
  | { ok: true; data: CreateRoomInput }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid room configuration payload.' };
  }

  const body = raw as Record<string, unknown>;
  const hostName = sanitizeDisplayName(
    typeof body.hostName === 'string' ? body.hostName : ''
  );
  if (hostName.length < 2) {
    return {
      ok: false,
      error: 'Host display name must be at least 2 characters.',
    };
  }

  const rawLayoutId =
    typeof body.layoutId === 'string' ? body.layoutId : 'solo';
  const matchedLayout = LAYOUTS.find(
    (l) => l.id === rawLayoutId && !l.locked
  );
  if (!matchedLayout) {
    return { ok: false, error: 'Selected photo layout is not available.' };
  }

  const maxPlayers = Number(body.maxPlayers);
  if (
    !Number.isInteger(maxPlayers) ||
    maxPlayers < MIN_MAX_PLAYERS ||
    maxPlayers > MAX_MAX_PLAYERS
  ) {
    return {
      ok: false,
      error: `Maximum players must be between ${MIN_MAX_PLAYERS} and ${MAX_MAX_PLAYERS}.`,
    };
  }

  const colorAssignmentMode =
    body.colorAssignmentMode === 'random' ? 'random' : 'manual';
  const allowDuplicateColors = Boolean(body.allowDuplicateColors);
  const votingEnabled = Boolean(body.votingEnabled);

  if (!allowDuplicateColors && maxPlayers > HUNT_COLORS.length) {
    return {
      ok: false,
      error: `Only ${HUNT_COLORS.length} unique colors are available. Enable duplicate colors or lower the player limit.`,
    };
  }

  const resolvedLayout = getLayoutById(matchedLayout.id);

  return {
    ok: true,
    data: {
      hostName,
      layoutId: resolvedLayout.id,
      maxPlayers,
      colorAssignmentMode,
      allowDuplicateColors,
      votingEnabled,
    },
  };
}

// -----------------------------------------------------------------------------
// Supabase PostgreSQL + Private Storage Helpers
// -----------------------------------------------------------------------------
async function dbTryTransitionToComparison(
  supabase: SupabaseClient,
  room: DbRoomRow,
  latestPlayers: DbPlayerRow[]
): Promise<{ status: GameRoomStatus; transitioned: boolean }> {
  if (
    room.status !== 'in_game' ||
    latestPlayers.length === 0 ||
    !latestPlayers.every((p) => p.has_submitted)
  ) {
    return { status: room.status, transitioned: false };
  }

  // Idempotent, race-safe conditional update: only transitions from 'in_game' once
  const { error } = await supabase
    .from('color_hunt_rooms')
    .update({ status: 'comparison' })
    .eq('id', room.id)
    .eq('status', 'in_game');

  if (error) {
    console.error('[ColorHunt] Failed to transition room to comparison:', {
      roomCode: room.room_code,
      dbCode: error.code,
      message: error.message,
    });
    return { status: room.status, transitioned: false };
  }

  return { status: 'comparison', transitioned: true };
}

async function dbLoadRoomAndPlayers(
  supabase: SupabaseClient,
  rawCode: string
): Promise<ActionResult<{ room: DbRoomRow; players: DbPlayerRow[] }>> {
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCodeFormat(code)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CODE',
      error: 'Enter a valid room code (for example, KWD-4827).',
    };
  }

  const { data: room, error: roomErr } = await supabase
    .from('color_hunt_rooms')
    .select('*')
    .eq('room_code', code)
    .maybeSingle<DbRoomRow>();

  if (roomErr) {
    const isPermissionError = roomErr.code === '42501';
    console.error('[ColorHunt] Room lookup error:', {
      code,
      dbCode: roomErr.code,
      message: roomErr.message,
    });
    return {
      ok: false,
      status: 500,
      code: isPermissionError ? 'ROOM_PERMISSION_ERROR' : 'ROOM_LOOKUP_FAILED',
      error: isPermissionError
        ? 'Color Hunt room storage permissions are not configured. Please try again later.'
        : 'Unable to look up room right now. Please try again.',
    };
  }

  if (!room) {
    return {
      ok: false,
      status: 404,
      code: 'ROOM_NOT_FOUND',
      error: 'Room not found. Double-check the code or invitation link.',
    };
  }

  if (Date.parse(room.expires_at) <= Date.now()) {
    return {
      ok: false,
      status: 410,
      code: 'ROOM_EXPIRED',
      error: 'This room has expired. Ask the host to create a new game.',
    };
  }

  const { data: players, error: playersErr } = await supabase
    .from('color_hunt_players')
    .select('*')
    .eq('room_id', room.id)
    .order('joined_at', { ascending: true });

  if (playersErr) {
    const isPermissionError = playersErr.code === '42501';
    console.error('[ColorHunt] Players lookup error:', {
      roomCode: code,
      dbCode: playersErr.code,
      message: playersErr.message,
    });
    return {
      ok: false,
      status: 500,
      code: isPermissionError ? 'ROOM_PERMISSION_ERROR' : 'ROOM_LOOKUP_FAILED',
      error: isPermissionError
        ? 'Color Hunt room storage permissions are not configured. Please try again later.'
        : 'Unable to load room players right now. Please try again.',
    };
  }

  const playerRows = (players ?? []) as DbPlayerRow[];

  // Self-healing recovery: if every actual participant already submitted while
  // status remained 'in_game' (e.g., from a prior concurrent submit), atomically
  // promote the room to 'comparison' now.
  if (
    room.status === 'in_game' &&
    playerRows.length > 0 &&
    playerRows.every((p) => p.has_submitted)
  ) {
    const promoted = await dbTryTransitionToComparison(
      supabase,
      room,
      playerRows
    );
    return {
      ok: true,
      room: { ...room, status: promoted.status },
      players: playerRows,
    };
  }

  return {
    ok: true,
    room,
    players: playerRows,
  };
}

function dbAuthenticatePlayer(
  players: DbPlayerRow[],
  token: string
): DbPlayerRow | null {
  if (!token) return null;
  const tokenHash = hashToken(token);
  return (
    players.find((p) => safeCompareHash(p.session_token_hash, tokenHash)) ??
    null
  );
}

async function dbDeleteRoomStorageObjects(
  supabase: SupabaseClient,
  roomId: string
): Promise<void> {
  try {
    const { data: subs } = await supabase
      .from('color_hunt_submissions')
      .select('image_path')
      .eq('room_id', roomId);

    const paths = (subs ?? [])
      .map((s) => (s as { image_path?: string }).image_path)
      .filter((p): p is string => Boolean(p));

    if (paths.length > 0) {
      await supabase.storage.from(COLOR_HUNT_STORAGE_BUCKET).remove(paths);
    }
  } catch (err) {
    console.error('[ColorHunt] Storage cleanup error:', err);
  }
}

// -----------------------------------------------------------------------------
// In-Memory Fallback (ONLY when Supabase env vars are missing)
// -----------------------------------------------------------------------------
const globalForRooms = globalThis as unknown as {
  __kuwadroColorHuntRooms?: Map<string, StoredRoom>;
};

function getRoomMap(): Map<string, StoredRoom> {
  if (!globalForRooms.__kuwadroColorHuntRooms) {
    globalForRooms.__kuwadroColorHuntRooms = new Map<string, StoredRoom>();
  }
  return globalForRooms.__kuwadroColorHuntRooms;
}

function memToPublicPlayer(player: StoredPlayer): GamePlayerPublic {
  return {
    id: player.id,
    displayName: player.displayName,
    assignedColor: player.assignedColor,
    isHost: player.isHost,
    isReady: player.isReady,
    captureProgress: player.captureProgress,
    hasSubmitted: player.hasSubmitted,
  };
}

function memToPublicRoom(room: StoredRoom): GameRoomPublic {
  const host = room.players.find((p) => p.isHost);
  return {
    id: room.id,
    roomCode: room.roomCode,
    layoutId: room.layoutId,
    maxPlayers: room.maxPlayers,
    colorAssignmentMode: room.colorAssignmentMode,
    allowDuplicateColors: room.allowDuplicateColors,
    votingEnabled: room.votingEnabled,
    status: room.status,
    createdAt: room.createdAt,
    expiresAt: room.expiresAt,
    playerCount: room.players.length,
    hostName: host?.displayName ?? 'Host',
    players: room.players.map(memToPublicPlayer),
  };
}

function memGetMutableRoom(rawCode: string): ActionResult<{ room: StoredRoom }> {
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCodeFormat(code)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CODE',
      error: 'Enter a valid room code (for example, KWD-4827).',
    };
  }
  const rooms = getRoomMap();
  const room = rooms.get(code);
  if (!room) {
    return {
      ok: false,
      status: 404,
      code: 'ROOM_NOT_FOUND',
      error: 'Room not found. Double-check the code or invitation link.',
    };
  }
  if (Date.parse(room.expiresAt) <= Date.now()) {
    room.submissions = [];
    rooms.delete(code);
    return {
      ok: false,
      status: 410,
      code: 'ROOM_EXPIRED',
      error: 'This room has expired. Ask the host to create a new game.',
    };
  }
  return { ok: true, room };
}

function memAuthenticatePlayer(
  room: StoredRoom,
  token: string
): StoredPlayer | null {
  if (!token) return null;
  const tokenHash = hashToken(token);
  return (
    room.players.find((p) => safeCompareHash(p.sessionTokenHash, tokenHash)) ??
    null
  );
}

// -----------------------------------------------------------------------------
// Public Async Room Store API
// -----------------------------------------------------------------------------
export async function createColorHuntRoom(input: CreateRoomInput): Promise<{
  room: GameRoomPublic;
  invitePath: string;
  hostPlayerId: string;
  hostToken: string;
}> {
  const supabase = getSupabaseAdmin();
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + ROOM_EXPIRATION_HOURS * 60 * 60 * 1000
  );
  const hostToken = crypto.randomBytes(24).toString('base64url');
  const initialColor =
    input.colorAssignmentMode === 'random'
      ? pickRandomColor([], input.allowDuplicateColors)
      : null;

  if (supabase) {
    let createdRoom: DbRoomRow | null = null;
    for (let attempt = 0; attempt < 15; attempt += 1) {
      const candidate = generateCandidateCode();
      const { data, error } = await supabase
        .from('color_hunt_rooms')
        .insert({
          room_code: candidate,
          layout_id: input.layoutId,
          max_players: input.maxPlayers,
          color_assignment_mode: input.colorAssignmentMode,
          allow_duplicate_colors: input.allowDuplicateColors,
          voting_enabled: input.votingEnabled,
          status: 'lobby',
          expires_at: expiresAt.toISOString(),
        })
        .select('*')
        .single<DbRoomRow>();

      if (!error && data) {
        createdRoom = data;
        break;
      }
      if (error?.code === '23505') {
        continue;
      }
      console.error('[ColorHunt] Failed to create room in Supabase:', {
        dbCode: error?.code,
        message: error?.message,
      });
      throw new Error('Unable to create game room in database.');
    }

    if (!createdRoom) {
      throw new Error('Unable to generate a unique room code. Please try again.');
    }

    const { data: hostPlayer, error: hostErr } = await supabase
      .from('color_hunt_players')
      .insert({
        room_id: createdRoom.id,
        display_name: input.hostName,
        assigned_color: initialColor,
        is_host: true,
        is_ready: false,
        capture_progress: 0,
        has_submitted: false,
        session_token_hash: hashToken(hostToken),
      })
      .select('*')
      .single<DbPlayerRow>();

    if (hostErr || !hostPlayer) {
      await supabase.from('color_hunt_rooms').delete().eq('id', createdRoom.id);
      console.error('[ColorHunt] Failed to create host player:', {
        dbCode: hostErr?.code,
        message: hostErr?.message,
      });
      throw new Error('Unable to register host in game room.');
    }

    await supabase
      .from('color_hunt_rooms')
      .update({ host_id: hostPlayer.id })
      .eq('id', createdRoom.id);

    const publicRoom = mapDbRoom(
      { ...createdRoom, host_id: hostPlayer.id },
      [hostPlayer]
    );

    return {
      room: publicRoom,
      invitePath: `/color-hunt/room/${createdRoom.room_code}`,
      hostPlayerId: hostPlayer.id,
      hostToken,
    };
  }

  console.warn('[ColorHunt] Supabase env vars missing; using in-memory store.');
  const rooms = getRoomMap();
  let roomCode = generateCandidateCode();
  for (let i = 0; i < 20 && rooms.has(roomCode); i += 1) {
    roomCode = generateCandidateCode();
  }
  const roomId = crypto.randomUUID();
  const hostPlayerId = crypto.randomUUID();

  const room: StoredRoom = {
    id: roomId,
    roomCode,
    hostId: hostPlayerId,
    layoutId: input.layoutId,
    maxPlayers: input.maxPlayers,
    colorAssignmentMode: input.colorAssignmentMode,
    allowDuplicateColors: input.allowDuplicateColors,
    votingEnabled: input.votingEnabled,
    status: 'lobby',
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    players: [
      {
        id: hostPlayerId,
        displayName: input.hostName,
        assignedColor: initialColor,
        isHost: true,
        isReady: false,
        captureProgress: 0,
        hasSubmitted: false,
        sessionTokenHash: hashToken(hostToken),
      },
    ],
    submissions: [],
    votes: [],
  };
  rooms.set(roomCode, room);

  return {
    room: memToPublicRoom(room),
    invitePath: `/color-hunt/room/${roomCode}`,
    hostPlayerId,
    hostToken,
  };
}

export async function getRoomByCode(
  rawCode: string
): Promise<ActionResult<{ room: GameRoomPublic }>> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const loaded = await dbLoadRoomAndPlayers(supabase, rawCode);
    if (!loaded.ok) return loaded;
    return { ok: true, room: mapDbRoom(loaded.room, loaded.players) };
  }

  const lookup = memGetMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  return { ok: true, room: memToPublicRoom(lookup.room) };
}

export async function validateJoinableRoom(
  rawCode: string
): Promise<ActionResult<{ room: GameRoomPublic }>> {
  const lookup = await getRoomByCode(rawCode);
  if (!lookup.ok) return lookup;

  if (lookup.room.status === 'closed') {
    return {
      ok: false,
      status: 410,
      code: 'ROOM_CLOSED',
      error: 'This room has been closed by the host.',
    };
  }

  if (lookup.room.status !== 'lobby') {
    return {
      ok: false,
      status: 409,
      code: 'ROOM_ALREADY_STARTED',
      error: 'This game has already started and is no longer accepting players.',
    };
  }

  if (lookup.room.playerCount >= lookup.room.maxPlayers) {
    return {
      ok: false,
      status: 409,
      code: 'ROOM_FULL',
      error: 'This room is already full.',
    };
  }

  return lookup;
}

export async function joinRoomAsPlayer(
  rawCode: string,
  payload: { displayName?: unknown; colorId?: unknown }
): Promise<
  ActionResult<{
    room: GameRoomPublic;
    playerId: string;
    playerToken: string;
  }>
> {
  const displayName = sanitizeDisplayName(
    typeof payload.displayName === 'string' ? payload.displayName : ''
  );
  if (displayName.length < 2) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_NAME',
      error: 'Display name must be at least 2 characters.',
    };
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const loaded = await dbLoadRoomAndPlayers(supabase, rawCode);
    if (!loaded.ok) return loaded;
    const { room, players } = loaded;

    if (room.status === 'closed') {
      return {
        ok: false,
        status: 410,
        code: 'ROOM_CLOSED',
        error: 'This room has been closed by the host.',
      };
    }
    if (room.status !== 'lobby') {
      return {
        ok: false,
        status: 409,
        code: 'ROOM_ALREADY_STARTED',
        error: 'This game is no longer accepting new players.',
      };
    }
    if (players.length >= room.max_players) {
      return {
        ok: false,
        status: 409,
        code: 'ROOM_FULL',
        error: 'This room is already full.',
      };
    }
    if (
      players.some(
        (p) => p.display_name.toLowerCase() === displayName.toLowerCase()
      )
    ) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_NAME',
        error: 'That display name is already taken in this room.',
      };
    }

    let assignedColor: string | null = null;
    if (room.color_assignment_mode === 'random') {
      assignedColor = pickRandomColor(
        players.map((p) => ({ id: p.id, assignedColor: p.assigned_color })),
        room.allow_duplicate_colors
      );
      if (!assignedColor) {
        return {
          ok: false,
          status: 409,
          code: 'NO_COLORS_LEFT',
          error: 'No available colors remain in this room.',
        };
      }
    } else if (payload.colorId !== undefined && payload.colorId !== null) {
      if (!isValidColorId(payload.colorId)) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_COLOR',
          error: 'Please choose a valid color from the palette.',
        };
      }
      if (
        !room.allow_duplicate_colors &&
        players.some((p) => p.assigned_color === payload.colorId)
      ) {
        return {
          ok: false,
          status: 409,
          code: 'COLOR_TAKEN',
          error: 'That color is already taken by another player.',
        };
      }
      assignedColor = payload.colorId;
    }

    const playerToken = crypto.randomBytes(24).toString('base64url');
    const { data: inserted, error } = await supabase
      .from('color_hunt_players')
      .insert({
        room_id: room.id,
        display_name: displayName,
        assigned_color: assignedColor,
        is_host: false,
        is_ready: false,
        capture_progress: 0,
        has_submitted: false,
        session_token_hash: hashToken(playerToken),
      })
      .select('*')
      .single<DbPlayerRow>();

    if (error || !inserted) {
      if (error?.code === '23505') {
        return {
          ok: false,
          status: 409,
          code: 'DUPLICATE_NAME',
          error: 'That display name is already taken in this room.',
        };
      }
      console.error('[ColorHunt] Failed to join room:', {
        dbCode: error?.code,
        message: error?.message,
      });
      return {
        ok: false,
        status: 500,
        code: 'JOIN_FAILED',
        error: 'Unable to join room right now. Please try again.',
      };
    }

    return {
      ok: true,
      room: mapDbRoom(room, [...players, inserted]),
      playerId: inserted.id,
      playerToken,
    };
  }

  const lookup = memGetMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;

  if (room.status === 'closed') {
    return { ok: false, status: 410, code: 'ROOM_CLOSED', error: 'This room has been closed by the host.' };
  }
  if (room.status !== 'lobby') {
    return { ok: false, status: 409, code: 'ROOM_ALREADY_STARTED', error: 'This game is no longer accepting new players.' };
  }
  if (room.players.length >= room.maxPlayers) {
    return { ok: false, status: 409, code: 'ROOM_FULL', error: 'This room is already full.' };
  }
  if (room.players.some((p) => p.displayName.toLowerCase() === displayName.toLowerCase())) {
    return { ok: false, status: 409, code: 'DUPLICATE_NAME', error: 'That display name is already taken in this room.' };
  }

  let assignedColor: string | null = null;
  if (room.colorAssignmentMode === 'random') {
    assignedColor = pickRandomColor(room.players, room.allowDuplicateColors);
    if (!assignedColor) {
      return { ok: false, status: 409, code: 'NO_COLORS_LEFT', error: 'No available colors remain in this room.' };
    }
  } else if (payload.colorId !== undefined && payload.colorId !== null) {
    if (!isValidColorId(payload.colorId)) {
      return { ok: false, status: 400, code: 'INVALID_COLOR', error: 'Please choose a valid color from the palette.' };
    }
    if (!room.allowDuplicateColors && room.players.some((p) => p.assignedColor === payload.colorId)) {
      return { ok: false, status: 409, code: 'COLOR_TAKEN', error: 'That color is already taken by another player.' };
    }
    assignedColor = payload.colorId;
  }

  const playerId = crypto.randomUUID();
  const playerToken = crypto.randomBytes(24).toString('base64url');
  room.players.push({
    id: playerId,
    displayName,
    assignedColor,
    isHost: false,
    isReady: false,
    captureProgress: 0,
    hasSubmitted: false,
    sessionTokenHash: hashToken(playerToken),
  });

  return { ok: true, room: memToPublicRoom(room), playerId, playerToken };
}

export async function updatePlayerInRoom(
  rawCode: string,
  token: string,
  updates: {
    displayName?: unknown;
    colorId?: unknown;
    isReady?: unknown;
    captureProgress?: unknown;
  }
): Promise<ActionResult<{ room: GameRoomPublic }>> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const loaded = await dbLoadRoomAndPlayers(supabase, rawCode);
    if (!loaded.ok) return loaded;
    const { room, players } = loaded;

    const player = dbAuthenticatePlayer(players, token);
    if (!player) {
      return {
        ok: false,
        status: 401,
        code: 'ROOM_ACCESS_DENIED',
        error: 'Your player session is invalid. Please rejoin the room.',
      };
    }

    const patch: Record<string, unknown> = {
      last_seen_at: new Date().toISOString(),
    };

    if (updates.captureProgress !== undefined) {
      if (room.status !== 'in_game') {
        return { ok: false, status: 409, code: 'GAME_NOT_ACTIVE', error: 'Capture progress can only be updated during an active game.' };
      }
      if (player.has_submitted) {
        return { ok: false, status: 409, code: 'ALREADY_SUBMITTED', error: 'Your entry is already submitted and locked.' };
      }
      const layout = getLayoutById(room.layout_id);
      const nextProgress = Number(updates.captureProgress);
      if (!Number.isInteger(nextProgress) || nextProgress < 0 || nextProgress > layout.count) {
        return { ok: false, status: 400, code: 'INVALID_PROGRESS', error: 'Invalid capture progress value.' };
      }
      patch.capture_progress = nextProgress;
    }

    const hasLobbyFields =
      updates.displayName !== undefined ||
      updates.colorId !== undefined ||
      updates.isReady !== undefined;

    if (hasLobbyFields) {
      if (room.status !== 'lobby') {
        return { ok: false, status: 409, code: 'LOBBY_LOCKED', error: 'Player settings are locked once the game has started.' };
      }
      if (updates.displayName !== undefined) {
        const nextName = sanitizeDisplayName(typeof updates.displayName === 'string' ? updates.displayName : '');
        if (nextName.length < 2) {
          return { ok: false, status: 400, code: 'INVALID_NAME', error: 'Display name must be at least 2 characters.' };
        }
        if (players.some((p) => p.id !== player.id && p.display_name.toLowerCase() === nextName.toLowerCase())) {
          return { ok: false, status: 409, code: 'DUPLICATE_NAME', error: 'That display name is already taken in this room.' };
        }
        patch.display_name = nextName;
      }
      if (updates.colorId !== undefined) {
        if (room.color_assignment_mode !== 'manual') {
          return { ok: false, status: 403, code: 'RANDOM_MODE_LOCKED', error: 'Colors are assigned randomly in this room.' };
        }
        if (!isValidColorId(updates.colorId)) {
          return { ok: false, status: 400, code: 'INVALID_COLOR', error: 'Please select a valid color from the palette.' };
        }
        if (!room.allow_duplicate_colors && players.some((p) => p.id !== player.id && p.assigned_color === updates.colorId)) {
          return { ok: false, status: 409, code: 'COLOR_TAKEN', error: 'That color is already taken by another player.' };
        }
        patch.assigned_color = updates.colorId;
      }
      if (typeof updates.isReady === 'boolean') {
        const effectiveColor = (patch.assigned_color as string | undefined) ?? player.assigned_color;
        if (updates.isReady && !effectiveColor) {
          return { ok: false, status: 400, code: 'COLOR_REQUIRED', error: 'Pick a color before marking yourself ready.' };
        }
        patch.is_ready = updates.isReady;
      }
    }

    const { data: updated, error } = await supabase
      .from('color_hunt_players')
      .update(patch)
      .eq('id', player.id)
      .select('*')
      .single<DbPlayerRow>();

    if (error || !updated) {
      console.error('[ColorHunt] Player update error:', { dbCode: error?.code, message: error?.message });
      return { ok: false, status: 500, code: 'UPDATE_FAILED', error: 'Unable to update player settings.' };
    }

    const nextPlayers = players.map((p) => (p.id === updated.id ? updated : p));
    return { ok: true, room: mapDbRoom(room, nextPlayers) };
  }

  const lookup = memGetMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;
  const player = memAuthenticatePlayer(room, token);
  if (!player) {
    return { ok: false, status: 401, code: 'ROOM_ACCESS_DENIED', error: 'Your player session is invalid. Please rejoin the room.' };
  }
  if (updates.captureProgress !== undefined) {
    if (room.status !== 'in_game') {
      return { ok: false, status: 409, code: 'GAME_NOT_ACTIVE', error: 'Capture progress can only be updated during an active game.' };
    }
    if (player.hasSubmitted) {
      return { ok: false, status: 409, code: 'ALREADY_SUBMITTED', error: 'Your entry is already submitted and locked.' };
    }
    const layout = getLayoutById(room.layoutId);
    const nextProgress = Number(updates.captureProgress);
    if (!Number.isInteger(nextProgress) || nextProgress < 0 || nextProgress > layout.count) {
      return { ok: false, status: 400, code: 'INVALID_PROGRESS', error: 'Invalid capture progress value.' };
    }
    player.captureProgress = nextProgress;
    if (updates.displayName === undefined && updates.colorId === undefined && updates.isReady === undefined) {
      return { ok: true, room: memToPublicRoom(room) };
    }
  }
  if (room.status !== 'lobby') {
    return { ok: false, status: 409, code: 'LOBBY_LOCKED', error: 'Player settings are locked once the game has started.' };
  }
  if (updates.displayName !== undefined) {
    const nextName = sanitizeDisplayName(typeof updates.displayName === 'string' ? updates.displayName : '');
    if (nextName.length < 2) {
      return { ok: false, status: 400, code: 'INVALID_NAME', error: 'Display name must be at least 2 characters.' };
    }
    if (room.players.some((p) => p.id !== player.id && p.displayName.toLowerCase() === nextName.toLowerCase())) {
      return { ok: false, status: 409, code: 'DUPLICATE_NAME', error: 'That display name is already taken in this room.' };
    }
    player.displayName = nextName;
  }
  if (updates.colorId !== undefined) {
    if (room.colorAssignmentMode !== 'manual') {
      return { ok: false, status: 403, code: 'RANDOM_MODE_LOCKED', error: 'Colors are assigned randomly in this room.' };
    }
    if (!isValidColorId(updates.colorId)) {
      return { ok: false, status: 400, code: 'INVALID_COLOR', error: 'Please select a valid color from the palette.' };
    }
    if (!room.allowDuplicateColors && room.players.some((p) => p.id !== player.id && p.assignedColor === updates.colorId)) {
      return { ok: false, status: 409, code: 'COLOR_TAKEN', error: 'That color is already taken by another player.' };
    }
    player.assignedColor = updates.colorId;
  }
  if (typeof updates.isReady === 'boolean') {
    if (updates.isReady && !player.assignedColor) {
      return { ok: false, status: 400, code: 'COLOR_REQUIRED', error: 'Pick a color before marking yourself ready.' };
    }
    player.isReady = updates.isReady;
  }
  return { ok: true, room: memToPublicRoom(room) };
}

export async function leaveRoom(
  rawCode: string,
  token: string
): Promise<ActionResult<{ room: GameRoomPublic }>> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const loaded = await dbLoadRoomAndPlayers(supabase, rawCode);
    if (!loaded.ok) return loaded;
    const { room, players } = loaded;
    const player = dbAuthenticatePlayer(players, token);
    if (!player) {
      return { ok: false, status: 401, code: 'ROOM_ACCESS_DENIED', error: 'Invalid player session.' };
    }

    // Only close the room if the host leaves while still in the lobby;
    // active games remain accessible so other players can finish.
    if (player.is_host && room.status === 'lobby') {
      await dbDeleteRoomStorageObjects(supabase, room.id);
      await supabase
        .from('color_hunt_rooms')
        .update({ status: 'closed' })
        .eq('id', room.id);
      return { ok: true, room: mapDbRoom({ ...room, status: 'closed' }, players) };
    }

    if (!player.is_host) {
      await supabase.from('color_hunt_players').delete().eq('id', player.id);
      const nextPlayers = players.filter((p) => p.id !== player.id);
      return { ok: true, room: mapDbRoom(room, nextPlayers) };
    }

    return { ok: true, room: mapDbRoom(room, players) };
  }

  const lookup = memGetMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;
  const player = memAuthenticatePlayer(room, token);
  if (!player) {
    return { ok: false, status: 401, code: 'ROOM_ACCESS_DENIED', error: 'Invalid player session.' };
  }
  if (player.isHost && room.status === 'lobby') {
    room.status = 'closed';
    room.submissions = [];
  } else if (!player.isHost) {
    room.players = room.players.filter((p) => p.id !== player.id);
    room.submissions = room.submissions.filter((s) => s.playerId !== player.id);
  }
  return { ok: true, room: memToPublicRoom(room) };
}

export async function runHostAction(
  rawCode: string,
  hostToken: string,
  action: 'start' | 'remove' | 'close' | 'start_voting',
  targetPlayerId?: string
): Promise<ActionResult<{ room: GameRoomPublic }>> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const loaded = await dbLoadRoomAndPlayers(supabase, rawCode);
    if (!loaded.ok) return loaded;
    const { room, players } = loaded;
    const actor = dbAuthenticatePlayer(players, hostToken);
    if (!actor || !actor.is_host) {
      return { ok: false, status: 403, code: 'FORBIDDEN', error: 'Only the room host can perform this action.' };
    }

    if (action === 'close') {
      await dbDeleteRoomStorageObjects(supabase, room.id);
      await supabase.from('color_hunt_submissions').delete().eq('room_id', room.id);
      await supabase.from('color_hunt_rooms').update({ status: 'closed' }).eq('id', room.id);
      return { ok: true, room: mapDbRoom({ ...room, status: 'closed' }, players) };
    }

    if (action === 'start_voting') {
      if (!room.voting_enabled) {
        return { ok: false, status: 400, code: 'VOTING_DISABLED', error: 'Voting is not enabled for this room.' };
      }
      if (room.status !== 'comparison') {
        return { ok: false, status: 409, code: 'INVALID_STAGE', error: 'Voting can only start from the comparison gallery.' };
      }
      const { error } = await supabase
        .from('color_hunt_rooms')
        .update({ status: 'voting' })
        .eq('id', room.id)
        .eq('status', 'comparison');
      if (error) {
        console.error('[ColorHunt] Failed to start voting:', { dbCode: error.code, message: error.message });
        return { ok: false, status: 500, code: 'START_VOTING_FAILED', error: 'Unable to start voting right now.' };
      }
      return { ok: true, room: mapDbRoom({ ...room, status: 'voting' }, players) };
    }

    if (room.status !== 'lobby') {
      return { ok: false, status: 409, code: 'LOBBY_LOCKED', error: 'This action is only available while in the lobby.' };
    }

    if (action === 'remove') {
      if (!targetPlayerId || targetPlayerId === actor.id) {
        return { ok: false, status: 400, code: 'INVALID_TARGET', error: 'Cannot remove that player.' };
      }
      await supabase.from('color_hunt_players').delete().eq('id', targetPlayerId).eq('room_id', room.id);
      return { ok: true, room: mapDbRoom(room, players.filter((p) => p.id !== targetPlayerId)) };
    }

    if (action === 'start') {
      if (players.length < 2) {
        return { ok: false, status: 400, code: 'NOT_ENOUGH_PLAYERS', error: 'At least 2 players are required to start Color Hunt.' };
      }
      if (players.some((p) => !p.assigned_color)) {
        return { ok: false, status: 400, code: 'COLOR_REQUIRED', error: 'Every player must have an assigned color before starting.' };
      }
      if (players.some((p) => !p.is_ready)) {
        return { ok: false, status: 400, code: 'PLAYERS_NOT_READY', error: 'Wait until every player is marked ready.' };
      }
      const { error } = await supabase.from('color_hunt_rooms').update({ status: 'in_game' }).eq('id', room.id);
      if (error) {
        console.error('[ColorHunt] Failed to start room:', { dbCode: error.code, message: error.message });
        return { ok: false, status: 500, code: 'START_FAILED', error: 'Unable to start the game right now.' };
      }
      return { ok: true, room: mapDbRoom({ ...room, status: 'in_game' }, players) };
    }

    return { ok: false, status: 400, code: 'INVALID_ACTION', error: 'Unsupported host action.' };
  }

  const lookup = memGetMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;
  const actor = memAuthenticatePlayer(room, hostToken);
  if (!actor || !actor.isHost) {
    return { ok: false, status: 403, code: 'FORBIDDEN', error: 'Only the room host can perform this action.' };
  }
  if (action === 'close') {
    room.status = 'closed';
    room.submissions = [];
    room.votes = [];
    return { ok: true, room: memToPublicRoom(room) };
  }
  if (action === 'start_voting') {
    if (!room.votingEnabled) {
      return { ok: false, status: 400, code: 'VOTING_DISABLED', error: 'Voting is not enabled for this room.' };
    }
    if (room.status !== 'comparison') {
      return { ok: false, status: 409, code: 'INVALID_STAGE', error: 'Voting can only start from the comparison gallery.' };
    }
    room.status = 'voting';
    return { ok: true, room: memToPublicRoom(room) };
  }
  if (room.status !== 'lobby') {
    return { ok: false, status: 409, code: 'LOBBY_LOCKED', error: 'This action is only available while in the lobby.' };
  }
  if (action === 'remove') {
    if (!targetPlayerId || targetPlayerId === actor.id) {
      return { ok: false, status: 400, code: 'INVALID_TARGET', error: 'Cannot remove that player.' };
    }
    room.players = room.players.filter((p) => p.id !== targetPlayerId);
    return { ok: true, room: memToPublicRoom(room) };
  }
  if (action === 'start') {
    if (room.players.length < 2) {
      return { ok: false, status: 400, code: 'NOT_ENOUGH_PLAYERS', error: 'At least 2 players are required to start Color Hunt.' };
    }
    if (room.players.some((p) => !p.assignedColor)) {
      return { ok: false, status: 400, code: 'COLOR_REQUIRED', error: 'Every player must have an assigned color before starting.' };
    }
    if (room.players.some((p) => !p.isReady)) {
      return { ok: false, status: 400, code: 'PLAYERS_NOT_READY', error: 'Wait until every player is marked ready.' };
    }
    room.status = 'in_game';
    return { ok: true, room: memToPublicRoom(room) };
  }
  return { ok: false, status: 400, code: 'INVALID_ACTION', error: 'Unsupported host action.' };
}

export async function submitPlayerEntry(
  rawCode: string,
  token: string,
  imageDataUrl: unknown
): Promise<ActionResult<{ room: GameRoomPublic; submittedAt: string }>> {
  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_IMAGE',
      error: 'Invalid image format. Only WebP, JPEG, or PNG images are allowed.',
    };
  }
  if (parsed.buffer.byteLength > MAX_SUBMISSION_BYTES) {
    return {
      ok: false,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      error: 'Your photo is too large. Please try again.',
    };
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const loaded = await dbLoadRoomAndPlayers(supabase, rawCode);
    if (!loaded.ok) return loaded;
    const { room, players } = loaded;
    const player = dbAuthenticatePlayer(players, token);
    if (!player) {
      return { ok: false, status: 401, code: 'ROOM_ACCESS_DENIED', error: 'Your player session is invalid. Please rejoin the room.' };
    }
    if (room.status !== 'in_game') {
      return { ok: false, status: 409, code: 'GAME_NOT_ACTIVE', error: 'Submissions are only accepted while the game is in progress.' };
    }
    if (player.has_submitted) {
      return { ok: false, status: 409, code: 'ALREADY_SUBMITTED', error: 'Your Color Hunt entry has already been submitted and locked.' };
    }

    const storagePath = `${room.id}/${player.id}-${crypto.randomUUID()}.${parsed.ext}`;
    const { error: uploadErr } = await supabase.storage
      .from(COLOR_HUNT_STORAGE_BUCKET)
      .upload(storagePath, parsed.buffer, {
        contentType: parsed.mimeType,
        upsert: false,
      });

    if (uploadErr) {
      console.error('[ColorHunt] Storage upload error:', { message: uploadErr.message });
      return {
        ok: false,
        status: 500,
        code: 'UPLOAD_FAILED',
        error: 'Upload failed. Check your connection and retry.',
      };
    }

    const submittedAt = new Date().toISOString();
    const { error: subErr } = await supabase
      .from('color_hunt_submissions')
      .insert({
        room_id: room.id,
        player_id: player.id,
        image_path: storagePath,
        mime_type: parsed.mimeType,
        size_bytes: parsed.buffer.byteLength,
        submitted_at: submittedAt,
      });

    if (subErr) {
      await supabase.storage.from(COLOR_HUNT_STORAGE_BUCKET).remove([storagePath]);
      if (subErr.code === '23505') {
        return { ok: false, status: 409, code: 'ALREADY_SUBMITTED', error: 'Your entry has already been submitted.' };
      }
      console.error('[ColorHunt] Submission insert error:', { dbCode: subErr.code, message: subErr.message });
      return { ok: false, status: 500, code: 'SUBMIT_FAILED', error: 'Your submission could not be completed.' };
    }

    const layout = getLayoutById(room.layout_id);
    const { error: playerUpdateErr } = await supabase
      .from('color_hunt_players')
      .update({
        has_submitted: true,
        capture_progress: layout.count,
        last_seen_at: submittedAt,
      })
      .eq('id', player.id);

    if (playerUpdateErr) {
      console.error('[ColorHunt] Failed to mark player submitted:', {
        roomCode: room.room_code,
        dbCode: playerUpdateErr.code,
        message: playerUpdateErr.message,
      });
      return {
        ok: false,
        status: 500,
        code: 'SUBMIT_FAILED',
        error: 'Your submission could not be finalized. Please retry.',
      };
    }

    // Re-query authoritative participant rows AFTER updating this player so
    // concurrent submissions can never miss each other's completion status.
    const { data: freshPlayers, error: freshErr } = await supabase
      .from('color_hunt_players')
      .select('*')
      .eq('room_id', room.id)
      .order('joined_at', { ascending: true });

    const authoritativePlayers =
      !freshErr && freshPlayers
        ? (freshPlayers as DbPlayerRow[])
        : players.map((p) =>
            p.id === player.id
              ? { ...p, has_submitted: true, capture_progress: layout.count }
              : p
          );

    const { status: nextStatus } = await dbTryTransitionToComparison(
      supabase,
      room,
      authoritativePlayers
    );

    return {
      ok: true,
      room: mapDbRoom({ ...room, status: nextStatus }, authoritativePlayers),
      submittedAt,
    };
  }

  const lookup = memGetMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;
  const player = memAuthenticatePlayer(room, token);
  if (!player) {
    return { ok: false, status: 401, code: 'ROOM_ACCESS_DENIED', error: 'Your player session is invalid. Please rejoin the room.' };
  }
  if (room.status !== 'in_game') {
    return { ok: false, status: 409, code: 'GAME_NOT_ACTIVE', error: 'Submissions are only accepted while the game is in progress.' };
  }
  if (player.hasSubmitted) {
    return { ok: false, status: 409, code: 'ALREADY_SUBMITTED', error: 'Your Color Hunt entry has already been submitted and locked.' };
  }
  const layout = getLayoutById(room.layoutId);
  const submittedAt = new Date().toISOString();
  room.submissions.push({
    id: crypto.randomUUID(),
    roomId: room.id,
    playerId: player.id,
    imageDataUrl: imageDataUrl as string,
    submittedAt,
  });
  player.hasSubmitted = true;
  player.captureProgress = layout.count;
  if (room.players.length > 0 && room.players.every((p) => p.hasSubmitted)) {
    room.status = 'comparison';
  }
  return { ok: true, room: memToPublicRoom(room), submittedAt };
}

function buildVotingSummary(
  status: GameRoomStatus,
  eligibleVotersCount: number,
  votes: ReadonlyArray<{ voterPlayerId: string; targetPlayerId: string }>,
  viewerPlayerId: string
): VotingSummary {
  const viewerVote = votes.find((v) => v.voterPlayerId === viewerPlayerId);
  let winnerPlayerIds: string[] = [];
  let isTie = false;

  if (status === 'results' && votes.length > 0) {
    const counts = new Map<string, number>();
    for (const v of votes) {
      counts.set(v.targetPlayerId, (counts.get(v.targetPlayerId) ?? 0) + 1);
    }
    const maxVotes = Math.max(...counts.values());
    winnerPlayerIds = [...counts.entries()]
      .filter(([, count]) => count === maxVotes)
      .map(([id]) => id);
    isTie = winnerPlayerIds.length > 1;
  }

  return {
    totalEligibleVoters: eligibleVotersCount,
    votesCast: votes.length,
    viewerHasVoted: Boolean(viewerVote),
    viewerTargetPlayerId: viewerVote?.targetPlayerId ?? null,
    winnerPlayerIds,
    isTie,
  };
}

export async function castPlayerVote(
  rawCode: string,
  token: string,
  targetPlayerId: string
): Promise<ActionResult<{ room: GameRoomPublic; votingSummary: VotingSummary }>> {
  if (!targetPlayerId) {
    return { ok: false, status: 400, code: 'INVALID_TARGET', error: 'Please select a player layout to vote for.' };
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const loaded = await dbLoadRoomAndPlayers(supabase, rawCode);
    if (!loaded.ok) return loaded;
    const { room, players } = loaded;
    const voter = dbAuthenticatePlayer(players, token);
    if (!voter) {
      return { ok: false, status: 401, code: 'ROOM_ACCESS_DENIED', error: 'Only players in this room can vote.' };
    }
    if (!room.voting_enabled) {
      return { ok: false, status: 400, code: 'VOTING_DISABLED', error: 'Voting is not enabled for this room.' };
    }
    if (room.status !== 'voting') {
      return { ok: false, status: 409, code: 'VOTING_NOT_ACTIVE', error: 'Voting is not currently open.' };
    }
    if (!voter.has_submitted) {
      return { ok: false, status: 403, code: 'SUBMISSION_REQUIRED', error: 'Only players who submitted a layout can vote.' };
    }
    if (voter.id === targetPlayerId) {
      return { ok: false, status: 400, code: 'SELF_VOTE_NOT_ALLOWED', error: 'You cannot vote for your own layout.' };
    }
    const target = players.find((p) => p.id === targetPlayerId && p.has_submitted);
    if (!target) {
      return { ok: false, status: 404, code: 'INVALID_TARGET', error: 'That player entry is not eligible for voting.' };
    }

    const { error: insertErr } = await supabase.from('color_hunt_votes').insert({
      room_id: room.id,
      voter_player_id: voter.id,
      target_player_id: targetPlayerId,
    });

    if (insertErr) {
      if (insertErr.code === '23505') {
        return { ok: false, status: 409, code: 'DUPLICATE_VOTE', error: 'You have already submitted your vote.' };
      }
      console.error('[ColorHunt] Vote insert error:', { dbCode: insertErr.code, message: insertErr.message });
      return { ok: false, status: 500, code: 'VOTE_FAILED', error: 'Unable to submit your vote. Please try again.' };
    }

    const { data: voteRows } = await supabase
      .from('color_hunt_votes')
      .select('*')
      .eq('room_id', room.id);

    const allVotes = ((voteRows ?? []) as DbVoteRow[]).map((v) => ({
      voterPlayerId: v.voter_player_id,
      targetPlayerId: v.target_player_id,
    }));
    const eligibleVoters = players.filter((p) => p.has_submitted);
    let nextStatus: GameRoomStatus = room.status;

    if (eligibleVoters.length > 0 && allVotes.length >= eligibleVoters.length) {
      const { error: resErr } = await supabase
        .from('color_hunt_rooms')
        .update({ status: 'results' })
        .eq('id', room.id)
        .eq('status', 'voting');
      if (!resErr) {
        nextStatus = 'results';
      } else {
        console.error('[ColorHunt] Results transition error:', { dbCode: resErr.code, message: resErr.message });
      }
    }

    const votingSummary = buildVotingSummary(
      nextStatus,
      eligibleVoters.length,
      allVotes,
      voter.id
    );

    return {
      ok: true,
      room: mapDbRoom({ ...room, status: nextStatus }, players),
      votingSummary,
    };
  }

  // Memory fallback
  const lookup = memGetMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;
  const voter = memAuthenticatePlayer(room, token);
  if (!voter) {
    return { ok: false, status: 401, code: 'ROOM_ACCESS_DENIED', error: 'Only players in this room can vote.' };
  }
  if (!room.votingEnabled) {
    return { ok: false, status: 400, code: 'VOTING_DISABLED', error: 'Voting is not enabled for this room.' };
  }
  if (room.status !== 'voting') {
    return { ok: false, status: 409, code: 'VOTING_NOT_ACTIVE', error: 'Voting is not currently open.' };
  }
  if (voter.id === targetPlayerId) {
    return { ok: false, status: 400, code: 'SELF_VOTE_NOT_ALLOWED', error: 'You cannot vote for your own layout.' };
  }
  if (room.votes.some((v) => v.voterPlayerId === voter.id)) {
    return { ok: false, status: 409, code: 'DUPLICATE_VOTE', error: 'You have already submitted your vote.' };
  }
  const target = room.players.find((p) => p.id === targetPlayerId && p.hasSubmitted);
  if (!target) {
    return { ok: false, status: 404, code: 'INVALID_TARGET', error: 'That player entry is not eligible for voting.' };
  }
  room.votes.push({
    id: crypto.randomUUID(),
    roomId: room.id,
    voterPlayerId: voter.id,
    targetPlayerId,
    createdAt: new Date().toISOString(),
  });
  const eligible = room.players.filter((p) => p.hasSubmitted);
  if (eligible.length > 0 && room.votes.length >= eligible.length) {
    room.status = 'results';
  }
  return {
    ok: true,
    room: memToPublicRoom(room),
    votingSummary: buildVotingSummary(room.status, eligible.length, room.votes, voter.id),
  };
}

export async function getRoomSubmissions(
  rawCode: string,
  token: string
): Promise<
  ActionResult<{
    room: GameRoomPublic;
    submissions: ComparisonSubmission[];
    votingSummary: VotingSummary;
  }>
> {
  const galleryStatuses = new Set<GameRoomStatus>(['comparison', 'voting', 'results']);
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const loaded = await dbLoadRoomAndPlayers(supabase, rawCode);
    if (!loaded.ok) return loaded;
    const { room, players } = loaded;
    const actor = dbAuthenticatePlayer(players, token);
    if (!actor) {
      return { ok: false, status: 401, code: 'ROOM_ACCESS_DENIED', error: 'Only players in this room can view the comparison gallery.' };
    }
    if (!galleryStatuses.has(room.status)) {
      return { ok: false, status: 409, code: 'NOT_READY_FOR_COMPARISON', error: 'Submissions remain private until all active players have finished.' };
    }

    const { data: rows, error } = await supabase
      .from('color_hunt_submissions')
      .select('*')
      .eq('room_id', room.id)
      .order('submitted_at', { ascending: true });

    if (error) {
      console.error('[ColorHunt] Submissions lookup error:', { dbCode: error.code, message: error.message });
      return { ok: false, status: 500, code: 'ROOM_LOOKUP_FAILED', error: 'Unable to load comparison gallery.' };
    }

    const { data: voteRows } = room.voting_enabled
      ? await supabase.from('color_hunt_votes').select('*').eq('room_id', room.id)
      : { data: [] };

    const allVotes = ((voteRows ?? []) as DbVoteRow[]).map((v) => ({
      voterPlayerId: v.voter_player_id,
      targetPlayerId: v.target_player_id,
    }));

    const eligibleCount = players.filter((p) => p.has_submitted).length;
    let effectiveStatus: GameRoomStatus = room.status;
    // Self-healing transition if all votes already landed
    if (
      room.voting_enabled &&
      room.status === 'voting' &&
      eligibleCount > 0 &&
      allVotes.length >= eligibleCount
    ) {
      const { error: resErr } = await supabase
        .from('color_hunt_rooms')
        .update({ status: 'results' })
        .eq('id', room.id)
        .eq('status', 'voting');
      if (!resErr) effectiveStatus = 'results';
    }

    const votingSummary = buildVotingSummary(
      effectiveStatus,
      eligibleCount,
      allVotes,
      actor.id
    );

    const voteCounts = new Map<string, number>();
    if (effectiveStatus === 'results') {
      for (const v of allVotes) {
        voteCounts.set(v.targetPlayerId, (voteCounts.get(v.targetPlayerId) ?? 0) + 1);
      }
    }

    const playersById = new Map(players.map((p) => [p.id, p]));
    const dbRows = (rows ?? []) as DbSubmissionRow[];

    const submissions: ComparisonSubmission[] = await Promise.all(
      dbRows.map(async (sub) => {
        const owner = playersById.get(sub.player_id);
        const { data: signed } = await supabase.storage
          .from(COLOR_HUNT_STORAGE_BUCKET)
          .createSignedUrl(sub.image_path, 3600);
        return {
          id: sub.id,
          playerId: sub.player_id,
          displayName: owner?.display_name ?? 'Player',
          assignedColor: owner?.assigned_color ?? null,
          imageDataUrl: signed?.signedUrl ?? '',
          submittedAt: sub.submitted_at,
          ...(effectiveStatus === 'results'
            ? {
                voteCount: voteCounts.get(sub.player_id) ?? 0,
                isWinner: votingSummary.winnerPlayerIds.includes(sub.player_id),
              }
            : {}),
        };
      })
    );

    const filtered = submissions.filter((s) => Boolean(s.imageDataUrl));
    if (effectiveStatus === 'results') {
      filtered.sort((a, b) => (b.voteCount ?? 0) - (a.voteCount ?? 0));
    }

    return {
      ok: true,
      room: mapDbRoom({ ...room, status: effectiveStatus }, players),
      submissions: filtered,
      votingSummary,
    };
  }

  const lookup = memGetMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;
  const actor = memAuthenticatePlayer(room, token);
  if (!actor) {
    return { ok: false, status: 401, code: 'ROOM_ACCESS_DENIED', error: 'Only players in this room can view the comparison gallery.' };
  }
  if (!galleryStatuses.has(room.status)) {
    return { ok: false, status: 409, code: 'NOT_READY_FOR_COMPARISON', error: 'Submissions remain private until all active players have finished.' };
  }
  const eligibleCount = room.players.filter((p) => p.hasSubmitted).length;
  const votingSummary = buildVotingSummary(room.status, eligibleCount, room.votes, actor.id);
  const voteCounts = new Map<string, number>();
  if (room.status === 'results') {
    for (const v of room.votes) {
      voteCounts.set(v.targetPlayerId, (voteCounts.get(v.targetPlayerId) ?? 0) + 1);
    }
  }
  const playersById = new Map(room.players.map((p) => [p.id, p]));
  const submissions: ComparisonSubmission[] = room.submissions.map((sub) => {
    const owner = playersById.get(sub.playerId);
    return {
      id: sub.id,
      playerId: sub.playerId,
      displayName: owner?.displayName ?? 'Player',
      assignedColor: owner?.assignedColor ?? null,
      imageDataUrl: sub.imageDataUrl,
      submittedAt: sub.submittedAt,
      ...(room.status === 'results'
        ? {
            voteCount: voteCounts.get(sub.playerId) ?? 0,
            isWinner: votingSummary.winnerPlayerIds.includes(sub.playerId),
          }
        : {}),
    };
  });
  if (room.status === 'results') {
    submissions.sort((a, b) => (b.voteCount ?? 0) - (a.voteCount ?? 0));
  }
  return { ok: true, room: memToPublicRoom(room), submissions, votingSummary };
}

/**
 * Returns raw image bytes for a single completed submission belonging to a room.
 * Used by the authenticated same-origin image proxy route so downloads and
 * client-side group collage Canvas rendering remain CORS-safe and private.
 */
export async function getSubmissionImageBytes(
  rawCode: string,
  token: string,
  submissionId: string
): Promise<
  ActionResult<{ buffer: Buffer; mimeType: string; filenameBase: string }>
> {
  const galleryStatuses = new Set<GameRoomStatus>([
    'comparison',
    'voting',
    'results',
  ]);
  const supabase = getSupabaseAdmin();

  if (supabase) {
    const loaded = await dbLoadRoomAndPlayers(supabase, rawCode);
    if (!loaded.ok) return loaded;
    const { room, players } = loaded;
    const actor = dbAuthenticatePlayer(players, token);
    if (!actor) {
      return {
        ok: false,
        status: 401,
        code: 'ROOM_ACCESS_DENIED',
        error: 'Only players in this room can download submissions.',
      };
    }
    if (!galleryStatuses.has(room.status)) {
      return {
        ok: false,
        status: 409,
        code: 'NOT_READY_FOR_COMPARISON',
        error: 'Submissions remain private until all active players have finished.',
      };
    }

    const { data: sub, error: subErr } = await supabase
      .from('color_hunt_submissions')
      .select('*')
      .eq('id', submissionId)
      .eq('room_id', room.id)
      .maybeSingle<DbSubmissionRow>();

    if (subErr || !sub) {
      return {
        ok: false,
        status: 404,
        code: 'SUBMISSION_NOT_FOUND',
        error: 'Submission image not found.',
      };
    }

    const { data: fileBlob, error: dlErr } = await supabase.storage
      .from(COLOR_HUNT_STORAGE_BUCKET)
      .download(sub.image_path);

    if (dlErr || !fileBlob) {
      console.error('[ColorHunt] Storage download error:', {
        message: dlErr?.message,
      });
      return {
        ok: false,
        status: 500,
        code: 'DOWNLOAD_FAILED',
        error: 'Unable to retrieve image from storage.',
      };
    }

    const owner = players.find((p) => p.id === sub.player_id);
    const safeName =
      (owner?.display_name ?? 'player')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'player';
    const ext =
      sub.mime_type === 'image/webp'
        ? 'webp'
        : sub.mime_type === 'image/jpeg'
        ? 'jpg'
        : 'png';

    return {
      ok: true,
      buffer: Buffer.from(await fileBlob.arrayBuffer()),
      mimeType: sub.mime_type || fileBlob.type || 'image/png',
      filenameBase: `kuwadro-color-hunt-${room.room_code.toLowerCase()}-${safeName}.${ext}`,
    };
  }

  // Memory fallback
  const lookup = memGetMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;
  const actor = memAuthenticatePlayer(room, token);
  if (!actor) {
    return {
      ok: false,
      status: 401,
      code: 'ROOM_ACCESS_DENIED',
      error: 'Only players in this room can download submissions.',
    };
  }
  if (!galleryStatuses.has(room.status)) {
    return {
      ok: false,
      status: 409,
      code: 'NOT_READY_FOR_COMPARISON',
      error: 'Submissions remain private until all active players have finished.',
    };
  }
  const sub = room.submissions.find((s) => s.id === submissionId);
  if (!sub) {
    return {
      ok: false,
      status: 404,
      code: 'SUBMISSION_NOT_FOUND',
      error: 'Submission image not found.',
    };
  }
  const parsed = parseDataUrl(sub.imageDataUrl);
  if (!parsed) {
    return {
      ok: false,
      status: 500,
      code: 'INVALID_IMAGE',
      error: 'Stored image could not be decoded.',
    };
  }
  const owner = room.players.find((p) => p.id === sub.playerId);
  const safeName =
    (owner?.displayName ?? 'player')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'player';
  return {
    ok: true,
    buffer: parsed.buffer,
    mimeType: parsed.mimeType,
    filenameBase: `kuwadro-color-hunt-${room.roomCode.toLowerCase()}-${safeName}.${parsed.ext}`,
  };
}
