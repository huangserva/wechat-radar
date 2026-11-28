import assert from 'node:assert/strict';
import test from 'node:test';
import { loadWorkbenchData, workbenchBase,loadRadarWorker } from './workbench-source';

const row = { id: 'a'.repeat(32), title: '合成合作邀约', summary: '未确认成交', latest_note: '新增验收条件',
  categories: ['business'], status: 'candidate', updated_at: '2026-10-06T00:00:00Z', sources: ['wechat'] };
const data = { schema:'wechat-source/v1',source:'wechat',owner:'wechat-assistant',available:true,items: [row], total: 1, next_offset: null,
  counts: { business: 1, technology: 0, topics: 0, projects: 0, other: 0 } };

test('Radar task queue and model metadata remain public without copying configuration secrets',async()=>{
 const mock:typeof fetch=async(input,options)=>{
  assert.equal(String(input),'http://127.0.0.1:18766/api/source/status');assert.equal(options?.method,'GET');assert.equal(options?.redirect,'error');
  return Response.json({models:[{api_key:'synthetic-secret'}],tasks:[{id:'d'.repeat(32),kind:'wechat_clues',name:'合成线索',enabled:true,running:false,model_name:'qwen',frequency:'interval',minutes:60,radar_since:null,last_run:null},{id:'c'.repeat(32),kind:'wechat_radar',name:'合成任务',enabled:true,running:false,waiting_for_model:true,model_name:'qwen',frequency:'interval',minutes:60,radar_since:'2026-10-06T00:00:00+08:00',last_run:null,config:{api_key:'synthetic-secret'}}]});
 };
 const result=await loadRadarWorker(mock);assert.equal(result.available,true);assert.equal(result.task?.waiting_for_model,true);assert.equal(result.task?.model_name,'qwen');assert.ok(!JSON.stringify(result).includes('synthetic-secret'));
});
function fetcher(payload: unknown = data, fail = '') {
  const calls: Array<{ url: string; options?: RequestInit }> = [];
  const mock: typeof fetch = async (input, options) => {
    const url = String(input); calls.push({url,options});
    if (fail && url.includes(fail)) throw new Error('offline');
    return Response.json(url.includes('/api/source/results?') ? payload : {
      schema:'wechat-source/v1',owner:'wechat-assistant',
      tasks:[{kind:'wechat_clues',enabled:true,running:true,model_name:'合成模型',frequency:'interval',minutes:60,last_run:{status:'partial'}}],
      stages:{clues:{available:true,processed_versions:30,has_pending:true,pending_versions:90,cache_latest_time:'2026-10-06T00:00:00Z'}}
    });
  };
  return {mock,calls};
}

test('shared IDs, updates and coverage are read from fixed GET loopback endpoints', async () => {
  const f = fetcher();
  const result = await loadWorkbenchData(new URLSearchParams({ category: 'business', q: '产品', offset: '30' }), f.mock);
  assert.equal(result.available, true); assert.equal(result.items[0].id, row.id);
  assert.equal(result.items[0].latest_note, '新增验收条件'); assert.equal(result.worker?.model, '合成模型');
  assert.equal(result.analysis?.has_pending, true); assert.equal(result.worker?.last_status, 'partial');
  assert.equal(result.items[0].url, 'http://127.0.0.1:8766/clues.html?clue=' + row.id);
  assert.equal(f.calls.length, 3);
  for (const call of f.calls) {
    assert.equal(new URL(call.url).origin, 'http://127.0.0.1:18766'); assert.equal(call.options?.method, 'GET');
    assert.equal(call.options?.redirect, 'error'); assert.equal(call.options?.cache, 'no-store');
  }
  const query = new URL(f.calls[0].url).searchParams;
  assert.equal(query.get('kind'), 'clues'); assert.equal(query.get('offset'), '30'); assert.equal(query.get('q'), '产品');
});

test('unavailable upstream is not reported as successful zero clues', async () => {
  const f = fetcher(data, '/api/source/results?');
  const result = await loadWorkbenchData(new URLSearchParams(), f.mock);
  assert.equal(result.available, false); assert.match(result.error!, /不能据此判断没有微信线索/);
});

test('metadata failure preserves valid clues with an explicit warning', async () => {
  const f = fetcher(data, '/api/source/status');
  const result = await loadWorkbenchData(new URLSearchParams(), f.mock);
  assert.equal(result.available, true); assert.equal(result.items.length, 1);
  assert.equal(result.worker, null); assert.match(result.warning!, /后台状态/);
});

test('empty successful scope remains distinct from connection failure', async () => {
  const result = await loadWorkbenchData(new URLSearchParams(), fetcher({ ...data, items: [], total: 0 }).mock);
  assert.equal(result.available, true); assert.equal(result.total, 0);
});

test('unsafe clue identity never becomes a link or rendered result', async () => {
  const result = await loadWorkbenchData(new URLSearchParams(), fetcher({ ...data, items: [{ ...row, id: 'javascript:bad' }] }).mock);
  assert.equal(result.available, false); assert.equal(result.items.length, 0);
});

test('remote endpoints, credentials, URL paths and invalid filters are rejected before requests', async () => {
  for (const url of ['https://example.com', 'http://127.0.0.1.evil.test', 'http://user:password@localhost:8766',
    'http://localhost:8766/path', 'http://localhost:8766/?key=secret']) assert.throws(() => workbenchBase(url));
  assert.equal(workbenchBase('http://localhost:8766'), 'http://localhost:8766');
  const f = fetcher();
  for (const p of ([{ category: 'invalid' }, { offset: '-1' }, { q: 'x'.repeat(201) }] as Array<Record<string, string>>))
    await assert.rejects(loadWorkbenchData(new URLSearchParams(p), f.mock));
  assert.equal(f.calls.length, 0);
});
