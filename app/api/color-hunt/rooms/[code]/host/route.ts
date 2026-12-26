import { NextResponse } from 'next/server';
import { runHostAction } from '@/lib/colorHunt/roomStore';

type RouteContext = {
  params: Promise<{ code: string }>;
};

function getBearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { code } = await context.params;
    const token = getBearerToken(request);
    const body = (await request.json().catch(() => ({}))) as {
      action?: unknown;
      targetPlayerId?: unknown;
    };

    const action = body.action;
    if (
      action !== 'start' &&
      action !== 'remove' &&
      action !== 'close' &&
      action !== 'start_voting'
    ) {
      return NextResponse.json(
        { error: 'Unsupported host action.' },
        { status: 400 }
      );
    }

    const result = await runHostAction(
      code,
      token,
      action,
      typeof body.targetPlayerId === 'string' ? body.targetPlayerId : undefined
    );

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    return NextResponse.json({ room: result.room });
  } catch (err) {
    console.error('Color Hunt host action failed:', err);
    return NextResponse.json(
      { error: 'Unable to complete host action.' },
      { status: 500 }
    );
  }
}
