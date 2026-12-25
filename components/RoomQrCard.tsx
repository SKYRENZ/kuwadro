"use client";

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { downloadImage } from '@/lib/print';

interface RoomQrCardProps {
  roomCode: string;
  inviteUrl: string;
}

export default function RoomQrCard({ roomCode, inviteUrl }: RoomQrCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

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
      setShareNote(null);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setShareNote('Unable to copy automatically. Select the link above.');
    }
  };

  const handleShare = async () => {
    if (!inviteUrl) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Join Kuwadro Color Hunt (${roomCode})`,
          text: `Join my Color Hunt room with code ${roomCode}!`,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        // User cancelled share dialog — ignore silently
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    // Fallback to Copy Link when native share is unavailable
    await handleCopy();
  };

  const handleSaveQr = () => {
    if (!qrDataUrl) return;
    downloadImage(qrDataUrl, `kuwadro-color-hunt-${roomCode.toLowerCase()}.png`);
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      {/* Clean high-contrast QR container (no decorative overlays) */}
      <div className="bg-white p-2.5 sm:p-3 border-[3px] border-[#3D2314] rounded-sm shadow-[4px_4px_0_0_#D97732] flex items-center justify-center w-[184px] h-[184px] sm:w-[208px] sm:h-[208px]">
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

      <p className="text-[11px] text-[#FFE8D1]/75 font-serif italic text-center">
        Scan with a phone camera to join directly
      </p>

      {/* Invitation URL input */}
      <input
        type="text"
        readOnly
        value={inviteUrl}
        aria-label="Room invitation link"
        className="w-full min-h-[40px] px-3 py-1.5 bg-[#2D1B11] text-[#FFE8D1] border border-[#FFE8D1]/30 rounded-sm text-xs font-mono truncate text-center"
      />

      {/* Action Buttons: Copy / Share / Save QR */}
      <div className="w-full grid grid-cols-2 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="min-h-[42px] px-3 py-2 bg-[#FFE8D1] hover:bg-[#f5ddc5] text-[#3D2314] border-2 border-[#D97732] rounded-sm text-[11px] sm:text-xs font-black uppercase tracking-wider cursor-pointer"
        >
          {copied ? 'Copied!' : 'Copy Link'}
        </button>

        <button
          type="button"
          onClick={() => void handleShare()}
          className="min-h-[42px] px-3 py-2 bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-[11px] sm:text-xs font-black uppercase tracking-wider cursor-pointer"
        >
          Share Link
        </button>

        <button
          type="button"
          disabled={!qrDataUrl}
          onClick={handleSaveQr}
          className="col-span-2 sm:col-span-1 min-h-[42px] px-3 py-2 bg-[#2D1B11] hover:bg-[#1f120b] text-[#FFE8D1] border-2 border-[#FFE8D1]/40 rounded-sm text-[11px] sm:text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-45"
        >
          Save QR
        </button>
      </div>

      {shareNote && (
        <p role="status" className="text-[11px] text-[#FFE8D1]/80 text-center">
          {shareNote}
        </p>
      )}
    </div>
  );
}
