'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';

type SourceStatus={ok:boolean;url:string;knowledge:{available:boolean;total:number|null;dossiers:number|null;sources:Array<{id:string;name:string;count:number;status:string}>};events:{available:boolean;counts:Record<string,number>|null};legacy:{available:boolean;inventory:Array<{table:string;product:string;panel:string;rows:number;latest_date:string|null}>};profile:{available:boolean;conclusions:number|null};analysis?:{available:boolean;status:{analyzed_versions:number;since:string;updated_at:string}|null};error?:string};
export default function SourcesPage() {
  const [data,setData]=useState<SourceStatus|null>(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
  useEffect(()=>{const c=new AbortController();fetch('/api/workbench/sources',{cache:'no-store',signal:c.signal}).then(async r=>{const v=await r.json();if(!r.ok||!v.ok)throw new Error(v.error||'无法读取');if(!c.signal.aborted){setData(v);setError('');}}).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();},[refresh]);
  const products=data?[
    {name:'知识库与主题资料夹',available:data.knowledge.available,detail:`${data.knowledge.total??'未知'} 份资料 · ${data.knowledge.dossiers??'未知'} 个资料夹`,url:'/knowledge'},
    {name:'事项、行动与日程',available:data.events.available,detail:`${data.events.counts?.all??'未知'} 件已登记事项；原有核对状态保留`,url:'/commitments'},
    {name:'事项更新回看',available:data.events.available,detail:'依据事项最后更新时间；不冒充完整历史或 AI 复盘',url:'/reviews'},
    {name:'人物画像',available:data.profile.available,detail:data.profile.available?`${data.profile.conclusions} 条有依据的画像推断`:'尚无独立画像分析结果；不会由普通线索自动推断',url:'/profile'},
    {name:'Pi 雷达后台分析',available:!!data.analysis?.available,detail:data.analysis?.status?`已检查 ${data.analysis.status.analyzed_versions} 个消息版本 · 起点 ${data.analysis.status.since}`:'尚未产生运行回执',url:'/analysis'},
    {name:'雷达兼容分析产物',available:data.legacy.available,detail:'热点、人物关联、摘要等需要各自分析表；库可读也不代表每张表已有结果',url:'/people'},
  ]:[];
  return <div className="flex h-screen"><Sidebar/><main className="min-w-0 flex-1 overflow-y-auto p-5 space-y-5"><div className="flex items-center justify-between"><h1 className="text-lg font-semibold">数据接入</h1><button className="control-surface rounded px-3 py-2" onClick={()=>{setData(null);setError('');setRefresh(n=>n+1);}}>刷新接入状态</button></div>
    <p className="text-sm text-[var(--text-3)]">工作台保存资料和事项，微信雷达读取同一份结果。此页只检查本机数据，刷新不会运行模型或新增定时任务。</p>
    {error?<p role="alert">{error}</p>:!data?<p>正在核对来源…</p>:<>
      <table className="w-full text-left text-sm"><thead><tr><th className="p-3">功能</th><th className="p-3">实际状态</th><th className="p-3">范围与依据</th></tr></thead><tbody>{products.map(p=><tr key={p.name} className="border-t border-[var(--border-soft)]"><td className="p-3"><a href={p.url} className="underline">{p.name} ↗</a></td><td className="p-3">{p.available?'来源可读':'结果缺失或无法读取'}</td><td className="p-3">{p.detail}</td></tr>)}</tbody></table>
      <section className="card p-4"><h2 className="font-semibold">工作台采集来源</h2><p className="my-2 text-sm">来源有索引不代表全部消息已分析。采集范围、同步设置与异常请在 <a className="underline" href={data.url+'/knowledge.html'} target="_blank" rel="noreferrer">工作台来源管理 ↗</a> 核对。</p><div className="grid gap-3 md:grid-cols-2">{data.knowledge.sources.map(s=><p key={s.id} className="text-sm">{s.name} · {s.status} · 索引 {s.count.toLocaleString()} 份</p>)}</div></section>
      <section className="card p-4"><h2 className="font-semibold">后台分析表覆盖</h2>{data.legacy.available?<table className="mt-3 w-full text-left text-sm"><thead><tr><th>产物</th><th>记录数</th><th>最新日期</th></tr></thead><tbody>{data.legacy.inventory.map(t=><tr key={t.table}><td>{t.product}</td><td>{t.rows}</td><td>{t.latest_date||'未知'}</td></tr>)}</tbody></table>:<p className="mt-2 text-sm">分析库尚未接入。工作台共享资料与事项仍可使用；画像、提及热度等独立产物暂缺。</p>}</section>
    </>}
  </main></div>;
}
