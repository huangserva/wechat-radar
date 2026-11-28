import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceRequest, SourceRequestError } from './source-client';
import { relaySourceRequest } from './source-relay';

test('real socket complete-request deadlines and typed body failures', async () => {
  let mode = 'normal'; let closed = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const sleep = (ms: number) => new Promise<void>(resolve => { const t = setTimeout(() => { timers.delete(t); resolve(); }, ms); timers.add(t); });
  const data = {schema:'wechat-source/v1',owner:'wechat-assistant',available:true,stages:{clues:{processed_versions:387}},coverage:{stale:false,as_of:'saved'}};
  const server = http.createServer(async (_req,res) => {
    const selected = mode; res.on('close',()=>closed++);
    if (selected === 'headers') await sleep(9000);
    if (res.destroyed) return;
    res.writeHead(200,{'content-type':'application/json'});
    if (selected === 'body') {
      for(let n=0;n<4;n++) { if(res.destroyed)return;res.write(' ');await sleep(2200); }
    }
    if(!res.destroyed)res.end(selected==='invalid'?'bad':JSON.stringify(data));
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+(server.address() as any).port; const original=process.env.WECHAT_RADAR_SOURCE_URL;
  process.env.WECHAT_RADAR_SOURCE_URL=base;
  try {
    const warm=await sourceRequest('status');assert.equal((warm.data as typeof data).stages.clues.processed_versions,387);
    for(const scenario of ['body','headers','body']) {
      mode=scenario;const start=performance.now();const before=closed;
      const result=await relaySourceRequest(new Request('http://127.0.0.1:3000/api/source/status',{headers:{host:'127.0.0.1:3000'}}),['status'],false);
      const seconds=(performance.now()-start)/1000;
      assert.ok(seconds<8);assert.ok(seconds>5);assert.equal(result.status,503);
      assert.equal((result.body as any).error_stage,'radar_to_source');assert.equal((result.body as any).error_kind,'timeout');assert.equal((result.body as any).available,false);
      await sleep(50);assert.ok(closed>before,'timed-out socket must close');
      console.log(JSON.stringify({platform:'ts',mode:scenario,seconds,stage:(result.body as any).error_stage,kind:(result.body as any).error_kind,socketClosed:true}));
    }
    mode='invalid';const start=performance.now();
    await assert.rejects(sourceRequest('status'),(e:unknown)=>e instanceof SourceRequestError && e.kind==='invalid_response');
    assert.ok(performance.now()-start<1000);
  }finally {
    if(original===undefined)delete process.env.WECHAT_RADAR_SOURCE_URL;else process.env.WECHAT_RADAR_SOURCE_URL=original;
    for(const timer of timers)clearTimeout(timer);server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});
