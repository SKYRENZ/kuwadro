/**
 * Server-side Color Hunt room store (CH.2 + CH.3).
 *
 * Uses a process-local globalThis Map so CH.2/CH.3 work out of the box without
 * external database credentials. All privileged actions verify SHA-256 hashed
 * opaque session tokens on the server. Replace this adapter with Supabase
 * PostgreSQL + Realtime in CH.7 when credentials are configured.
 */

import crypto from 'crypto';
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
} from '@/lib/colorHunt/types';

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

interface StoredRoom {
  id: string;
  roomCode: string;
  hostId: string;
  layoutId: GameRoomPublic['layoutId'];
  maxPlayers: number;
  colorAssignmentMode: GameRoomPublic['colorAssignmentMode'];
  allowDuplicateColors: boolean;
  status: GameRoomStatus;
  createdAt: string;
  expiresAt: string;
  players: StoredPlayer[];
  submissions: StoredSubmission[];
}

type ActionResult<T> =
  | ({ ok: true } & T)
  | { ok: false; status: number; code: string; error: string };

const globalForRooms = globalThis as unknown as {
  __kuwadroColorHuntRooms?: Map<string, StoredRoom>;
};

function getRoomMap(): Map<string, StoredRoom> {
  if (!globalForRooms.__kuwadroColorHuntRooms) {
    globalForRooms.__kuwadroColorHuntRooms = new Map<string, StoredRoom>();
  }
  return globalForRooms.__kuwadroColorHuntRooms;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateUniqueRoomCode(rooms: Map<string, StoredRoom>): string {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const bytes = crypto.randomBytes(4);
    let suffix = '';
    for (let i = 0; i < 4; i += 1) {
      suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    const candidate = `KWD-${suffix}`;
    if (!rooms.has(candidate)) {
      return candidate;
    }
  }
  throw new Error('Unable to generate a unique room code. Please try again.');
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
  room: Pick<StoredRoom, 'players' | 'allowDuplicateColors'>,
  excludePlayerId?: string
): string | null {
  const taken = new Set(
    room.players
      .filter((p) => p.id !== excludePlayerId && p.assignedColor !== null)
      .map((p) => p.assignedColor as string)
  );

  const pool = room.allowDuplicateColors
    ? HUNT_COLORS
    : HUNT_COLORS.filter((c) => !taken.has(c.id));

  if (pool.length === 0) return null;
  const idx = crypto.randomInt(0, pool.length);
  return pool[idx].id;
}

function purgeExpiredRooms(rooms: Map<string, StoredRoom>): void {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (Date.parse(room.expiresAt) <= now) {
      rooms.delete(code);
    }
  }
}

function getMutableRoom(rawCode: string): ActionResult<{ room: StoredRoom }> {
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

function authenticatePlayer(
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

function toPublicPlayer(player: StoredPlayer): GamePlayerPublic {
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

function toPublicRoom(room: StoredRoom): GameRoomPublic {
  const host = room.players.find((p) => p.isHost);
  return {
    id: room.id,
    roomCode: room.roomCode,
    layoutId: room.layoutId,
    maxPlayers: room.maxPlayers,
    colorAssignmentMode: room.colorAssignmentMode,
    allowDuplicateColors: room.allowDuplicateColors,
    status: room.status,
    createdAt: room.createdAt,
    expiresAt: room.expiresAt,
    playerCount: room.players.length,
    hostName: host?.displayName ?? 'Host',
    players: room.players.map(toPublicPlayer),
  };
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
    },
  };
}

export function createColorHuntRoom(input: CreateRoomInput): {
  room: GameRoomPublic;
  invitePath: string;
  hostPlayerId: string;
  hostToken: string;
} {
  const rooms = getRoomMap();
  purgeExpiredRooms(rooms);

  const roomCode = generateUniqueRoomCode(rooms);
  const roomId = crypto.randomUUID();
  const hostPlayerId = crypto.randomUUID();
  const hostToken = crypto.randomBytes(24).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + ROOM_EXPIRATION_HOURS * 60 * 60 * 1000
  );

  const initialColor =
    input.colorAssignmentMode === 'random'
      ? pickRandomColor({
          players: [],
          allowDuplicateColors: input.allowDuplicateColors,
        })
      : null;

  const hostPlayer: StoredPlayer = {
    id: hostPlayerId,
    displayName: input.hostName,
    assignedColor: initialColor,
    isHost: true,
    isReady: false,
    captureProgress: 0,
    hasSubmitted: false,
    sessionTokenHash: hashToken(hostToken),
  };

  const room: StoredRoom = {
    id: roomId,
    roomCode,
    hostId: hostPlayerId,
    layoutId: input.layoutId,
    maxPlayers: input.maxPlayers,
    colorAssignmentMode: input.colorAssignmentMode,
    allowDuplicateColors: input.allowDuplicateColors,
    status: 'lobby',
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    players: [hostPlayer],
    submissions: [],
  };

  rooms.set(roomCode, room);

  return {
    room: toPublicRoom(room),
    invitePath: `/color-hunt/room/${roomCode}`,
    hostPlayerId,
    hostToken,
  };
}

