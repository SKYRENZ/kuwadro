import { NextResponse } from 'next/server';
import { joinRoomAsPlayer } from '@/lib/colorHunt/roomStore';

type RouteContext = {
  params: Promise<{ code: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  try {
    const { code } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      displayName?: unknown;
      colorId?: unknown;
    };

    const result = joinRoomAsPlayer(code, body);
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
