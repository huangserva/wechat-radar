import { NextResponse } from 'next/server';
import { loadSilenceAnalysis } from '@/lib/silence-source';
import { wxSessions } from '@/lib/wx';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sessions = await wxSessions(500).catch(() => []);
    return NextResponse.json({ ok: true, ...loadSilenceAnalysis(sessions) });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'unknown error';
    console.error('/api/silence failed', e);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
