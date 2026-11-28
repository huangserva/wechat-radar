'use client';

import { useEffect, useState } from 'react';
import type { KnowledgeProduct, EventsProduct, EventItem } from '@/lib/workbench-products';

const kindNames: Record<string,string>={wechat:'微信记录',wechat_links:'微信分享链接',mail:'邮件',articles:'文案与作品',projects:'项目资料',notes:'笔记',github:'GitHub 动态'};
const statusNames: Record<string,string>={open:'待跟进',waiting:'等待回复',done:'已完成',cancelled:'已取消',needs_confirmation:'待确认'};
const sourceStatuses: Record<string,string>={ready:'已接入',partial:'部分已同步',pending:'待同步',syncing:'同步中',empty:'暂无资料',error:'同步异常',paused:'已暂停'};
const views: Record<string,string>={all:'全部事项',important:'重大事项',mine:'由我跟进',waiting:'等待回复',confirm:'待确认',calendar:'日程'};
const stamp=(v:string)=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'时间未知';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const weekStart=()=>new Date(Date.parse(today()+'T00:00:00Z')-6*86400000).toISOString().slice(0,10);

function useProduct<T>(path:string) {
  const [result,setResult]=useState<{path:string;data:T}|null>(null),[error,setError]=useState<{path:string;text:string}|null>(null),[refresh,setRefresh]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    fetch(path,{cache:'no-store',signal:controller.signal}).then(async r=>{
      const data=await r.json();if(!r.ok||!data.ok)throw new Error(data.error||'读取失败');
      if(!controller.signal.aborted){setResult({path,data});setError(null);}
    }).catch(e=>{if(!controller.signal.aborted)setError({path,text:e instanceof Error?e.message:'读取失败'});});
    return()=>controller.abort();
  },[path,refresh]);
  useEffect(()=>{const timer=setInterval(()=>{if(!document.hidden)setRefresh(n=>n+1);},60000);return()=>clearInterval(timer);},[]);
  return {data:result?.path===path?result.data:null,error:error?.path===path?error.text:'',refresh:()=>{setResult(null);setError(null);setRefresh(n=>n+1);}};
}
function ProductState({error,available,detail}:{error:string;available?:boolean;detail?:string}) {
  if(error||available===false)return <p role="alert" className="rounded border border-[var(--border-soft)] p-4">{error||detail}</p>;
  return <p role="status">正在读取工作台…</p>;
}

export function WorkbenchKnowledge() {
  const [q,setQ]=useState(''),[search,setSearch]=useState(''),[kind,setKind]=useState(''),[source,setSource]=useState(''),[offset,setOffset]=useState(0);
  const path='/api/workbench/knowledge?'+new URLSearchParams({q:search,kind,source,offset:String(offset)});
  const {data,error,refresh}=useProduct<KnowledgeProduct>(path);
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">工作台知识库</h2><p className="mt-1 text-sm text-[var(--text-3)]">微信、邮件、项目、作品等原资料共用同一索引；资料夹与原文引用保留在工作台。</p></div>
      <div className="flex gap-3 text-sm"><button className="control-surface rounded px-3 py-2" onClick={refresh}>刷新资料</button>{data&&<a href={data.url} target="_blank" rel="noreferrer" className="underline">管理来源与资料夹 ↗</a>}</div></div>
    <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();setSearch(q);setOffset(0);refresh();}}>
      <input aria-label="搜索工作台知识资料" placeholder="搜索原文、标题" maxLength={200} value={q} onChange={e=>setQ(e.target.value)} className="control-surface min-w-0 flex-1 rounded px-3 py-2" />
      <select aria-label="知识资料类型" value={kind} onChange={e=>{setKind(e.target.value);setOffset(0);}} className="control-surface rounded px-3 py-2"><option value="">全部类型</option>{Object.entries(kindNames).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select>
      <select aria-label="知识资料来源" value={source} onChange={e=>{setSource(e.target.value);setOffset(0);}} className="control-surface rounded px-3 py-2"><option value="">全部来源</option>{data?.sources.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <button className="control-surface rounded px-3 py-2">搜索</button>
    </form>
    {error||!data?.available?<ProductState error={error} available={data?.available} detail={data?.error}/>:<>
      <p className="text-sm">{data.total.toLocaleString()} 份符合筛选的资料 · 当前展示 {data.items.length} 份 · 原文入口包含资料编号、指纹和引用位置。</p>
      {data.warning&&<p role="status">{data.warning}</p>}
      <details className="card p-3"><summary>来源同步状态与主题资料夹</summary><div className="mt-3 grid gap-3 md:grid-cols-2">{data.sources.map(s=><div key={s.id}><strong>{s.name}</strong><p className="text-sm text-[var(--text-3)]">{sourceStatuses[s.status]||s.status} · 索引 {s.count.toLocaleString()} 份 · 更新索引 {stamp(s.synced_at||'')}</p></div>)}</div><div className="mt-3 flex flex-wrap gap-3">{data.dossiers.map(d=><a key={d.id} href={d.url} target="_blank" rel="noreferrer" className="underline">{d.title} ↗</a>)}</div></details>
      <div className="grid gap-3 xl:grid-cols-2">{data.items.map(d=><article key={d.id} className="card p-4"><a href={d.url} target="_blank" rel="noreferrer" className="font-semibold underline">{d.title} ↗</a><p className="my-2 text-xs text-[var(--text-3)]">{kindNames[d.kind]||d.kind} · {data.sources.find(s=>s.id===d.source)?.name||d.source} · 原文时间 {stamp(d.modified)}</p><p className="whitespace-pre-wrap text-sm">{d.excerpt}</p>{d.tags.length>0&&<p className="mt-2 text-xs text-[var(--text-3)]">{d.tags.join(' · ')}</p>}</article>)}</div>
      {!data.items.length&&<p>当前筛选暂无资料；请核对来源同步范围。</p>}
      <div className="flex gap-4 text-sm"><button disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-30))}>上一页</button><span>第 {Math.floor(offset/30)+1} 页</span><button disabled={data.next_offset===null} onClick={()=>setOffset(data.next_offset??offset)}>下一页</button></div>
    </>}
  </section>;
}

