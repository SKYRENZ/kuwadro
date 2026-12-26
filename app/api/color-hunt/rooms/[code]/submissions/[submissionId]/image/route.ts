import { NextResponse } from 'next/server';
import { getSubmissionImageBytes } from '@/lib/colorHunt/roomStore';

type RouteContext = {
  params: Promise<{ code: string; submissionId: string }>;
};

function getBearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { code, submissionId } = await context.params;
    const token = getBearerToken(request);

    const result = await getSubmissionImageBytes(code, token, submissionId);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        'Content-Type': result.mimeType,
        'Content-Disposition': `attachment; filename="${result.filenameBase}"`,
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (err) {
    console.error('Color Hunt image download failed:', err);
    return NextResponse.json(
      { error: 'Unable to retrieve image.' },
      { status: 500 }
    );
  }
}
