/**
 * Color Hunt shared domain types, palette, and validation constants.
 * Pure TypeScript — safe for both server route handlers and client components.
 */

import type { LayoutId } from '@/lib/layouts';

export type ColorAssignmentMode = 'manual' | 'random';
export type GameRoomStatus =
  | 'lobby'
  | 'in_game'
  | 'comparison'
  | 'voting'
  | 'results'
  | 'closed';

export interface HuntColor {
  id: string;
  name: string;
  hex: string;
}

export const HUNT_COLORS: ReadonlyArray<HuntColor> = [
  { id: 'red', name: 'Red', hex: '#DC2626' },
  { id: 'orange', name: 'Orange', hex: '#D97732' },
  { id: 'yellow', name: 'Yellow', hex: '#EAB308' },
  { id: 'green', name: 'Green', hex: '#16A34A' },
  { id: 'teal', name: 'Teal', hex: '#0D9488' },
  { id: 'blue', name: 'Blue', hex: '#2563EB' },
  { id: 'purple', name: 'Purple', hex: '#9333EA' },
  { id: 'pink', name: 'Pink', hex: '#EC4899' },
  { id: 'brown', name: 'Brown', hex: '#8B4513' },
  { id: 'black', name: 'Black', hex: '#1F2937' },
];

export const MIN_MAX_PLAYERS = 2;
export const MAX_MAX_PLAYERS = 10;
export const DEFAULT_MAX_PLAYERS = 4;
/** Room lifetime in hours before expiring */
export const ROOM_EXPIRATION_HOURS = 6;

export interface CreateRoomInput {
  hostName: string;
  layoutId: LayoutId;
  maxPlayers: number;
  colorAssignmentMode: ColorAssignmentMode;
  allowDuplicateColors: boolean;
  votingEnabled: boolean;
}

export interface GamePlayerPublic {
  id: string;
  displayName: string;
  assignedColor: string | null;
  isHost: boolean;
  isReady: boolean;
  captureProgress: number;
  hasSubmitted: boolean;
  hasVoted?: boolean;
}

export interface ComparisonSubmission {
  id: string;
  playerId: string;
  displayName: string;
  assignedColor: string | null;
  imageDataUrl: string;
  submittedAt: string;
  voteCount?: number;
  isWinner?: boolean;
}

export interface VotingSummary {
  totalEligibleVoters: number;
  votesCast: number;
  viewerHasVoted: boolean;
  viewerTargetPlayerId: string | null;
  winnerPlayerIds: string[];
  isTie: boolean;
}

export interface GameRoomPublic {
  id: string;
  roomCode: string;
  layoutId: LayoutId;
  maxPlayers: number;
  colorAssignmentMode: ColorAssignmentMode;
  allowDuplicateColors: boolean;
  votingEnabled: boolean;
  status: GameRoomStatus;
  createdAt: string;
  expiresAt: string;
  playerCount: number;
  hostName: string;
  players: GamePlayerPublic[];
}

export interface CreateRoomResponse {
  room: GameRoomPublic;
  invitePath: string;
  /** Opaque guest session token returned only to the room creator */
  hostPlayerId: string;
  hostToken: string;
}

export interface JoinValidationResponse {
  valid: boolean;
  room?: GameRoomPublic;
  error?: string;
  code?:
    | 'ROOM_NOT_FOUND'
    | 'ROOM_ALREADY_STARTED'
    | 'ROOM_FULL'
    | 'ROOM_EXPIRED'
    | 'INVALID_CODE';
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidRoomCodeFormat(code: string): boolean {
  return /^KWD-[A-HJ-NP-Z2-9]{4}$/.test(code);
}

export function sanitizeDisplayName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 24);
}

/**
 * Resolves an assigned color ID strictly from HUNT_COLORS.
 * Never trusts arbitrary CSS color values from client input.
 */
export function getHuntColorById(
  colorId: string | null | undefined
): HuntColor | null {
  if (!colorId) return null;
  return HUNT_COLORS.find((c) => c.id === colorId) ?? null;
}