function EventCard({event}:{event:EventItem}) {
  return <article className="card p-4 space-y-3"><a href={event.url} target="_blank" rel="noreferrer" className="font-semibold underline">{event.title} ↗</a>
    <p className="text-xs text-[var(--text-3)]">{event.priority==='important'?'重大事项':'普通事项'} · {event.needs_confirmation?'事项待核对':'事项已核对'} · 更新 {stamp(event.updated_at)}</p>
    <p className="whitespace-pre-wrap text-sm">{event.summary}</p>
    {event.actions.length>0?<ul className="space-y-2">{event.actions.map(a=><li key={a.id} className="rounded bg-[var(--surface-2)] p-3 text-sm"><p>{a.summary}</p><p className="mt-1 text-xs text-[var(--text-3)]">{statusNames[a.status]} · {a.owner_is_self?'由我跟进':a.owner||'负责人未填写'} · {a.due_at?'约定时间 '+stamp(a.due_at):'时间未确定'}</p></li>)}</ul>:<p className="text-sm text-[var(--text-3)]">尚无已登记行动；没有从普通线索自动建立待办。</p>}
    <div className="flex flex-wrap gap-3 text-xs">{event.evidence.map(v=><a key={v.id} href={v.url} target="_blank" rel="noreferrer" className="underline">{kindNames[v.kind]||v.kind}：{v.title}{v.state==='stale'?'（原文已更新）':v.state==='missing'?'（原索引缺失，引用仍保留）':''} ↗</a>)}</div>
  </article>;
}
export function WorkbenchEvents({review=false}:{review?:boolean}) {
  const [view,setView]=useState('all'),[q,setQ]=useState(''),[search,setSearch]=useState(''),[since,setSince]=useState(weekStart),[until,setUntil]=useState(today);
  const path=review?'/api/workbench/reviews?'+new URLSearchParams({q:search,since,until}):'/api/workbench/events?'+new URLSearchParams({q:search,view});
  const {data,error,refresh}=useProduct<EventsProduct>(path);
  return <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">{review?'工作台事项更新回看':'工作台事项与日程'}</h2><p className="mt-1 text-sm text-[var(--text-3)]">共享原有事项、行动状态与证据；核对、编辑和完整变更历史在工作台保留。</p></div><div className="flex gap-3 text-sm"><button className="control-surface rounded px-3 py-2" onClick={refresh}>刷新事项</button>{data&&<a href={data.url} target="_blank" rel="noreferrer" className="underline">打开事项工作台 ↗</a>}</div></div>
    {review?<div className="flex flex-wrap items-center gap-3"><label>开始日期 <input aria-label="回看开始日期" type="date" value={since} onChange={e=>setSince(e.target.value)} className="control-surface rounded p-2"/></label><label>结束日期 <input aria-label="回看结束日期" type="date" value={until} onChange={e=>setUntil(e.target.value)} className="control-surface rounded p-2"/></label></div>:<div className="flex flex-wrap gap-2">{Object.entries(views).map(([v,n])=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)} className="control-surface rounded px-3 py-2 text-sm">{n}{data?.counts[v]!==undefined?' '+data.counts[v]:''}</button>)}</div>}
    <form className="flex gap-2" onSubmit={e=>{e.preventDefault();setSearch(q);refresh();}}><input aria-label="搜索工作台事项" value={q} maxLength={200} onChange={e=>setQ(e.target.value)} className="control-surface min-w-0 flex-1 rounded px-3 py-2" placeholder="搜索事项、行动或负责人"/><button className="control-surface rounded px-3 py-2">搜索</button></form>
    {error||!data?.available?<ProductState error={error} available={data?.available} detail={data?.error}/>:<>
      <p className="rounded bg-[var(--surface-2)] p-3 text-sm">{data.scope}。{review?`本次检查 ${data.scanned} 件，所选日期内最后更新 ${data.items.length} 件；这不是 AI 复盘，也不代表每一次历史变化。`:'待确认事项不会自动成为本人待办；只有原本登记的行动和时间才会展示。'}{data.truncated?' 仍有未展示事项，请在工作台继续检索。':''}</p>
      <div className="grid gap-3 xl:grid-cols-2">{data.items.map(e=><EventCard key={e.id} event={e}/>)}</div>{!data.items.length&&<p>当前视图暂无匹配事项；请核对筛选条件或到工作台登记。</p>}
    </>}
  </section>;
}
