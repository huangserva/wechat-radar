import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import pLimit from 'p-limit';

test('existing topic builder saves private-chat members without group assumptions',async()=>{
 const root=mkdtempSync(join(tmpdir(),'radar-private-topic-'));
 process.env.WECHAT_RADAR_DATA_DIR=root;
 const {db}=await import('./db');const {bulkInsertMessages}=await import('./messages-store');
 const date='2026-11-10',chat='private-topic-fixture';
 const messages=Array.from({length:4},(_,i)=>({local_id:i+1,sender:'验收测试',content:`第${i+1}次讨论：确认此次合作的交付安排、需求范围以及后续联络时间。`,time:date+' 12:00:00',timestamp:Math.floor(new Date(2026,10,10,12).getTime()/1000)+i,type:'文本'}));
 bulkInsertMessages(chat,messages);
 const exports:any={};const topic={title:'私聊合作交付安排确认',summary:'测试话题',message_ids:messages.map(m=>chat+'#'+m.local_id)};
 const modules:Record<string,unknown>={
  './radar-analysis-source':{},'p-limit':{default:pLimit},'./db':{db},
  './wx':{wxSessions:async()=>[{username:chat,chat:'私聊测试',is_group:false}]},
  './openai-response-format':{openaiResponseFormat:()=>({type:'json_object'})},
  './model-selection':{getSelectedModel:()=> 'synthetic'},
 };
 let modelCalls=0;
 const code=ts.transpileModule(readFileSync('lib/topics.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{exports,require:(id:string)=>{if(!(id in modules))throw Error(id);return modules[id];},
  process:{env:{WECHAT_RADAR_TOPIC_BASE_URL:'http://fixture.invalid',WECHAT_RADAR_TOPIC_RETRIES:'0'}},console,setTimeout,clearTimeout,AbortController,
  fetch:async()=>{modelCalls++;return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({topics:[topic]})}}]}),{status:200});}});
 try{
  const result=await exports.buildTopicsForDate(date);
  assert.equal(result.topics,1);assert.equal(result.messages,4);assert.ok(modelCalls>=1);
  assert.equal((db().prepare('SELECT group_count FROM topics WHERE date=?').get(date) as {group_count:number}).group_count,1);
  const stored=db().prepare('SELECT chatroom_id,local_id FROM topic_messages ORDER BY local_id').all() as {chatroom_id:string;local_id:number}[];
  assert.deepEqual(stored,messages.map(m=>({chatroom_id:chat,local_id:m.local_id})));
 }finally{db().close();rmSync(root,{recursive:true,force:true});}
});
