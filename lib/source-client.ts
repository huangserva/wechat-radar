/** Radar owns the local source API; it never calls the workbench for results. */
export function sourceBase(value = process.env.WECHAT_RADAR_SOURCE_URL || 'http://127.0.0.1:18766'): string {
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password
      || url.pathname !== '/' || url.search || url.hash) throw new Error('微信来源服务必须为本机 HTTP 地址');
  return url.origin;
}
export const SOURCE_TIMEOUT_MS = 6000;
export class SourceRequestError extends Error {
  constructor(public stage: 'radar_to_source', public kind: 'timeout' | 'network' | 'invalid_response') {
    super('微信来源请求未完成；旧结果保留，不能据此判断没有微信信息');
  }
}
export async function sourceRequest(path: string, body?: unknown, fetcher: typeof fetch = fetch) {
  const base = sourceBase(), controller = new AbortController();
  const end = performance.now() + SOURCE_TIMEOUT_MS;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let expired = false, timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true; controller.abort();
      if (reader) void reader.cancel().catch(() => {});
      reject(new SourceRequestError('radar_to_source', 'timeout'));
    }, SOURCE_TIMEOUT_MS);
  });
  const check = () => {
    if (expired || performance.now() >= end || controller.signal.aborted)
      throw new SourceRequestError('radar_to_source', 'timeout');
  };
  try {
    return await Promise.race([timeout, (async () => {
      const response = await fetcher(base + '/api/source/' + path, {
        method: body === undefined ? 'GET' : 'POST', cache: 'no-store', redirect: 'error',
        signal: controller.signal, headers: body === undefined ? undefined : {
          Origin: base, 'X-Wechat-Source': '1', 'Content-Type': 'application/json',
        }, body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (controller.signal.aborted) {
        void response.body?.cancel().catch(() => {}); check();
      }
      check();
      // Own the reader, so expiration can cancel an outstanding read as well
      // as abort fetch. A fetch signal alone did not bound body reads here.
      reader = response.body?.getReader();
      const decoder = new TextDecoder(), parts: string[] = [];
      if (reader) {
        while (true) {
          const chunk = await reader.read(); check();
          if (chunk.done) break;
          parts.push(decoder.decode(chunk.value, { stream: true }));
        }
      }
      parts.push(decoder.decode()); check();
      const data: unknown = JSON.parse(parts.join('')); check();
      return { status: response.status, data };
    })()]);
  } catch (error) {
    if (error instanceof SourceRequestError) throw error;
    const name = error instanceof Error ? error.name : '';
    const kind = expired || performance.now() >= end || ['TimeoutError', 'AbortError'].includes(name)
      ? 'timeout' : error instanceof SyntaxError ? 'invalid_response' : 'network';
    throw new SourceRequestError('radar_to_source', kind);
  } finally {
    clearTimeout(timer); controller.abort();
    if (reader) {
      const owned = reader;
      void owned.cancel().catch(() => {}).finally(() => owned.releaseLock());
    }
  }
}