export function getRoomByCode(
  rawCode: string
): ActionResult<{ room: GameRoomPublic }> {
  const lookup = getMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  return { ok: true, room: toPublicRoom(lookup.room) };
}

export function validateJoinableRoom(
  rawCode: string
): ActionResult<{ room: GameRoomPublic }> {
  const lookup = getMutableRoom(rawCode);
  if (!lookup.ok) return lookup;

  if (lookup.room.status !== 'lobby') {
    return {
      ok: false,
      status: 409,
      code: 'ROOM_ALREADY_STARTED',
      error:
        lookup.room.status === 'closed'
          ? 'This room has been closed by the host.'
          : 'This game has already started and is no longer accepting players.',
    };
  }

  if (lookup.room.players.length >= lookup.room.maxPlayers) {
    return {
      ok: false,
      status: 409,
      code: 'ROOM_FULL',
      error: 'This room is already full.',
    };
  }

  return { ok: true, room: toPublicRoom(lookup.room) };
}

export function joinRoomAsPlayer(
  rawCode: string,
  payload: { displayName?: unknown; colorId?: unknown }
): ActionResult<{
  room: GameRoomPublic;
  playerId: string;
  playerToken: string;
}> {
  const lookup = getMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;

  if (room.status !== 'lobby') {
    return {
      ok: false,
      status: 409,
      code: 'ROOM_ALREADY_STARTED',
      error: 'This game is no longer accepting new players.',
    };
  }

  if (room.players.length >= room.maxPlayers) {
    return {
      ok: false,
      status: 409,
      code: 'ROOM_FULL',
      error: 'This room is already full.',
    };
  }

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

  const nameTaken = room.players.some(
    (p) => p.displayName.toLowerCase() === displayName.toLowerCase()
  );
  if (nameTaken) {
    return {
      ok: false,
      status: 409,
      code: 'DUPLICATE_NAME',
      error: 'That display name is already taken in this room.',
    };
  }

  let assignedColor: string | null = null;
  if (room.colorAssignmentMode === 'random') {
    assignedColor = pickRandomColor(room);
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
      !room.allowDuplicateColors &&
      room.players.some((p) => p.assignedColor === payload.colorId)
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

  return {
    ok: true,
    room: toPublicRoom(room),
    playerId,
    playerToken,
  };
}

export function updatePlayerInRoom(
  rawCode: string,
  token: string,
  updates: {
    displayName?: unknown;
    colorId?: unknown;
    isReady?: unknown;
    captureProgress?: unknown;
  }
): ActionResult<{ room: GameRoomPublic }> {
  const lookup = getMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;

  const player = authenticatePlayer(room, token);
  if (!player) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      error: 'Your player session is invalid. Please rejoin the room.',
    };
  }

  // Allow authenticated progress-only updates while in_game (CH.4)
  if (updates.captureProgress !== undefined) {
    if (room.status !== 'in_game') {
      return {
        ok: false,
        status: 409,
        code: 'GAME_NOT_ACTIVE',
        error: 'Capture progress can only be updated during an active game.',
      };
    }
    if (player.hasSubmitted) {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_SUBMITTED',
        error: 'Your entry is already submitted and locked.',
      };
    }
    const layout = getLayoutById(room.layoutId);
    const nextProgress = Number(updates.captureProgress);
    if (
      !Number.isInteger(nextProgress) ||
      nextProgress < 0 ||
      nextProgress > layout.count
    ) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PROGRESS',
        error: 'Invalid capture progress value.',
      };
    }
    player.captureProgress = nextProgress;
    if (
      updates.displayName === undefined &&
      updates.colorId === undefined &&
      updates.isReady === undefined
    ) {
      return { ok: true, room: toPublicRoom(room) };
    }
  }

  if (room.status !== 'lobby') {
    return {
      ok: false,
      status: 409,
      code: 'LOBBY_LOCKED',
      error: 'Player settings are locked once the game has started.',
    };
  }

  if (updates.displayName !== undefined) {
    const nextName = sanitizeDisplayName(
      typeof updates.displayName === 'string' ? updates.displayName : ''
    );
    if (nextName.length < 2) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_NAME',
        error: 'Display name must be at least 2 characters.',
      };
    }
    const nameTaken = room.players.some(
      (p) =>
        p.id !== player.id &&
        p.displayName.toLowerCase() === nextName.toLowerCase()
    );
    if (nameTaken) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_NAME',
        error: 'That display name is already taken in this room.',
      };
    }
    player.displayName = nextName;
  }

  if (updates.colorId !== undefined) {
    if (room.colorAssignmentMode !== 'manual') {
      return {
        ok: false,
        status: 403,
        code: 'RANDOM_MODE_LOCKED',
        error: 'Colors are assigned randomly in this room.',
      };
    }
    if (!isValidColorId(updates.colorId)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_COLOR',
        error: 'Please select a valid color from the palette.',
      };
    }
    if (
      !room.allowDuplicateColors &&
      room.players.some(
        (p) => p.id !== player.id && p.assignedColor === updates.colorId
      )
    ) {
      return {
        ok: false,
        status: 409,
        code: 'COLOR_TAKEN',
        error: 'That color is already taken by another player.',
      };
    }
    player.assignedColor = updates.colorId;
  }

  if (typeof updates.isReady === 'boolean') {
    if (updates.isReady && !player.assignedColor) {
      return {
        ok: false,
        status: 400,
        code: 'COLOR_REQUIRED',
        error: 'Pick a color before marking yourself ready.',
      };
    }
    player.isReady = updates.isReady;
  }

  return { ok: true, room: toPublicRoom(room) };
}

