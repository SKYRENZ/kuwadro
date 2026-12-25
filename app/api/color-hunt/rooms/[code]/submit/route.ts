import { NextResponse } from 'next/server';
import { submitPlayerEntry } from '@/lib/colorHunt/roomStore';
import { checkRateLimit } from '@/lib/colorHunt/rateLimit';

type RouteContext = {
  params: Promise<{ code: string }>;
};

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB server-side cap (below Vercel 4.5 MB limit)

function getBearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export async function POST(request: Request, context: RouteContext) {
  const limit = checkRateLimit(request, 'submit-entry', 12, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many submission attempts. Please wait a moment and retry.' },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSec) },
      }
    );
  }

  try {
    const { code } = await context.params;
    const token = getBearerToken(request);
    const contentType = request.headers.get('content-type') ?? '';

    let imageDataUrl = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');

      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: 'No image file provided.', code: 'MISSING_FILE' },
          { status: 400 }
        );
      }

      if (!ALLOWED_MIME_TYPES.has(file.type)) {
        return NextResponse.json(
          {
            error:
              'Invalid image format. Only WebP, JPEG, or PNG images are allowed.',
            code: 'INVALID_IMAGE',
          },
          { status: 400 }
        );
      }

      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          {
            error: 'Your photo is too large. Please try again.',
            code: 'PAYLOAD_TOO_LARGE',
          },
          { status: 413 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      imageDataUrl = `data:${file.type};base64,${buffer.toString('base64')}`;
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        image?: unknown;
      };
      imageDataUrl = typeof body.image === 'string' ? body.image : '';
    }

    const result = await submitPlayerEntry(code, token, imageDataUrl);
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
      { error: 'Your submission could not be completed. Please try again.' },
      { status: 500 }
    );
  }
}
