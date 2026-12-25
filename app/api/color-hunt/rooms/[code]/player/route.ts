import { NextResponse } from 'next/server';
import { leaveRoom, updatePlayerInRoom } from '@/lib/colorHunt/roomStore';

type RouteContext = {
  params: Promise<{ code: string }>;
};

function getBearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { code } = await context.params;
    const token = getBearerToken(request);
    const body = (await request.json().catch(() => ({}))) as {
      displayName?: unknown;
      colorId?: unknown;
      isReady?: unknown;
      captureProgress?: unknown;
    };

    const result = await updatePlayerInRoom(code, token, body);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    return NextResponse.json({ room: result.room });
  } catch (err) {
    console.error('Color Hunt player update failed:', err);
    return NextResponse.json(
      { error: 'Unable to update player settings.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const { code } = await context.params;
    const token = getBearerToken(request);
    const result = await leaveRoom(code, token);

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    return NextResponse.json({ room: result.room });
  } catch (err) {
    console.error('Color Hunt leave failed:', err);
    return NextResponse.json(
      { error: 'Unable to leave room.' },
      { status: 500 }
    );
  }
}
