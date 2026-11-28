import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtempSync,existsSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {options} from './radar-sync-cron.mjs';

function launch(url,lock,args=[]) {
 const child=spawn(process.execPath,[resolve('scripts/radar-sync-cron.mjs'),'--url',url,'--lock',lock,...args],{stdio:['ignore','pipe','pipe']});
 let out='';child.stdout.on('data',s=>out+=s);child.stderr.on('data',s=>out+=s);
 const done=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',code=>resolve({code,out}));});
 return {child,done};
}
async function fixture(fn) {
 const root=mkdtempSync(join(tmpdir(),'radar-cron-test-'));
 const server=createServer(fn);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {root,lock:join(root,'sync.lock'),url:`http://127.0.0.1:${server.address().port}/api/rescan`,
  close:async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));rmSync(root,{recursive:true,force:true});}};
}
function finish(res,extra='') {res.writeHead(200,{'Content-Type':'text/event-stream'});res.end(`data: {"type":"start"}\n\n${extra}data: {"type":"finished","ok":2,"failed":0,"messages":4}\n\n`);}

test('defaults are three local calendar days, including leap day',()=>{
 const cfg=options([],{},new Date(2028,2,1,12));assert.equal(cfg.since,'2028-02-28');assert.equal(cfg.until,'2028-03-01');
 assert.equal(options(['--days','1'],{},new Date(2026,10,12)).since,'2026-11-12');
 assert.equal(options(['--since','2026-10-06','--until','2026-11-12']).since,'2026-10-06');
 for(const args of [['--days','0'],['--days','NaN'],['--since','2026-10-06'],['--since','2026-02-30','--until','2026-03-01'],['--url','https://example.com/api/rescan'],['--url','http://127.0.0.1:3000/api/source'],['--timeout','0']])assert.throws(()=>options(args));
});

test('cron sends the rescan window with no decrypt/topic work and removes its lock',async()=>{
 let payload;
 const f=await fixture(async(req,res)=>{let body='';for await(const c of req)body+=c;payload=JSON.parse(body);finish(res);});
 try{
  const result=await launch(f.url,f.lock,['--since','2026-10-06','--until','2026-11-12']).done;
  assert.equal(result.code,0,result.out);assert.deepEqual(payload,{since:'2026-10-06',until:'2026-11-12',decrypt:false,topics:false});assert.equal(existsSync(f.lock),false);
 }finally{await f.close();}
});

test('second process fails immediately without sending a second write request',async()=>{
 let firstReceived;const received=new Promise(resolve=>firstReceived=resolve);let release;
 const hold=new Promise(resolve=>release=resolve);let requests=0;
 const f=await fixture(async(req,res)=>{requests++;firstReceived();await hold;finish(res);});
 try{
  const first=launch(f.url,f.lock);await received;
  const second=await Promise.race([launch(f.url,f.lock).done,new Promise((_,reject)=>setTimeout(()=>reject(Error('second instance did not fail promptly')),1500))]);
  assert.equal(second.code,1);assert.match(second.out,/已有同步实例/);assert.equal(requests,1);
  release();assert.equal((await first.done).code,0);assert.equal(existsSync(f.lock),false);
 }finally{release();await f.close();}
});

for(const [name,respond] of [
 ['HTTP failure',res=>{res.writeHead(503);res.end('unavailable');}],
 ['stream error',res=>finish(res,'data: {"type":"error","error":"synthetic failure"}\n\n')],
 ['missing final receipt',res=>res.end('data: {"type":"start"}\n\n')],
 ['partial sync',res=>res.end('data: {"type":"start"}\n\ndata: {"type":"finished","failed":1}\n\n')],
 ['invalid event JSON',res=>finish(res,'data: broken\n\n')],
 ['missing start',res=>res.end('data: {"type":"finished","failed":0}\n\n')],
]) test(`${name} returns nonzero and releases the lock`,async()=>{
 const f=await fixture((req,res)=>respond(res));
 try{const result=await launch(f.url,f.lock).done;assert.equal(result.code,1,result.out);assert.equal(existsSync(f.lock),false);}finally{await f.close();}
});

test('SIGTERM stops request and releases owned lock',async()=>{
 let received;const ready=new Promise(resolve=>received=resolve);
 const f=await fixture(()=>received());
 try{const first=launch(f.url,f.lock);await ready;first.child.kill('SIGTERM');const result=await first.done;assert.equal(result.code,1);assert.match(result.out,/停止信号/);assert.equal(existsSync(f.lock),false);}finally{await f.close();}
});

test('a replaced lock is never removed',async()=>{
 const f=await fixture((req,res)=>{writeFileSync(f.lock,'another owner');finish(res);});
 try{assert.equal((await launch(f.url,f.lock).done).code,0);assert.equal(readFileSync(f.lock,'utf8'),'another owner');}finally{await f.close();}
});
