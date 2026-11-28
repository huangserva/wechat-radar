import {test} from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {listRadarTopics,radarTopicDetail,radarFindings,radarLinks} from './radar-analysis-source';

test('configured Pi results preserve identity, Unicode evidence and negative topic ids',()=>{
 const folder=mkdtempSync(join(tmpdir(),'radar-results-'));const previous=process.env.WECHAT_RADAR_ANALYSIS_DIR;
 process.env.WECHAT_RADAR_ANALYSIS_DIR=folder;
 try{
  const d=new Database(join(folder,'assistant.db'));
  d.exec('CREATE TABLE radar_topics(id INTEGER PRIMARY KEY,date TEXT,title TEXT,summary TEXT,message_count INTEGER,group_count INTEGER,evidence TEXT)');
  const evidence=[{document_id:'a'.repeat(32),hash:'b'.repeat(64),start:3,end:7,text:'你好😀！',modified:'2026-10-06T01:00:00Z',chatroom_id:'g@chatroom',local_id:5,sender:'张',url:'http://127.0.0.1:8766/knowledge.html?document='+ 'a'.repeat(32)}];
  d.prepare('INSERT INTO radar_topics VALUES(?,?,?,?,?,?,?)').run(-42,'2026-10-06','具体事件','消息片段',1,1,JSON.stringify(evidence));d.close();
  assert.equal(listRadarTopics('2026-10-06')[0].id,-42);
  assert.equal(radarTopicDetail(-42)?.messages[0].content,'你好😀！');
  assert.equal(radarTopicDetail(-42)?.messages[0].local_id,5);
  assert.equal(radarTopicDetail(-99),null);
  assert.deepEqual(listRadarTopics('2026-10-05'),[]);
 }finally{if(previous===undefined)delete process.env.WECHAT_RADAR_ANALYSIS_DIR;else process.env.WECHAT_RADAR_ANALYSIS_DIR=previous;rmSync(folder,{recursive:true,force:true});}
});
test('missing analysis source stays unavailable instead of a fabricated empty analysis',()=>{
 const previous=process.env.WECHAT_RADAR_ANALYSIS_DIR;process.env.WECHAT_RADAR_ANALYSIS_DIR=join(tmpdir(),'no-radar-'+Date.now());
 try{assert.equal(radarFindings('',0).available,false);assert.deepEqual(listRadarTopics('2026-10-06'),[]);}finally{if(previous===undefined)delete process.env.WECHAT_RADAR_ANALYSIS_DIR;else process.env.WECHAT_RADAR_ANALYSIS_DIR=previous;}
});

test('link source retains exact evidence and never rewrites the projection',()=>{
 const folder=mkdtempSync(join(tmpdir(),'radar-links-'));const previous=process.env.WECHAT_RADAR_ANALYSIS_DIR;process.env.WECHAT_RADAR_ANALYSIS_DIR=folder;
 try{
  const d=new Database(join(folder,'assistant.db'));
  d.exec('CREATE TABLE radar_links(document_id TEXT,url TEXT,date TEXT,title TEXT,chatroom_id TEXT,chat_name TEXT,sender TEXT,local_id INTEGER,modified TEXT,hash TEXT,start INTEGER,end INTEGER,text TEXT,source_url TEXT)');
  const raw='https://example.org/a?x=1&amp;y=2';
  d.prepare('INSERT INTO radar_links VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('a','https://example.org/a?x=1&y=2','2026-10-06','分享标题','g@chatroom','群','发言人',1,'2026-10-06T01:00:00Z','h',3,3+raw.length,raw,'http://127.0.0.1:8766/knowledge.html?document=a');d.close();
  const result=radarLinks('2026-10-06');assert.equal(result.available,true);assert.equal(result.items[0].text,raw);assert.equal(result.items[0].title,'分享标题');assert.equal(result.items[0].hash,'h');assert.equal(radarLinks('2026-10-05').items.length,0);
 }finally{if(previous===undefined)delete process.env.WECHAT_RADAR_ANALYSIS_DIR;else process.env.WECHAT_RADAR_ANALYSIS_DIR=previous;rmSync(folder,{recursive:true,force:true});}
});
