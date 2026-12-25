import { NextResponse } from 'next/server';
import { joinRoomAsPlayer } from '@/lib/colorHunt/roomStore';
import { checkRateLimit } from '@/lib/colorHunt/rateLimit';

type RouteContext = {
  params: Promise<{ code: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const limit = checkRateLimit(request, 'join-room', 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many join attempts. Please wait a moment and retry.' },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSec) },
      }
    );
  }

  try {
    const { code } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      displayName?: unknown;
      colorId?: unknown;
    };

    const result = await joinRoomAsPlayer(code, body);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        room: result.room,
        playerId: result.playerId,
        playerToken: result.playerToken,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('Color Hunt join failed:', err);
    return NextResponse.json(
      { error: 'Unable to join room. Please try again.' },
      { status: 500 }
    );
  }
}
