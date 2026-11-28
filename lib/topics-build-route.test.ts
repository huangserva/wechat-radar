import assert from 'node:assert/strict';
import test from 'node:test';
import { createTopicsBuildHandlers } from './topics-build-route';

const request = (date = '2026-10-03') => new Request('http://example.invalid/api/topics/build', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ date }),
});

test('missing model returns an actionable error without invoking the builder', async () => {
  let calls = 0;
  const routes = createTopicsBuildHandlers(() => false, async () => {
    calls += 1;
    throw new Error('must never run');
  });
  assert.equal((await routes.GET().json()).modelConfigured, false);
  const response = await routes.POST(request());
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /尚未配置模型/);
  assert.equal(calls, 0);
});

test('invalid calendar dates never start a build', async () => {
  let calls = 0;
  const routes = createTopicsBuildHandlers(() => true, async () => {
    calls += 1;
    return { topics: 1, messages: 4 };
  });
  for (const date of ['2026-02-30', '2026-13-01', '2026-1-01', 'wrong']) {
    assert.equal((await routes.POST(request(date))).status, 400);
  }
  assert.equal(calls, 0);
});

test('a valid build streams progress and its actual result', async () => {
  const routes = createTopicsBuildHandlers(() => true, async (date, progress) => {
    assert.equal(date, '2026-10-03');
    progress({ type: 'load', message: 'synthetic fixture' });
    progress({ type: 'save', done: 1, total: 1 });
    return { topics: 1, messages: 4 };
  });
  const response = await routes.POST(request());
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type')!, /text\/event-stream/);
  const events = (await response.text()).trim().split('\n\n').map((s) => JSON.parse(s.slice(6)));
  assert.deepEqual(events.map((e) => e.type), ['start', 'load', 'save', 'finished']);
  assert.deepEqual(events.at(-1), { type: 'finished', topics: 1, messages: 4 });
});

test('a failing build reports an error and releases the date for retry', async () => {
  let calls = 0;
  const routes = createTopicsBuildHandlers(() => true, async () => {
    if (++calls === 1) throw new Error('synthetic model unavailable');
    return { topics: 1, messages: 4 };
  });
  const failed = await (await routes.POST(request())).text();
  assert.match(failed, /synthetic model unavailable/);
  assert.doesNotMatch(failed, /"type":"finished"/);
  assert.match(await (await routes.POST(request())).text(), /"topics":1/);
});

test('duplicate dates do not start a second concurrent build', async () => {
  let resolve!: () => void;
  const pending = new Promise<void>((r) => { resolve = r; });
  let calls = 0;
  const routes = createTopicsBuildHandlers(() => true, async () => {
    calls += 1;
    await pending;
    return { topics: 1, messages: 4 };
  });
  const first = await routes.POST(request());
  const second = await routes.POST(request());
  assert.equal(second.status, 409);
  assert.equal(calls, 1);
  resolve();
  await first.text();
  const retry = await routes.POST(request());
  await retry.text();
  assert.equal(calls, 2);
});

test('closing the stream cannot leave a permanent build lock', async () => {
  let resolve!: () => void;
  const pending = new Promise<void>((r) => { resolve = r; });
  const routes = createTopicsBuildHandlers(() => true, async () => {
    await pending;
    return { topics: 0, messages: 0 };
  });
  const first = await routes.POST(request());
  await first.body!.cancel();
  resolve();
  await new Promise<void>((r) => setImmediate(r));
  assert.equal((await routes.POST(request())).status, 200);
});
