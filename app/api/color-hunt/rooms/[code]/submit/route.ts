import { NextResponse } from 'next/server';
import { submitPlayerEntry } from '@/lib/colorHunt/roomStore';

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
      image?: unknown;
    };

    const result = submitPlayerEntry(code, token, body.image);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        room: result.room,
        submittedAt: result.submittedAt,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('Color Hunt submission failed:', err);
    return NextResponse.json(
      { error: 'Unable to submit your entry. Please try again.' },
      { status: 500 }
    );
  }
}
