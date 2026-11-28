import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync, readFileSync, rmSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import Database from 'better-sqlite3';

test('private rescan uses real collector, message store and daily aggregation', async t=>{
  const root=mkdtempSync(join(tmpdir(),'radar-private-test-'));
  process.env.WECHAT_RADAR_DATA_DIR=join(root,'radar');
  process.env.WECHAT_RADAR_COLLECTOR_DB=join(root,'collector.db');
  process.env.WECHAT_RADAR_DECRYPTED_DIR=join(root,'no-raw');
  process.env.WECHAT_RADAR_DATA_SOURCE='db';
  delete process.env.WECHAT_RADAR_RESCAN_INCLUDE_PRIVATE;
  mkdirSync(process.env.WECHAT_RADAR_DATA_DIR,{recursive:true});
  const source=new Database(process.env.WECHAT_RADAR_COLLECTOR_DB);
  source.exec('CREATE TABLE messages(id INTEGER PRIMARY KEY,chatroom_id TEXT,sender TEXT,content TEXT,msg_time INTEGER,local_id TEXT,msg_type INTEGER);CREATE TABLE watched_chats(chatroom_id TEXT PRIMARY KEY,chatroom_name TEXT)');
  const insert=source.prepare('INSERT INTO messages(chatroom_id,sender,content,msg_time,local_id,msg_type)VALUES(?,?,?,?,?,?)');
  const stamp=Math.floor(new Date(2026,10,10,12).getTime()/1000);
  const payloads=['','超长正文'.repeat(25000),'🙂中文\n第二行\n保留换行'];
  for(const [index,chat] of ['private_user_a','wxid_synthetic_test_b','unnamed-private'].entries()) {
    payloads.forEach((content,i)=>insert.run(chat,'测试发送人',content,stamp-index*10-i,String(i+1),1));
  }
  source.prepare('INSERT INTO watched_chats VALUES(?,?)').run('private_user_a','测试好友A');
  source.prepare('INSERT INTO watched_chats VALUES(?,?)').run('wxid_synthetic_test_b','测试好友B');
  // More than 500 active sessions: mixed private and group, all same day.
  for(let i=0;i<510;i++)insert.run(i%2?`private-${i}`:`group-${i}@chatroom`,'sender','message',stamp-100-i,'1',1);
  const wx=await import('./wx');
  const cfg=await import('./config');
  const stats=await import('./stats-aggregator');
  const range=await import('./range');
  const database=await import('./db');
  const cache=await import('./cache');
  const calls:any[]=[];
  let topics=0;
  const exports:any={};
  const modules:Record<string,unknown>={
    '@/lib/wx':wx,'@/lib/config':cfg,'@/lib/range':range,'@/lib/cache':cache,
    '@/lib/stats-aggregator':{...stats,syncFullHistory:async(args:any)=>{calls.push(args);return stats.syncFullHistory(args);}},
    '@/lib/topics':{buildTopicsForDate:async()=>{topics++;return {topics:0,messages:0};}},
    '@/lib/decrypt':{refreshDecrypt:()=>{throw Error('unexpected decryption');},wecomSync:()=>{throw Error('unexpected wecom sync');}},
  };
  // Transpile the actual route, replacing only its import wiring. No copy of
  // target selection or aggregation is implemented in this test.
  const filename=process.env.RADAR_RESCAN_ROUTE_PATH || resolve('app/api/rescan/route.ts');
  const js=ts.transpileModule(readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(js,{exports,require:(id:string)=>{if(!(id in modules))throw Error(`unexpected import ${id}`);return modules[id];},process,console,TextEncoder,ReadableStream,Response});
  async function scan(){
    const request=new Request('http://127.0.0.1/api/rescan',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({since:'2026-11-10',until:'2026-11-10',topics:false,decrypt:false})});
    const response=await exports.POST(request);
    const events=(await response.text()).trim().split('\n\n').map((s:string)=>JSON.parse(s.slice(6)));
    assert.equal(events.at(-1).type,'finished');assert.equal(events.at(-1).failed,0);
    return events;
  }
  try{
    await t.test('private chats, unnamed fallback and source text are all retained',async()=>{
      await scan();
      const targets=calls.at(-1).targets;
      for(const id of ['private_user_a','wxid_synthetic_test_b','unnamed-private']){
        const target=targets.find((s:any)=>s.chatroomId===id);assert.ok(target,`${id} must be a rescan target`);assert.equal(target.is_group,false);
        assert.equal(target.display,id==='unnamed-private'?id:id==='private_user_a'?'测试好友A':'测试好友B');
        const rows=database.db().prepare('SELECT content FROM messages WHERE chatroom_id=? ORDER BY local_id').all(id) as {content:string}[];
        assert.deepEqual(rows.map(r=>r.content),payloads);
        assert.equal((source.prepare('SELECT COUNT(*) AS n FROM messages WHERE chatroom_id=?').get(id) as {n:number}).n,rows.length);
        assert.equal((database.db().prepare('SELECT SUM(total) AS n FROM daily_stats WHERE chatroom_id=?').get(id) as {n:number}).n,3);
        assert.equal((database.db().prepare('SELECT status FROM sync_state WHERE chatroom_id=?').get(id) as {status:string}).status,'ok');
      }
      assert.equal(cfg.readConfig().rescanIncludePrivate,true);
      assert.equal(topics,0,'cron sync must not invoke topic models');
    });
    await t.test('session cap is 500 most recently active sessions across both kinds',async()=>{
      const all=await wx.wxSessions(1000),limited=await wx.wxSessions(500);
      assert.equal(all.length,513);assert.equal(calls.at(-1).targets.length,500);
      assert.deepEqual(limited,all.slice(0,500));
      assert.ok(limited.some(s=>s.is_group));assert.ok(limited.some(s=>!s.is_group));
      assert.ok(!limited.some(s=>s.username==='private-509'));
    });
    await t.test('idempotent message count and every daily_stats value after second scan',async()=>{
      const total=(database.db().prepare('SELECT COUNT(*) AS n FROM messages').get() as {n:number}).n;
      const before=database.db().prepare('SELECT chatroom_id,date,total,top_senders,by_hour FROM daily_stats ORDER BY chatroom_id,date').all();
      const events=await scan();
      assert.equal(events.at(-1).messages,0);
      assert.equal((database.db().prepare('SELECT COUNT(*) AS n FROM messages').get() as {n:number}).n,total);
      assert.deepEqual(database.db().prepare('SELECT chatroom_id,date,total,top_senders,by_hour FROM daily_stats ORDER BY chatroom_id,date').all(),before);
    });
    await t.test('explicit false preserves all legacy target fields and group-only behavior',async()=>{
      cfg.writeConfig({rescanIncludePrivate:false});
      assert.equal(cfg.readConfig().rescanIncludePrivate,false);
      await scan();
      const expected=(await wx.wxSessions(500)).filter(s=>s.is_group).map(s=>({chatroomId:s.username,display:s.chat}));
      const actual=calls.at(-1).targets;
      assert.ok(actual.every((s:any)=>s.chatroomId.endsWith('@chatroom')));
      assert.deepEqual(actual.map(({chatroomId,display}:any)=>({chatroomId,display})),expected);
    });
  }finally{source.close();cache.cache.close();database.db().close();rmSync(root,{recursive:true,force:true});}
});