export function leaveRoom(
  rawCode: string,
  token: string
): ActionResult<{ room: GameRoomPublic }> {
  const lookup = getMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;

  const player = authenticatePlayer(room, token);
  if (!player) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      error: 'Invalid player session.',
    };
  }

  if (player.isHost) {
    room.status = 'closed';
    // Immediately clear stored submission payloads when room closes
    room.submissions = [];
  } else {
    room.players = room.players.filter((p) => p.id !== player.id);
    room.submissions = room.submissions.filter((s) => s.playerId !== player.id);
  }

  return { ok: true, room: toPublicRoom(room) };
}

export function runHostAction(
  rawCode: string,
  hostToken: string,
  action: 'start' | 'remove' | 'close',
  targetPlayerId?: string
): ActionResult<{ room: GameRoomPublic }> {
  const lookup = getMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;

  const actor = authenticatePlayer(room, hostToken);
  if (!actor || !actor.isHost) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Only the room host can perform this action.',
    };
  }

  if (action === 'close') {
    room.status = 'closed';
    // Immediately release stored submission payloads on close
    room.submissions = [];
    return { ok: true, room: toPublicRoom(room) };
  }

  if (room.status !== 'lobby') {
    return {
      ok: false,
      status: 409,
      code: 'LOBBY_LOCKED',
      error: 'This action is only available while in the lobby.',
    };
  }

  if (action === 'remove') {
    if (!targetPlayerId || targetPlayerId === actor.id) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_TARGET',
        error: 'Cannot remove that player.',
      };
    }
    room.players = room.players.filter((p) => p.id !== targetPlayerId);
    return { ok: true, room: toPublicRoom(room) };
  }

  if (action === 'start') {
    if (room.players.length < 2) {
      return {
        ok: false,
        status: 400,
        code: 'NOT_ENOUGH_PLAYERS',
        error: 'At least 2 players are required to start Color Hunt.',
      };
    }
    const missingColor = room.players.some((p) => !p.assignedColor);
    if (missingColor) {
      return {
        ok: false,
        status: 400,
        code: 'COLOR_REQUIRED',
        error: 'Every player must have an assigned color before starting.',
      };
    }
    const notReady = room.players.some((p) => !p.isReady);
    if (notReady) {
      return {
        ok: false,
        status: 400,
        code: 'PLAYERS_NOT_READY',
        error: 'Wait until every player is marked ready.',
      };
    }

    room.status = 'in_game';
    return { ok: true, room: toPublicRoom(room) };
  }

  return {
    ok: false,
    status: 400,
    code: 'INVALID_ACTION',
    error: 'Unsupported host action.',
  };
}

