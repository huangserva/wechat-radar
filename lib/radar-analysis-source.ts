/** Read-only Pi Radar products. Evidence keeps immutable workbench versions. */
import Database from 'better-sqlite3';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig } from './config';
import type { TopicListItem, TopicDetail } from './topics';

type Evidence={document_id:string;hash:string;start:number;end:number;text:string;modified:string;day:string;chatroom_id:string;chat_name?:string;local_id:number;sender:string;url:string;is_self:boolean};
function read<T>(fallback:T, fn:(db:Database.Database)=>T):T {
  const path=join(process.env.WECHAT_RADAR_ANALYSIS_DIR || readConfig().wechatAssistantDir,'assistant.db');
  if(!existsSync(path))return fallback;
  let d:Database.Database|undefined;
  try {d=new Database(path,{readonly:true,fileMustExist:true});d.pragma('query_only = ON');return fn(d);}
  catch{return fallback;}finally{d?.close();}
}
export function listRadarTopics(date:string):TopicListItem[] {
  return read([],d=>d.prepare('SELECT id,date,title,summary,message_count,group_count FROM radar_topics WHERE date=? ORDER BY message_count DESC').all(date) as TopicListItem[]);
}
export function radarTopicDetail(id:number):TopicDetail|null {
  return read(null,d=>{
    const r=d.prepare('SELECT * FROM radar_topics WHERE id=?').get(id) as (TopicListItem&{evidence:string})|undefined;
    if(!r)return null;
    const {evidence,...topic}=r;
    const items=JSON.parse(evidence) as Evidence[];
    return {...topic,messages:items.map(e=>({chatroom_id:e.chatroom_id,chat_name:e.chat_name||e.chatroom_id,local_id:e.local_id,sender:e.sender,content:e.text,time:e.modified,timestamp:Date.parse(e.modified)/1000,type:'引用片段',score:1,source_url:e.url,document_id:e.document_id,hash:e.hash,start:e.start,end:e.end}))};
  });
}
export function radarAnalysisStatus() {
  let status:Record<string,unknown>|null=null;
  let model_status:Record<string,unknown>|null=null;
  try {status=JSON.parse(readFileSync(join(process.env.WECHAT_RADAR_ANALYSIS_DIR || readConfig().wechatAssistantDir,'analysis-status.json'),'utf8'));}catch{}
  try {model_status=JSON.parse(readFileSync(join(process.env.WECHAT_RADAR_ANALYSIS_DIR || readConfig().wechatAssistantDir,'model-status.json'),'utf8'));}catch{}
  return {available:status!==null,status,model_status,errors:read([],d=>d.prepare('SELECT at,error FROM failures ORDER BY at DESC LIMIT 5').all())};
}
export function radarFindings(kind:string,offset:number) {
  return read({available:false,total:0,items:[] as unknown[]},d=>{
    const where=kind?' WHERE kind=?':'';const args=kind?[kind]:[];
    const total=(d.prepare('SELECT COUNT(*) AS n FROM findings'+where).get(...args) as {n:number}).n;
    const items=(d.prepare('SELECT id,kind,title,summary,category,tags,evidence,model,created_at FROM findings'+where+' ORDER BY created_at DESC,id LIMIT 30 OFFSET ?').all(...args,offset) as Array<Record<string,unknown>>)
      .map(r=>({...r,tags:JSON.parse(String(r.tags)),evidence:JSON.parse(String(r.evidence))}));
    return {available:true,total,items};
  });
}

export function allRadarTopicRows():TopicListItem[]{return read([],d=>d.prepare('SELECT id,date,title,summary,message_count,group_count FROM radar_topics ORDER BY date').all() as TopicListItem[]);}

export type RadarLink={document_id:string;url:string;date:string;title:string;chatroom_id:string;chat_name:string;sender:string;local_id:number;modified:string;hash:string;start:number;end:number;text:string;source_url:string};
export function radarLinks(date:string):{available:boolean;items:RadarLink[]} {
 return read<{available:boolean;items:RadarLink[]}>({available:false,items:[]},d=>({available:true,items:d.prepare('SELECT * FROM radar_links WHERE date=? ORDER BY modified DESC,document_id').all(date) as RadarLink[]}));
}
