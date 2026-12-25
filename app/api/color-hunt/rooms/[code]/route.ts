import { NextResponse } from 'next/server';
import {
  getRoomByCode,
  validateJoinableRoom,
} from '@/lib/colorHunt/roomStore';

type RouteContext = {
  params: Promise<{ code: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const { code } = await context.params;
    const url = new URL(request.url);
    const isJoinCheck = url.searchParams.get('join') === '1';

    const result = isJoinCheck
      ? await validateJoinableRoom(code)
      : await getRoomByCode(code);

    if (!result.ok) {
      return NextResponse.json(
        {
          valid: false,
          code: result.code,
          error: result.error,
        },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        valid: true,
        room: result.room,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    console.error('Color Hunt room lookup failed:', err);
    return NextResponse.json(
      {
        valid: false,
        error: 'Connection unavailable. Please try again.',
      },
      { status: 500 }
    );
  }
}
