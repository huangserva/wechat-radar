/** Shared policy for the /api/source/* relay. Kept free of Next imports so the
 *  exact whitelist stays testable without a running Next server. */
import { sourceRequest, SourceRequestError } from './source-client';

const READ_PATHS = ['status', 'clue-status', 'results', 'capture', 'radar-quarantine'];
const WRITE_PATHS = ['run', 'capture', 'radar-quarantine/retry'];

export function allowedSourcePath(path: string, write: boolean): boolean {
  return write
    ? WRITE_PATHS.includes(path) || /^jobs\/[a-f0-9]{32}\/cancel$/.test(path)
    : READ_PATHS.includes(path) || /^jobs\/[a-f0-9]{32}$/.test(path);
}

export type RelayResult = { status: number; body: unknown };

export async function relaySourceRequest(
  request: Request,
  parts: readonly string[],
  write: boolean,
  forward: (path: string, body?: unknown) => Promise<{ status: number; data: unknown }> = sourceRequest,
): Promise<RelayResult> {
  const url = new URL(request.url);
  const path = parts.join('/');
  const host = request.headers.get('host') || '';
  const origin = request.headers.get('origin');
  if (!/^127\.0\.0\.1:\d+$/.test(host) || (write && (origin !== 'http://' + host || request.headers.get('x-article-studio') !== '1')))
    return { status: 403, body: { error: '仅允许本机雷达访问；写请求须同源并携带工作台标识' } };
  if (!allowedSourcePath(path, write)) return { status: 404, body: { error: '来源接口不存在' } };
  try {
    if (write && (Number(request.headers.get('content-length') || '0') > 4096)) throw new Error('请求过大');
    const raw = write ? await request.text() : undefined;
    if (raw && new TextEncoder().encode(raw).length > 4096) throw new Error('请求过大');
    const result = await forward(path + (write ? '' : url.search), write ? JSON.parse(raw || '{}') : undefined);
    return { status: result.status, body: result.data };
  } catch (error) {
    const stage = error instanceof SourceRequestError ? error.stage : 'radar_relay';
    const kind = error instanceof SourceRequestError ? error.kind : 'unavailable';
    return { status: 503, body: { schema: 'wechat-source/v1', owner: 'wechat-assistant', available: false,
      error_stage: stage, error_kind: kind, error: '微信来源独立服务暂不可用，旧结果保留；不能据此判断没有微信信息' } };
  }
}
