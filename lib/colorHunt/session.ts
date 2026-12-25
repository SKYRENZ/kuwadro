/**
 * Browser-side guest session storage for Color Hunt rooms.
 * Keeps opaque host/player tokens strictly in sessionStorage (never in URLs).
 */

export interface RoomSession {
  roomCode: string;
  playerId: string;
  token: string;
  isHost: boolean;
}

const SESSION_PREFIX = 'kuwadro.colorHunt.session.';

export function saveRoomSession(session: RoomSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      `${SESSION_PREFIX}${session.roomCode.toUpperCase()}`,
      JSON.stringify(session)
    );
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function readRoomSession(roomCode: string): RoomSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(
      `${SESSION_PREFIX}${roomCode.toUpperCase()}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RoomSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.token === 'string'
    ) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        token: parsed.token,
        isHost: Boolean(parsed.isHost),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearRoomSession(roomCode: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(
      `${SESSION_PREFIX}${roomCode.toUpperCase()}`
    );
  } catch {
    // Ignore storage errors in restricted contexts
  }
}