const ALLOWED_IMAGE_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_SUBMISSION_BYTES = 6 * 1024 * 1024; // 6 MB decoded limit

export function submitPlayerEntry(
  rawCode: string,
  token: string,
  imageDataUrl: unknown
): ActionResult<{ room: GameRoomPublic; submittedAt: string }> {
  const lookup = getMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;

  const player = authenticatePlayer(room, token);
  if (!player) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      error: 'Your player session is invalid. Please rejoin the room.',
    };
  }

  if (room.status !== 'in_game') {
    return {
      ok: false,
      status: 409,
      code: 'GAME_NOT_ACTIVE',
      error: 'Submissions are only accepted while the game is in progress.',
    };
  }

  if (player.hasSubmitted) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_SUBMITTED',
      error: 'Your Color Hunt entry has already been submitted and locked.',
    };
  }

  if (
    typeof imageDataUrl !== 'string' ||
    !ALLOWED_IMAGE_DATA_URL.test(imageDataUrl)
  ) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_IMAGE',
      error: 'Invalid image format. Only PNG, JPEG, or WebP compositions are allowed.',
    };
  }

  // Approximate decoded byte length from base64 payload
  const base64Part = imageDataUrl.slice(imageDataUrl.indexOf(',') + 1);
  const estimatedBytes = Math.floor((base64Part.length * 3) / 4);
  if (estimatedBytes > MAX_SUBMISSION_BYTES) {
    return {
      ok: false,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      error: 'Composed image exceeds the 6 MB upload limit.',
    };
  }

  const layout = getLayoutById(room.layoutId);
  const submittedAt = new Date().toISOString();

  room.submissions.push({
    id: crypto.randomUUID(),
    roomId: room.id,
    playerId: player.id,
    imageDataUrl,
    submittedAt,
  });

  player.hasSubmitted = true;
  player.captureProgress = layout.count;

  // Transition to comparison stage once every active player has submitted
  if (room.players.length > 0 && room.players.every((p) => p.hasSubmitted)) {
    room.status = 'comparison';
  }

  return { ok: true, room: toPublicRoom(room), submittedAt };
}

export function getRoomSubmissions(
  rawCode: string,
  token: string
): ActionResult<{ room: GameRoomPublic; submissions: ComparisonSubmission[] }> {
  const lookup = getMutableRoom(rawCode);
  if (!lookup.ok) return lookup;
  const { room } = lookup;

  const actor = authenticatePlayer(room, token);
  if (!actor) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      error: 'Only players in this room can view the comparison gallery.',
    };
  }

  if (room.status !== 'comparison') {
    return {
      ok: false,
      status: 409,
      code: 'NOT_READY_FOR_COMPARISON',
      error:
        'Submissions remain private until all active players have finished.',
    };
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
    };
  });

  return {
    ok: true,
    room: toPublicRoom(room),
    submissions,
  };
}
