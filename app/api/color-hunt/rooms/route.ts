import { NextResponse } from 'next/server';
import {
  createColorHuntRoom,
  validateCreateRoomInput,
} from '@/lib/colorHunt/roomStore';
import { checkRateLimit } from '@/lib/colorHunt/rateLimit';

export async function POST(request: Request) {
  const limit = checkRateLimit(request, 'create-room', 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many rooms created. Please wait a moment and retry.' },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSec) },
      }
    );
  }

  try {
    const rawBody = await request.json().catch(() => null);
    const validation = validateCreateRoomInput(rawBody);

    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const result = await createColorHuntRoom(validation.data);
    return NextResponse.json(result, { status: 201 });
  } catch (err: unknown) {
    console.error('Color Hunt room creation failed:', err);
    const message =
      err instanceof Error ? err.message : 'Unable to create game room.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
