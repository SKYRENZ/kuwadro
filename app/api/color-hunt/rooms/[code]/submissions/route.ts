import { NextResponse } from 'next/server';
import { getRoomSubmissions } from '@/lib/colorHunt/roomStore';

type RouteContext = {
  params: Promise<{ code: string }>;
};

function getBearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { code } = await context.params;
    const token = getBearerToken(request);

    const result = await getRoomSubmissions(code, token);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        room: result.room,
        submissions: result.submissions,
        votingSummary: result.votingSummary,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('Color Hunt submissions fetch failed:', err);
    return NextResponse.json(
      { error: 'Unable to load comparison gallery.' },
      { status: 500 }
    );
  }
}
