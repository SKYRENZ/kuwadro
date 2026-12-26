"use client";

import React, { useState } from 'react';
import RoomQrCard from '@/components/RoomQrCard';
import {
  type GamePlayerPublic,
  type GameRoomPublic,
  getHuntColorById,
  HUNT_COLORS,
} from '@/lib/colorHunt/types';
import type { LayoutConfig } from '@/lib/layouts';
import type { RoomSession } from '@/lib/colorHunt/session';

interface ColorHuntLobbyProps {
  room: GameRoomPublic;
  session: RoomSession | null;
  currentPlayer: GamePlayerPublic | null;
  layout: LayoutConfig | null;
  inviteUrl: string;
  isMobileMode: boolean;
  isBusy: boolean;
  connectionWarning: string | null;
  takenColors: Set<string>;
  joinName: string;
  joinColorId: string;
  onJoinNameChange: (value: string) => void;
  onJoinColorChange: (value: string) => void;
  onJoinSubmit: (e: React.FormEvent) => void;
  onUpdatePlayer: (payload: {
    displayName?: string;
    colorId?: string;
    isReady?: boolean;
  }) => Promise<void>;
  onLeave: () => Promise<void>;
  onHostAction: (
    action: 'start' | 'remove' | 'close',
    targetPlayerId?: string
  ) => Promise<void>;
}

function getStartBlockedReason(room: GameRoomPublic, currentPlayer: GamePlayerPublic | null): string | null {
  if (room.players.length < 2) {
    const needed = 2 - room.players.length;
    return needed === 1
      ? 'Waiting for 1 more player.'
      : `Waiting for ${needed} more players.`;
  }

  const missingColor = room.players.filter((p) => !p.assignedColor);
  if (missingColor.length > 0) {
    if (currentPlayer && !currentPlayer.assignedColor && missingColor.length === 1) {
      return 'Pick a color to get ready.';
    }
    return missingColor.length === 1
      ? 'Waiting for 1 player to pick a color.'
      : `Waiting for ${missingColor.length} players to pick a color.`;
  }

  const notReady = room.players.filter((p) => !p.isReady);
  if (notReady.length > 0) {
    if (currentPlayer && !currentPlayer.isReady && notReady.length === 1) {
      return 'Mark yourself ready to start the game.';
    }
    return notReady.length === 1
      ? 'Waiting for 1 player to mark ready.'
      : `Waiting for ${notReady.length} players to mark ready.`;
  }

  return null;
}

