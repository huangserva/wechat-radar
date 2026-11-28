import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceRequest, SourceRequestError, SOURCE_TIMEOUT_MS } from './source-client';
import { relaySourceRequest } from './source-relay';

test('same six-second budget and safe stage on upstream timeout', async () => {
  let signal: AbortSignal | undefined;
  await assert.rejects(sourceRequest('status', undefined, (async (_url, options) => {
    signal = options?.signal as AbortSignal;
    throw new DOMException('secret-key-and-private-url', 'TimeoutError');
  }) as typeof fetch), (error: unknown) => {
    assert.ok(error instanceof SourceRequestError);
    assert.equal(error.stage, 'radar_to_source'); assert.equal(error.kind, 'timeout');
    assert.ok(!error.message.includes('secret')); return true;
  });
  assert.equal(SOURCE_TIMEOUT_MS, 6000); assert.ok(signal);
});
test('relay transports stage without raw error or secrets', async () => {
  const r = await relaySourceRequest(new Request('http://127.0.0.1:3000/api/source/status',
    { headers: { host: '127.0.0.1:3000' } }), ['status'], false,
    async () => { throw new SourceRequestError('radar_to_source', 'network'); });
  assert.equal(r.status, 503);
  assert.equal((r.body as any).error_stage, 'radar_to_source');
  assert.equal((r.body as any).available, false);
});
test('invalid response JSON is a typed source phase error', async () => {
  await assert.rejects(sourceRequest('status', undefined, (async () => new Response('not json')) as typeof fetch),
    (e: unknown) => e instanceof SourceRequestError && e.kind === 'invalid_response');
});
