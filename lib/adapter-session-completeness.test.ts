import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import Database from 'better-sqlite3';

test('nonempty SessionTable does not hide a collector-only private chat',async()=>{
 const root=mkdtempSync(join(tmpdir(),'radar-missing-session-'));
 process.env.WECHAT_RADAR_DATA_DIR=join(root,'radar');
 process.env.WECHAT_RADAR_COLLECTOR_DB=join(root,'collector.db');
 process.env.WECHAT_RADAR_DECRYPTED_DIR=join(root,'decrypted');
 delete process.env.WECHAT_RADAR_RESCAN_INCLUDE_PRIVATE;
 mkdirSync(join(root,'decrypted/session'),{recursive:true});
 const session=new Database(join(root,'decrypted/session/session.db'));
 session.exec('CREATE TABLE SessionTable(username TEXT,unread_count INTEGER,summary TEXT,last_timestamp INTEGER,last_msg_type INTEGER,last_msg_sender TEXT,last_sender_display_name TEXT)');
 session.prepare('INSERT INTO SessionTable VALUES(?,3,?,100,1,?,?)').run('old@chatroom','old summary','sender','display');
 const source=new Database(process.env.WECHAT_RADAR_COLLECTOR_DB);
 source.exec('CREATE TABLE messages(id INTEGER PRIMARY KEY,chatroom_id TEXT,sender TEXT,content TEXT,msg_time INTEGER,local_id TEXT,msg_type INTEGER);CREATE TABLE watched_chats(chatroom_id TEXT PRIMARY KEY,chatroom_name TEXT)');
 source.prepare('INSERT INTO messages VALUES(1,?,?,?,?,?,1)').run('new-private','sender','新私聊🙂\n保留',200,'1');
 source.prepare('INSERT INTO watched_chats VALUES(?,?)').run('new-private','新私聊');
 const {wxSessions}=await import('./wechat-db-adapter');
 const {writeConfig}=await import('./config');
 try{
  const merged=await wxSessions(500);
  assert.equal(merged.length,2);
  assert.equal(merged[0].username,'new-private');assert.equal(merged[0].is_group,false);assert.equal(merged[0].chat,'新私聊');
  assert.equal(merged[1].unread,3);assert.equal(merged[1].summary,'old summary');
  writeConfig({rescanIncludePrivate:false});
  const legacy=await wxSessions(500);
  assert.equal(legacy.length,1);assert.deepEqual(legacy[0],merged[1]);
  writeConfig({rescanIncludePrivate:true});
  assert.equal((await wxSessions(1))[0].username,'new-private');
 }finally{source.close();session.close();rmSync(root,{recursive:true,force:true});}
});
