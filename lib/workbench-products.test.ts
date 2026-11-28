import assert from 'node:assert/strict';
import test from 'node:test';
import { loadWorkbenchKnowledge, loadWorkbenchEvents, loadWorkbenchReview, loadWorkbenchSourceStatus } from './workbench-products';

const id='a'.repeat(32),hash='b'.repeat(64),eventId='c'.repeat(32);
const doc={id,hash,title:'合成资料',source:'wechat',kind:'wechat',modified:'2026-10-05T00:00:00Z',excerpt:'甲😀乙',excerpt_start:9,tags:['技术']};
const meta={total:1,syncing:false,sources:[{id:'wechat',name:'本机微信',kind:'wechat',status:'partial',count:1,synced_at:null,password:'synthetic-secret',path:'/synthetic/private'}],dossiers:[]};
const sampleEvent={id:eventId,title:'合成事项',summary:'仍待核对',priority:'normal',needs_confirmation:true,updated_at:'2026-10-05T17:00:00Z',
  actions:[{id:'d'.repeat(32),summary:'核对需求',owner:'本人',owner_is_self:true,due_at:'',status:'needs_confirmation',evidence_ids:['e'.repeat(32)]}],
  evidence:[{id:'e'.repeat(32),document_id:id,hash,title:'合成原文',kind:'wechat',start:9,end:12,modified:'2026-10-05T00:00:00Z',state:'stale'}]};
function fake(overrides:Record<string,unknown>={}) {
  const calls:Array<{url:string;options?:RequestInit}>=[];
  const fetcher:typeof fetch=async(input,options)=>{const url=String(input),p=new URL(url);calls.push({url,options});
    if(overrides[p.pathname] instanceof Error)throw overrides[p.pathname];
    const body=overrides[p.pathname]??(p.pathname==='/api/knowledge/search'?{results:[doc],total:1,offset:0,next_offset:null}:p.pathname==='/api/knowledge'?meta:{events:[sampleEvent],counts:{all:1,mine:0,confirm:1,calendar:0}});
    return Response.json(body);
  };return {fetcher,calls};
}
test('knowledge shares fingerprints and Unicode citation offsets, strips private source config',async()=>{
  const f=fake(),d=await loadWorkbenchKnowledge(new URLSearchParams({q:'资料',kind:'wechat',offset:'30'}),f.fetcher);
  assert.equal(d.available,true);assert.equal(d.items[0].id,id);
  const link=new URL(d.items[0].url);assert.equal(link.searchParams.get('hash'),hash);assert.equal(link.searchParams.get('end'),'12');
  assert.equal(JSON.stringify(d).includes('synthetic-secret'),false);assert.equal(JSON.stringify(d).includes('/synthetic/private'),false);
  const request=new URL(f.calls[0].url);assert.equal(request.searchParams.get('kind'),'wechat');assert.equal(request.searchParams.get('offset'),'30');
  for(const c of f.calls){assert.equal(new URL(c.url).origin,'http://127.0.0.1:8766');assert.equal(c.options?.method,'GET');assert.equal(c.options?.redirect,'error');}
});
test('knowledge empty success, metadata failure and primary failure are distinct',async()=>{
  const empty=await loadWorkbenchKnowledge(new URLSearchParams(),fake({'/api/knowledge/search':{results:[],total:0,offset:0,next_offset:null}}).fetcher);
  assert.equal(empty.available,true);assert.equal(empty.total,0);
  const partial=await loadWorkbenchKnowledge(new URLSearchParams(),fake({'/api/knowledge':new Error('offline')}).fetcher);
  assert.equal(partial.available,true);assert.match(partial.warning!,/状态/);
  const failed=await loadWorkbenchKnowledge(new URLSearchParams(),fake({'/api/knowledge/search':new Error('offline')}).fetcher);
  assert.equal(failed.available,false);assert.match(failed.error!,/无法连接/);
});
test('events retain pending acceptance and unknown date, preserve stale original evidence',async()=>{
  const f=fake(),d=await loadWorkbenchEvents(new URLSearchParams({view:'confirm'}),f.fetcher);
  assert.equal(d.available,true);assert.equal(d.items[0].needs_confirmation,true);
  assert.equal(d.items[0].actions[0].status,'needs_confirmation');assert.equal(d.items[0].actions[0].due_at,'');
  assert.equal(d.items[0].evidence[0].state,'stale');assert.equal(new URL(d.items[0].evidence[0].url).searchParams.get('hash'),hash);
  assert.equal(d.counts.mine,0);assert.equal(new URL(f.calls[0].url).searchParams.get('view'),'confirm');
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].options?.method,'GET');
});
test('event read failures and incomplete coverage cannot become empty full success',async()=>{
  const d=await loadWorkbenchEvents(new URLSearchParams(),fake({'/api/events':{events:[sampleEvent],counts:{all:102}}}).fetcher);
  assert.equal(d.truncated,true);assert.equal(d.scanned,1);
  const f=await loadWorkbenchEvents(new URLSearchParams(),fake({'/api/events':new Error('offline')}).fetcher);assert.equal(f.available,false);
});
test('review uses Shanghai day and last-update coverage without inventing historic revisions',async()=>{
  const f=fake(),d=await loadWorkbenchReview(new URLSearchParams({since:'2026-10-06',until:'2026-10-06'}),f.fetcher);
  assert.equal(d.items.length,1);assert.match(d.scope,/最后更新时间/);
  const prior=await loadWorkbenchReview(new URLSearchParams({since:'2026-10-05',until:'2026-10-05'}),f.fetcher);assert.equal(prior.items.length,0);
});
test('unsafe documents, invalid filters, remote origins and invalid calendar dates are rejected',async()=>{
  const bad=await loadWorkbenchKnowledge(new URLSearchParams(),fake({'/api/knowledge/search':{results:[{...doc,id:'javascript:bad'}],total:1,offset:0,next_offset:null}}).fetcher);assert.equal(bad.available,false);
  const f=fake();
  for(const p of [{offset:'-1'},{offset:'100001'},{kind:'bad'},{source:'../secrets'},{q:'a'.repeat(201)}] as Array<Record<string,string>>)await assert.rejects(loadWorkbenchKnowledge(new URLSearchParams(p),f.fetcher));
  await assert.rejects(loadWorkbenchEvents(new URLSearchParams({view:'bad'}),f.fetcher));
  await assert.rejects(loadWorkbenchReview(new URLSearchParams({since:'2026-02-30',until:'2026-03-01'}),f.fetcher));
  await assert.rejects(loadWorkbenchKnowledge(new URLSearchParams(),f.fetcher,'https://remote.example'));
  assert.equal(f.calls.length,0);
});
test('source readiness is checked independently and never copies connector config',async()=>{
  const s=await loadWorkbenchSourceStatus(fake({'/api/events':new Error('offline')}).fetcher);
  assert.equal(s.knowledge.available,true);assert.equal(s.events.available,false);assert.equal(s.events.counts,null);
  assert.equal(JSON.stringify(s).includes('synthetic-secret'),false);
});
