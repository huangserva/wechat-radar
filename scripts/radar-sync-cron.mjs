#!/usr/bin/env node
// Calls the same SSE rescan endpoint as the UI; never opens either database.
import {openSync, closeSync, writeFileSync, readFileSync, unlinkSync, mkdirSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {homedir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';

function calendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error('日期必须为YYYY-MM-DD');
  const [y,m,d] = value.split('-').map(Number);
  const date = new Date(y,m-1,d);
  if (date.getFullYear()!==y || date.getMonth()!==m-1 || date.getDate()!==d) throw Error('日期不存在');
  return date;
}
function ymd(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
export function options(argv, env=process.env, now=new Date()) {
  const args = new Map();
  for(let i=0;i<argv.length;i+=2) {
    const key=argv[i];
    if(!['--days','--since','--until','--url','--lock','--timeout'].includes(key) || !argv[i+1] || args.has(key)) throw Error(`参数无效：${key}`);
    args.set(key,argv[i+1]);
  }
  const days=Number(args.get('--days') ?? env.WECHAT_RADAR_SYNC_DAYS ?? 3);
  if(!Number.isInteger(days) || days<1 || days>3660) throw Error('同步天数须为1到3660的整数');
  if(args.has('--since')!==args.has('--until')) throw Error('--since和--until必须同时提供');
  const start=new Date(now);start.setDate(start.getDate()-days+1);
  const since=args.get('--since') ?? ymd(start), until=args.get('--until') ?? ymd(now);
  if(calendarDate(since)>calendarDate(until)) throw Error('开始日期不能晚于结束日期');
  const url=new URL(args.get('--url') ?? env.WECHAT_RADAR_SYNC_URL ?? 'http://127.0.0.1:3000/api/rescan');
  if(url.protocol!=='http:' || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.pathname!=='/api/rescan' || url.username || url.password || url.search || url.hash) throw Error('同步只允许本机HTTP /api/rescan');
  const timeout=Number(args.get('--timeout') ?? env.WECHAT_RADAR_SYNC_TIMEOUT ?? 1800);
  if(!Number.isInteger(timeout) || timeout<1 || timeout>7200) throw Error('超时须为1到7200秒');
  const lock=resolve(args.get('--lock') ?? env.WECHAT_RADAR_SYNC_LOCK ?? join(homedir(),'Library/Application Support/WeChatRadar/radar-sync.lock'));
  return {url:url.href,since,until,timeout,lock};
}

export async function main(argv=process.argv.slice(2)) {
  const config=options(argv);
  mkdirSync(dirname(config.lock),{recursive:true,mode:0o700});
  const token=JSON.stringify({pid:process.pid,token:randomUUID()});
  let fd;
  try {fd=openSync(config.lock,'wx',0o600);} catch(error) {
    if(error.code==='EEXIST') throw Error('已有同步实例或遗留锁；未发送请求，请先核对锁文件中的PID');
    throw error;
  }
  let child;
  let stopped=false;
  const stop=()=>{stopped=true;child?.kill('SIGTERM');};
  try {
    writeFileSync(fd,token);closeSync(fd);fd=undefined;
    process.on('SIGTERM',stop);process.on('SIGINT',stop);
    console.log(`[radar-sync] ${config.since} .. ${config.until}`);
    // Explicitly disable upstream decryption and topic model calls. Inclusion of
    // private sessions follows server config (default true), including opt-out.
    const body=JSON.stringify({since:config.since,until:config.until,decrypt:false,topics:false});
    child=spawn('/usr/bin/curl',['--silent','--show-error','--fail-with-body','--no-buffer',
      '--max-time',String(config.timeout),'--connect-timeout','10',
      '-H','Content-Type: application/json','--data',body,config.url],{stdio:['ignore','pipe','pipe']});
    let buffer='',finished,streamError,stderr='',seenStart=false;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-4000);});
    child.stdout.on('data',chunk=>{
      buffer+=chunk;
      if(buffer.length>1024*1024){streamError='响应事件过大';child.kill('SIGTERM');return;}
      let boundary;
      while((boundary=buffer.indexOf('\n\n'))>=0){
        const event=buffer.slice(0,boundary);buffer=buffer.slice(boundary+2);
        const payload=event.split('\n').filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
        if(!payload)continue;
        try {
          const data=JSON.parse(payload);
          if(data.type==='start')seenStart=true;
          if(data.type==='error'){streamError=data.error || '同步事件错误';}
          if(data.type==='finished')finished=data;
        }catch {streamError='同步响应不是有效JSON事件';}
      }
    });
    const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
    if(stopped) throw Error('同步收到停止信号');
    if(code!==0) throw Error(`curl退出${code}：${stderr.trim()}`);
    if(streamError) throw Error(String(streamError));
    if(!seenStart || !finished || !Number.isInteger(finished.failed) || finished.failed!==0) throw Error(`同步未完整成功：${JSON.stringify(finished ?? {})}`);
    console.log(`[radar-sync] 完成 ${JSON.stringify(finished)}`);
    return finished;
  } finally {
    if(fd!==undefined)closeSync(fd);
    process.off('SIGTERM',stop);process.off('SIGINT',stop);
    // A replaced lock belongs to somebody else and must never be removed.
    try {if(readFileSync(config.lock,'utf8')===token)unlinkSync(config.lock);} catch(error){if(error.code!=='ENOENT')throw error;}
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error=>{console.error(`[radar-sync] ${error.message}`);process.exitCode=1;});
}
