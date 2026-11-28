import { NextResponse } from 'next/server';
import { loadWorkbenchData } from '@/lib/workbench-source';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    return NextResponse.json({ ok: true, ...await loadWorkbenchData(new URL(request.url).searchParams) });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : '工作台读取失败' }, { status: 400 });
  }
}