export default function ColorHuntLobby({
  room,
  session,
  currentPlayer,
  layout,
  inviteUrl,
  isMobileMode,
  isBusy,
  connectionWarning,
  takenColors,
  joinName,
  joinColorId,
  onJoinNameChange,
  onJoinColorChange,
  onJoinSubmit,
  onUpdatePlayer,
  onLeave,
  onHostAction,
}: ColorHuntLobbyProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [confirmAction, setConfirmAction] = useState<'leave' | 'close' | null>(null);

  const isHost = Boolean(session?.isHost);
  const readyCount = room.players.filter((p) => p.isReady).length;
  const totalPlayers = room.players.length;
  const readyPercent = totalPlayers > 0 ? Math.round((readyCount / totalPlayers) * 100) : 0;
  const startBlockedReason = getStartBlockedReason(room, currentPlayer);
  const canHostStart = isHost && startBlockedReason === null;

  const lobbyStatusLabel = canHostStart
    ? 'Ready to Start'
    : totalPlayers < 2
    ? 'Waiting for Players'
    : 'Getting Ready';

  const handleSaveName = async () => {
    const trimmed = draftName.trim();
    if (!trimmed) return;
    await onUpdatePlayer({ displayName: trimmed });
    setEditingName(false);
  };

  /* ── 1. ROOM HEADER ── */
  const roomHeaderCard = (
    <section
      aria-label="Room status"
      className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#D97732] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#D97732]">
            Color Hunt Lobby
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-black tracking-[0.18em] text-[#FFE8D1] leading-tight mt-0.5 break-all">
            {room.roomCode}
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-sm border shrink-0 ${
            canHostStart
              ? 'bg-[#16A34A] text-white border-[#FFE8D1]'
              : 'bg-[#2D1B11] text-[#FFE8D1] border-[#FFE8D1]/35'
          }`}
        >
          <span aria-hidden="true">{canHostStart ? '✓' : '●'}</span>
          {lobbyStatusLabel}
        </span>
      </div>

      <div className="mt-3 pt-3 border-t border-[#FFE8D1]/20 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
        <span className="font-bold text-[#FFE8D1]">
          {room.playerCount} of {room.maxPlayers} players joined
        </span>
        <span className="text-[#FFE8D1]/75 font-mono text-xs">
          Layout: {layout?.name ?? room.layoutId} ({layout?.count ?? '?'})
        </span>
        {currentPlayer && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#86EFAC]">
            <span aria-hidden="true">✓</span>
            You&apos;re in{isHost ? ' as Host' : ''}
          </span>
        )}
      </div>

      {connectionWarning && (
        <p
          role="status"
          aria-live="polite"
          className="mt-3 text-[11px] font-bold bg-[#D97732]/25 border border-[#D97732] text-[#FFE8D1] rounded-sm px-3 py-1.5"
        >
          {connectionWarning}
        </p>
      )}
    </section>
  );

  /* ── 2. PRIMARY ACTION / NEXT STEP ── */
  const renderColorPicker = (
    selectedId: string | null,
    onSelect: (colorId: string) => void,
    label: string
  ) => (
    <div>
      <p className="text-[11px] font-black uppercase tracking-wider text-[#6B4E31] mb-2">
        {label}
      </p>
      <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
        {HUNT_COLORS.map((color) => {
          const disabled =
            !room.allowDuplicateColors && takenColors.has(color.id);
          const selected = selectedId === color.id;
          return (
            <button
              key={color.id}
              type="button"
              disabled={disabled || isBusy}
              aria-label={`Select ${color.name}${disabled ? ' (taken)' : ''}`}
              aria-pressed={selected}
              onClick={() => onSelect(color.id)}
              className={`h-9 min-w-[36px] rounded-sm border-2 transition-transform cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed ${
                selected
                  ? 'border-[#3D2314] scale-110 ring-2 ring-[#D97732]'
                  : 'border-[#3D2314]/50 hover:scale-105'
              }`}
              style={{ backgroundColor: color.hex }}
              title={`${color.name}${disabled ? ' (taken)' : ''}`}
            />
          );
        })}
      </div>
    </div>
  );

  const primaryActionCard = !currentPlayer ? (
    /* Guest Join Form */
    <form
      onSubmit={onJoinSubmit}
      className="bg-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] p-4 sm:p-5 flex flex-col gap-3.5"
    >
      <div>
        <h2 className="text-base sm:text-lg font-black text-[#3D2314] uppercase tracking-tight">
          Join This Room
        </h2>
        <p className="text-xs text-[#6B4E31] font-serif italic mt-0.5">
          Enter your name{room.colorAssignmentMode === 'manual' ? ' and choose a color' : ''} to hop into the lobby.
        </p>
      </div>

      <input
        type="text"
        value={joinName}
        onChange={(e) => onJoinNameChange(e.target.value)}
        maxLength={24}
        placeholder="Enter your display name"
        aria-label="Your display name"
        required
        className="w-full min-h-[46px] px-3 py-2 bg-white text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-sm font-bold"
      />

      {room.colorAssignmentMode === 'manual' &&
        renderColorPicker(joinColorId, onJoinColorChange, 'Pick Your Color')}

      <button
        type="submit"
        disabled={isBusy}
        className="w-full min-h-[48px] bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm font-black text-sm uppercase tracking-widest shadow-[3px_3px_0_0_#3D2314] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-50"
      >
        {isBusy ? 'Joining...' : 'Join Lobby'}
      </button>
    </form>
  ) : isHost ? (
    /* Host Primary Action Area */
    <section
      aria-label="Next step"
      className="bg-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] p-4 sm:p-5 flex flex-col gap-3.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-black text-[#3D2314] leading-snug">
            Get everyone ready to start.
          </h2>
          <p
            aria-live="polite"
            className="text-xs sm:text-sm text-[#6B4E31] font-serif italic mt-0.5"
          >
            {startBlockedReason ?? 'Everyone is ready — you can start the game!'}
          </p>
        </div>

        <span className="font-mono text-xs font-black px-2.5 py-1 bg-[#E2D2B8] border border-[#3D2314]/40 rounded-sm text-[#3D2314] shrink-0">
          {readyCount} / {totalPlayers} Ready
        </span>
      </div>

      {/* Readiness Progress Bar */}
      <div
        className="w-full h-2.5 bg-[#E2D2B8] border-2 border-[#3D2314] rounded-sm overflow-hidden"
        role="progressbar"
        aria-valuenow={readyCount}
        aria-valuemin={0}
        aria-valuemax={Math.max(totalPlayers, 1)}
        aria-label="Players ready progress"
      >
        <div
          className={`h-full transition-all duration-300 ${
            canHostStart ? 'bg-[#16A34A]' : 'bg-[#D97732]'
          }`}
          style={{ width: `${readyPercent}%` }}
        />
      </div>

      {room.colorAssignmentMode === 'manual' &&
        renderColorPicker(
          currentPlayer.assignedColor,
          (colorId) => void onUpdatePlayer({ colorId }),
          'Your Color'
        )}

      <div className="flex flex-col sm:flex-row gap-2.5">
        <button
          type="button"
          disabled={isBusy || !canHostStart}
          onClick={() => void onHostAction('start')}
          className={`flex-1 min-h-[48px] px-4 py-2.5 border-2 border-[#3D2314] rounded-sm font-black text-xs sm:text-sm uppercase tracking-widest transition-all ${
            canHostStart
              ? 'bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] shadow-[3px_3px_0_0_#3D2314] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none cursor-pointer'
              : 'bg-[#3D2314]/20 text-[#3D2314]/60 border-[#3D2314]/35 cursor-not-allowed'
          }`}
        >
          {isBusy ? 'Starting...' : 'Start Game'}
        </button>

        <button
          type="button"
          disabled={isBusy || (!currentPlayer.isReady && !currentPlayer.assignedColor)}
          onClick={() => void onUpdatePlayer({ isReady: !currentPlayer.isReady })}
          className={`min-h-[48px] px-4 py-2.5 border-2 border-[#3D2314] rounded-sm font-black text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50 whitespace-nowrap transition-all ${
            currentPlayer.isReady
              ? 'bg-[#16A34A] text-white shadow-[3px_3px_0_0_#3D2314]'
              : 'bg-[#3D2314] text-[#FFE8D1] shadow-[3px_3px_0_0_#D97732]'
          }`}
        >
          {currentPlayer.isReady ? 'Ready ✓' : 'Mark Ready'}
        </button>
      </div>
    </section>
  ) : (
    /* Player Primary Action Area */
    <section
      aria-label="Next step"
      className="bg-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] p-4 sm:p-5 flex flex-col gap-3.5"
    >
      <div>
        <h2 className="text-base sm:text-lg font-black text-[#3D2314] leading-snug">
          {currentPlayer.isReady ? "You're ready!" : 'Ready to play?'}
        </h2>
        <p
          aria-live="polite"
          className="text-xs sm:text-sm text-[#6B4E31] font-serif italic mt-0.5"
        >
          {currentPlayer.isReady
            ? "You're ready! Waiting for the host to start."
            : !currentPlayer.assignedColor
            ? 'Pick your color below, then mark yourself ready.'
            : 'Let the host know you are set to begin.'}
        </p>
      </div>

      {room.colorAssignmentMode === 'manual' &&
        renderColorPicker(
          currentPlayer.assignedColor,
          (colorId) => void onUpdatePlayer({ colorId }),
          'Your Color'
        )}

      <button
        type="button"
        disabled={isBusy || (!currentPlayer.isReady && !currentPlayer.assignedColor)}
        onClick={() => void onUpdatePlayer({ isReady: !currentPlayer.isReady })}
        className={`w-full min-h-[48px] px-4 py-2.5 border-2 border-[#3D2314] rounded-sm font-black text-xs sm:text-sm uppercase tracking-widest shadow-[3px_3px_0_0_#3D2314] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 ${
          currentPlayer.isReady
            ? 'bg-[#16A34A] text-white'
            : 'bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1]'
        }`}
      >
        {isBusy
          ? 'Updating...'
          : currentPlayer.isReady
          ? 'Ready ✓ · Set to Waiting'
          : 'Mark Ready'}
      </button>
    </section>
  );

  /* ── 3. PLAYER LIST ── */
  const playerListCard = (
    <section
      aria-labelledby="players-list-heading"
      className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] p-4 sm:p-5 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="players-list-heading"
          className="text-xs font-black uppercase tracking-[0.18em] text-[#8B4513]"
        >
          Players Ready: {readyCount} / {totalPlayers}
        </h2>
        <span className="text-[10px] font-mono uppercase text-[#6B4E31]">
          {room.colorAssignmentMode} colors · {room.allowDuplicateColors ? 'dupes OK' : 'unique'}
        </span>
      </div>

      <ul className="flex flex-col gap-2">
        {room.players.map((player) => {
          const color = getHuntColorById(player.assignedColor);
          const isMe = player.id === currentPlayer?.id;
          return (
            <li
              key={player.id}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-sm border-2 ${
                isMe
                  ? 'bg-[#FFE8D1] border-[#D97732]'
                  : 'bg-[#FFE8D1]/80 border-[#3D2314]/30'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-[#3D2314] shrink-0"
                  style={{ backgroundColor: color?.hex ?? '#E2D2B8' }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-black text-sm text-[#3D2314] truncate">
                      {player.displayName}
                      {isMe ? ' (You)' : ''}
                    </span>
                    {player.isHost && (
                      <span className="text-[9px] font-black uppercase px-1.5 py-0.5 bg-[#3D2314] text-[#FFE8D1] rounded-sm leading-none">
                        Host
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-[#6B4E31] uppercase block leading-tight">
                    Color: {color?.name ?? 'Not picked'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-1 rounded-sm border leading-none ${
                    player.isReady
                      ? 'bg-[#16A34A] text-white border-[#3D2314]'
                      : 'bg-[#E2D2B8] text-[#6B4E31] border-[#3D2314]/35'
                  }`}
                >
                  <span aria-hidden="true">{player.isReady ? '✓' : '○'}</span>
                  {player.isReady ? 'Ready' : 'Waiting'}
                </span>

                {isHost && !player.isHost && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onHostAction('remove', player.id)}
                    aria-label={`Remove ${player.displayName}`}
                    className="min-h-[32px] px-2 text-[10px] font-black uppercase bg-[#3D2314] text-[#FFE8D1] rounded-sm cursor-pointer hover:bg-[#DC2626] disabled:opacity-50"
                  >
                    Remove
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );

  /* ── 4. INVITE PLAYERS ── */
  const inviteCard = (
    <RoomQrCard roomCode={room.roomCode} inviteUrl={inviteUrl} />
  );

  /* ── 5. SECONDARY SETTINGS ── */
  const secondarySettingsCard = currentPlayer ? (
    <section
      aria-labelledby="lobby-settings-heading"
      className="bg-[#E2D2B8]/70 border-2 border-dashed border-[#3D2314]/45 rounded-sm p-4 flex flex-col gap-3"
    >
      <h2
        id="lobby-settings-heading"
        className="text-[11px] font-black uppercase tracking-[0.18em] text-[#6B4E31]"
      >
        Settings
      </h2>

      {/* Change Name */}
      {editingName ? (
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            maxLength={24}
            aria-label="New display name"
            className="flex-1 min-h-[40px] px-2.5 bg-white text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-xs font-bold"
          />
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={isBusy || !draftName.trim()}
              onClick={() => void handleSaveName()}
              className="flex-1 sm:flex-none min-h-[40px] px-3 bg-[#3D2314] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm text-[11px] font-black uppercase cursor-pointer disabled:opacity-45"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditingName(false)}
              className="flex-1 sm:flex-none min-h-[40px] px-3 bg-[#FFE8D1] text-[#3D2314] border-2 border-[#3D2314]/40 rounded-sm text-[11px] font-bold uppercase cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setDraftName(currentPlayer.displayName);
              setEditingName(true);
              setConfirmAction(null);
            }}
            className="min-h-[40px] px-3 bg-[#FFE8D1] hover:bg-white text-[#3D2314] border border-[#3D2314]/45 rounded-sm text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-45"
          >
            Change Name
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => setConfirmAction('leave')}
            className="min-h-[40px] px-3 bg-transparent hover:bg-[#3D2314]/10 text-[#3D2314] border border-[#3D2314]/40 rounded-sm text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-45"
          >
            Leave Room
          </button>

          {isHost && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setConfirmAction('close')}
              className="min-h-[40px] px-3 bg-transparent hover:bg-[#DC2626]/10 text-[#991B1B] border border-[#991B1B]/45 rounded-sm text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-45"
            >
              Close Room
            </button>
          )}
        </div>
      )}

      {/* Inline Confirmation Dialog */}
      {confirmAction && (
        <div
          role="alertdialog"
          aria-labelledby="confirm-action-title"
          className="bg-[#FFE8D1] border-2 border-[#991B1B] rounded-sm p-3 flex flex-col gap-2.5"
        >
          <p id="confirm-action-title" className="text-xs font-bold text-[#3D2314]">
            {confirmAction === 'close'
              ? 'Close this room for all players? Everyone will be returned to the menu.'
              : 'Leave this room? You will need the code or invite link to rejoin.'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                const action = confirmAction;
                setConfirmAction(null);
                if (action === 'close') {
                  void onHostAction('close');
                } else {
                  void onLeave();
                }
              }}
              className="flex-1 min-h-[38px] px-3 bg-[#DC2626] hover:bg-[#b91c1c] text-white border-2 border-[#3D2314] rounded-sm text-[11px] font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {confirmAction === 'close' ? 'Confirm Close' : 'Confirm Leave'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="flex-1 min-h-[38px] px-3 bg-[#E2D2B8] text-[#3D2314] border-2 border-[#3D2314]/40 rounded-sm text-[11px] font-bold uppercase tracking-wider cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  ) : null;

  if (isMobileMode) {
    return (
      <div className="flex flex-col gap-4">
        {roomHeaderCard}
        {primaryActionCard}
        {playerListCard}
        {inviteCard}
        {secondarySettingsCard}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] gap-4 sm:gap-5 items-start">
      <div className="flex flex-col gap-4 min-w-0">
        {roomHeaderCard}
        {primaryActionCard}
        {playerListCard}
      </div>
      <div className="flex flex-col gap-4 min-w-0">
        {inviteCard}
        {secondarySettingsCard}
      </div>
    </div>
  );
}
