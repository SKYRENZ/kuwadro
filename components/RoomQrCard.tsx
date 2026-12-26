"use client";

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { downloadImage } from '@/lib/print';

interface RoomQrCardProps {
  roomCode: string;
  inviteUrl: string;
  defaultExpanded?: boolean;
}

export default function RoomQrCard({
  roomCode,
  inviteUrl,
  defaultExpanded = false,
}: RoomQrCardProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  // Generate QR data URL eagerly in the background (on-device, zero network leak)
  // so clicking "Show QR Code" opens instantaneously.
  useEffect(() => {
    if (!inviteUrl) return;
    let active = true;

    QRCode.toDataURL(inviteUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: {
        dark: '#3D2314',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
          setQrError(false);
        }
      })
      .catch((err) => {
        console.error('QR generation failed:', err);
        if (active) setQrError(true);
      });

    return () => {
      active = false;
    };
  }, [inviteUrl]);

  const handleCopy = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setShareNote('Invitation link copied.');
      setTimeout(() => {
        setCopied(false);
        setShareNote(null);
      }, 2500);
    } catch {
      setShareNote('Could not copy automatically. Please copy the link manually.');
    }
  };

  const handleShare = async () => {
    if (!inviteUrl) return;
    setShareNote(null);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Join Kuwadro Color Hunt (${roomCode})`,
          text: `Join my Color Hunt room with code ${roomCode}!`,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setShareNote('Sharing failed — copying link instead.');
      }
    }
    await handleCopy();
  };

  const handleSaveQr = () => {
    if (!qrDataUrl) return;
    downloadImage(qrDataUrl, `kuwadro-color-hunt-${roomCode.toLowerCase()}.png`);
  };

  return (
    <section
      aria-labelledby="invite-friends-heading"
      className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] p-4 sm:p-5 flex flex-col gap-3.5"
    >
      <div>
        <h2
          id="invite-friends-heading"
          className="text-sm font-black uppercase tracking-[0.16em] text-[#3D2314]"
        >
          Invite Friends
        </h2>
        <p className="text-xs text-[#6B4E31] font-serif italic mt-0.5">
          Share your room so others can join.
        </p>
      </div>

      {/* Primary invitation action */}
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls="room-qr-panel"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full min-h-[46px] px-4 py-2.5 bg-[#3D2314] hover:bg-[#2D1B11] text-[#FFE8D1] border-2 border-[#D97732] rounded-sm text-xs sm:text-sm font-black uppercase tracking-wider shadow-[3px_3px_0_0_#D97732] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer inline-flex items-center justify-center gap-2"
      >
        <span aria-hidden="true">{isExpanded ? '▾' : '▦'}</span>
        <span>{isExpanded ? 'Hide QR Code' : 'Show QR Code'}</span>
      </button>

      {/* Secondary invitation actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="min-h-[44px] px-3 py-2 bg-[#FFE8D1] hover:bg-[#f5ddc5] text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-[11px] sm:text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_0_#3D2314] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
        >
          {copied ? 'Copied ✓' : 'Copy Link'}
        </button>

        <button
          type="button"
          onClick={() => void handleShare()}
          className="min-h-[44px] px-3 py-2 bg-[#FFE8D1] hover:bg-[#f5ddc5] text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-[11px] sm:text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_0_#3D2314] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
        >
          Share Link
        </button>
      </div>

      {/* Expandable QR Panel */}
      {isExpanded && (
        <div
          id="room-qr-panel"
          className="mt-1 bg-[#3D2314] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm p-4 flex flex-col items-center gap-3"
        >
          <div className="bg-white p-2.5 sm:p-3 border-[3px] border-[#FFE8D1] rounded-sm flex items-center justify-center w-[192px] h-[192px] sm:w-[216px] sm:h-[216px]">
            {qrError ? (
              <p className="text-[11px] font-bold text-[#3D2314] text-center px-2">
                QR unavailable — share the room code or link below.
              </p>
            ) : qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt={`QR code to join Color Hunt room ${roomCode}`}
                className="w-full h-full object-contain block"
              />
            ) : (
              <span className="text-[11px] font-mono text-[#6B4E31]">
                Generating QR...
              </span>
            )}
          </div>

          <div className="text-center">
            <p className="font-mono text-base sm:text-lg font-black tracking-[0.2em] text-[#FFE8D1]">
              {roomCode}
            </p>
            <p className="text-[11px] text-[#FFE8D1]/80 font-serif italic mt-0.5">
              Scan with your phone&apos;s camera to join directly.
            </p>
          </div>

          <input
            type="text"
            readOnly
            value={inviteUrl}
            aria-label="Room invitation link"
            onFocus={(e) => e.currentTarget.select()}
            className="w-full min-h-[38px] px-2.5 py-1.5 bg-[#2D1B11] text-[#FFE8D1] border border-[#FFE8D1]/30 rounded-sm text-[11px] font-mono truncate text-center"
          />

          <div className="w-full grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!qrDataUrl}
              onClick={handleSaveQr}
              className="min-h-[42px] px-3 py-2 bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-[11px] font-black uppercase tracking-wider cursor-pointer disabled:opacity-45"
            >
              Save QR
            </button>
            <button
              type="button"
              onClick={() => setIsExpanded(false)}
              className="min-h-[42px] px-3 py-2 bg-[#2D1B11] hover:bg-[#1f120b] text-[#FFE8D1] border-2 border-[#FFE8D1]/40 rounded-sm text-[11px] font-black uppercase tracking-wider cursor-pointer"
            >
              Close QR
            </button>
          </div>
        </div>
      )}

      {shareNote && (
        <p
          role="status"
          aria-live="polite"
          className="text-[11px] font-bold text-[#3D2314] bg-[#FFE8D1] border border-[#3D2314]/30 rounded-sm px-2.5 py-1.5 text-center"
        >
          {shareNote}
        </p>
      )}
    </section>
  );
}
