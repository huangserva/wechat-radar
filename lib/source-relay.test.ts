import assert from 'node:assert/strict';
import test from 'node:test';
import { allowedSourcePath, relaySourceRequest } from './source-relay';

const QUARANTINE = {
  schema: 'radar-quarantine/v1',
  items: [{ document_id: 'a'.repeat(32), error_kind: 'validation', at: '2026-10-09T00:00:00Z', title: '合成隔离批次' }],
  counts: { validation: 1 },
  note: '隔离只停止每小时重放',
};

function forwarder(data: unknown = QUARANTINE, fail = false) {
  const calls: Array<{ path: string; body?: unknown }> = [];
  const forward = async (path: string, body?: unknown) => {
    calls.push({ path, body });
    if (fail) throw new Error('synthetic offline');
    return { status: 200, data };
  };
  return { forward, calls };
}

const get = (path: string, host = '127.0.0.1:3000') =>
  new Request('http://' + host + '/api/source/' + path, { headers: { host } });
const post = (path: string, body: unknown, host = '127.0.0.1:3000', marker = '1') =>
  new Request('http://' + host + '/api/source/' + path, {
    method: 'POST',
    headers: { host, origin: 'http://' + host, 'x-article-studio': marker, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

test('quarantine reads keep their query string and upstream status', async () => {
  const f = forwarder();
  const result = await relaySourceRequest(get('radar-quarantine?limit=50'), ['radar-quarantine'], false, f.forward);
  assert.equal(result.status, 200);
  assert.equal((result.body as typeof QUARANTINE).schema, 'radar-quarantine/v1');
  assert.deepEqual(f.calls, [{ path: 'radar-quarantine?limit=50', body: undefined }]);
});

test('manual retry is relayed to the source and re-queues only the given ids', async () => {
  const f = forwarder({ schema: 'radar-quarantine-retry/v1', retried: 1 });
  const result = await relaySourceRequest(post('radar-quarantine/retry', { document_ids: ['a'.repeat(32)] }),
    ['radar-quarantine', 'retry'], true, f.forward);
  assert.equal(result.status, 200);
  assert.deepEqual(f.calls, [{ path: 'radar-quarantine/retry', body: { document_ids: ['a'.repeat(32)] } }]);
});

test('retry without the workbench marker or from another host never reaches the source', async () => {
  const f = forwarder();
  const noMarker = await relaySourceRequest(post('radar-quarantine/retry', { document_ids: ['x'] }, '127.0.0.1:3000', '0'),
    ['radar-quarantine', 'retry'], true, f.forward);
  const foreign = await relaySourceRequest(post('radar-quarantine/retry', { document_ids: ['x'] }, 'evil.example:3000'),
    ['radar-quarantine', 'retry'], true, f.forward);
  assert.equal(noMarker.status, 403);
  assert.equal(foreign.status, 403);
  assert.equal(f.calls.length, 0);
});

test('the quarantine whitelist stays exact: no read of the retry path, no invented write', async () => {
  const f = forwarder();
  const readRetry = await relaySourceRequest(get('radar-quarantine/retry'), ['radar-quarantine', 'retry'], false, f.forward);
  const invented = await relaySourceRequest(post('radar-quarantine/clear', { document_ids: ['x'] }),
    ['radar-quarantine', 'clear'], true, f.forward);
  assert.equal(readRetry.status, 404);
  assert.equal(invented.status, 404);
  assert.equal(f.calls.length, 0);
  assert.deepEqual(
    [['radar-quarantine', false], ['radar-quarantine/retry', true], ['radar-quarantine', true], ['radar-quarantine/retry', false]]
      .map(([path, write]) => allowedSourcePath(String(path), Boolean(write))),
    [true, true, false, false],
  );
});

test('an oversized retry body is refused before the source is contacted', async () => {
  const f = forwarder();
  const result = await relaySourceRequest(post('radar-quarantine/retry', { document_ids: ['x'.repeat(5000)] }),
    ['radar-quarantine', 'retry'], true, f.forward);
  assert.equal(result.status, 503);
  assert.equal(f.calls.length, 0);
});

test('an unreachable source is reported honestly instead of an empty quarantine list', async () => {
  const f = forwarder(QUARANTINE, true);
  const result = await relaySourceRequest(get('radar-quarantine?limit=50'), ['radar-quarantine'], false, f.forward);
  assert.equal(result.status, 503);
  assert.equal((result.body as { available: boolean }).available, false);
  assert.match(String((result.body as { error: string }).error), /不能据此判断没有微信信息/);
});

test('previously relayed source endpoints keep working', async () => {
  const f = forwarder({ schema: 'wechat-source/v1' });
  for (const [path, parts, write] of [['status', ['status'], false], ['results?kind=clues', ['results'], false],
    ['jobs/' + 'b'.repeat(32), ['jobs', 'b'.repeat(32)], false], ['jobs/' + 'b'.repeat(32) + '/cancel', ['jobs', 'b'.repeat(32), 'cancel'], true]] as const) {
    const result = await relaySourceRequest(write ? post(path, {}) : get(path), parts, write, f.forward);
    assert.equal(result.status, 200, path);
  }
  assert.equal(f.calls.length, 4);
});
