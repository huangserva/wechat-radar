import { NextResponse } from 'next/server';
import { relaySourceRequest } from '@/lib/source-relay';
export const dynamic = 'force-dynamic';

async function relay(request: Request, context: { params: Promise<{ parts: string[] }> }, write: boolean) {
  const result = await relaySourceRequest(request, (await context.params).parts, write);
  return NextResponse.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
}
export async function GET(request: Request, context: { params: Promise<{ parts: string[] }> }) { return relay(request, context, false); }
export async function POST(request: Request, context: { params: Promise<{ parts: string[] }> }) { return relay(request, context, true); }
