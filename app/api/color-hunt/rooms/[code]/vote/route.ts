import { NextResponse } from 'next/server';
import { castPlayerVote } from '@/lib/colorHunt/roomStore';
import { checkRateLimit } from '@/lib/colorHunt/rateLimit';

type RouteContext = {
  params: Promise<{ code: string }>;
};

function getBearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export async function POST(request: Request, context: RouteContext) {
  const limit = checkRateLimit(request, 'cast-vote', 15, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many vote attempts. Please wait a moment and retry.' },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSec) },
      }
    );
  }

  try {
    const { code } = await context.params;
    const token = getBearerToken(request);
    const body = (await request.json().catch(() => ({}))) as {
      targetPlayerId?: unknown;
    };

    const result = await castPlayerVote(
      code,
      token,
      typeof body.targetPlayerId === 'string' ? body.targetPlayerId : ''
    );

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    return NextResponse.json({
      room: result.room,
      votingSummary: result.votingSummary,
    });
  } catch (err) {
    console.error('Color Hunt vote failed:', err);
    return NextResponse.json(
      { error: 'Unable to submit your vote. Please try again.' },
      { status: 500 }
    );
  }
}
