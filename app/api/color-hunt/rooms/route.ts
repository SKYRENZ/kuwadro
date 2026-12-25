import { NextResponse } from 'next/server';
import {
  createColorHuntRoom,
  validateCreateRoomInput,
} from '@/lib/colorHunt/roomStore';

export async function POST(request: Request) {
  try {
    const rawBody = await request.json().catch(() => null);
    const validation = validateCreateRoomInput(rawBody);

    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const result = createColorHuntRoom(validation.data);
    return NextResponse.json(result, { status: 201 });
  } catch (err: unknown) {
    console.error('Color Hunt room creation failed:', err);
    const message =
      err instanceof Error ? err.message : 'Unable to create game room.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
