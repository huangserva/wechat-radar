import { getModelSettings, selectModel } from '@/lib/model-selection';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ ok: true, ...getModelSettings() });
}

export async function PUT(request: Request) {
  const origin = request.headers.get('origin');
  const url = new URL(request.url);
  // Next may canonicalize request.url to localhost even when the browser uses
  // 127.0.0.1. Compare with the original Host rather than that internal URL.
  const requestOrigin = `${url.protocol}//${request.headers.get('host') || url.host}`;
  if (origin && origin !== requestOrigin) {
    return Response.json({ ok: false, error: '请从本机雷达页面切换模型。' }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.model !== 'string') {
    return Response.json({ ok: false, error: '请选择已配置的模型。' }, { status: 400 });
  }
  try {
    return Response.json({ ok: true, ...selectModel(body.model) });
  } catch (error) {
    if (error instanceof RangeError) return Response.json({ ok: false, error: error.message }, { status: 400 });
    return Response.json({ ok: false, error: '模型选择保存失败，请检查本机配置。' }, { status: 500 });
  }
}
