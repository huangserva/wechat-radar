'use client';

import { useEffect, useState } from 'react';
import type { WorkbenchPayload } from '@/lib/workbench-source';

const names = { business: '商单', technology: '新技术', topics: '热点话题', projects: '项目进展', other: '其他' };
const statuses = { candidate: '待核对', verified: '人工已核对', archived: '已归档' };
const clock = (value: string) => new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });

export default function WorkbenchClues({ compact = false, initialCategory = '', heading = '微信来源线索', scopeNotice,showFeedback=false }: {
  compact?: boolean;
  initialCategory?: '' | keyof typeof names;
  heading?: string;
  scopeNotice?: string;
  showFeedback?:boolean;
}) {
  const [data, setData] = useState<WorkbenchPayload | null>(null);
  const [error, setError] = useState('');
  const [category, setCategory] = useState<string>(initialCategory);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const change = (action: () => void) => { setError(''); setData(null); action(); setRefresh(n => n + 1); };
  useEffect(() => {
    const controller = new AbortController();
    const p = new URLSearchParams({ category, q: search, offset: String(offset) });
    fetch('/api/workbench?' + p, { cache: 'no-store', signal: controller.signal }).then(async response => {
      const value = await response.json();
      if (!response.ok || !value.ok) throw new Error(value.error || '工作台读取失败');
      if (!controller.signal.aborted) { setData(value); setError(''); }
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '读取失败'); });
    return () => controller.abort();
  }, [category, search, offset, refresh]);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) setRefresh(n => n + 1); }, 60000);
    return () => clearInterval(timer);
  }, []);
  return <section className="space-y-4 rounded-md border border-[var(--border-soft)] bg-[var(--surface)] p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-base font-semibold">{heading}</h2>
        <p className="mt-1 text-sm text-[var(--text-3)]">微信雷达独立整理，工作台通过 API 获取结果。打开工作台核对原文、分类和更新历史。</p></div>
      <div className="flex gap-3 text-sm"><button className="control-surface rounded px-3 py-2" onClick={() => change(() => {})}>刷新线索</button>
        {data && <a className="control-surface rounded px-3 py-2" href={data.url} target="_blank" rel="noreferrer">打开工作台 ↗</a>}</div>
    </div>
    {scopeNotice && <p className="text-sm text-[var(--text-2)]">{scopeNotice}</p>}
    {error ? <p role="alert">{error}</p> : !data ? <p className="text-sm text-[var(--text-3)]">正在读取微信来源…</p> : !data.available ?
      <p role="alert">{data.error}</p> : <>
      <p className="text-sm text-[var(--text-2)]">{data.worker ? `微信助手分析模型：${data.worker.model} · ${data.worker.running ? '正在分析' : data.worker.enabled ? '定时已启用' : '定时已暂停'}${data.worker.minutes ? ' · 每 ' + data.worker.minutes + ' 分钟' : ''}` : '后台任务状态暂不可用'}
        {' · '}{data.total} 条符合当前筛选的微信线索。<a className="underline" href={data.schedules_url} target="_blank" rel="noreferrer">管理后台任务</a></p>
      {data.analysis?.has_pending && <p className="rounded bg-[var(--surface-2)] p-3 text-sm">缓存待分析 {data.analysis.pending ?? '未知'} 个消息版本；分类数量只统计已保存线索，不能判断没有遗漏。</p>}
      {data.analysis && <p className="text-xs text-[var(--text-3)]">已检查 {data.analysis.processed} 个消息版本{data.analysis.cache_latest_time ? ' · 缓存截至 ' + clock(data.analysis.cache_latest_time) : ''}。后台模型与频率在工作台任务中选择；左侧模型用于手动交互分析。</p>}
      {data.warning && <p role="status">{data.warning}</p>}
      {showFeedback&&<div className="rounded border border-[var(--border-soft)] p-3 text-sm"><p>当前页 {data.items.length} / 当前筛选共 {data.total} 条 · 未读更新 {data.items.filter(i=>i.unread===true).length} · 人工已核对 {data.items.filter(i=>i.status==='verified').length} · 已归档 {data.items.filter(i=>i.status==='archived').length}</p><p className="mt-1 text-xs text-[var(--text-3)]">仅统计本页实际记录。阅读、核对和归档各自保留；不把阅读或核对算作完成待办。{data.items.some(i=>i.unread===undefined)?'部分读取状态未知。':''}</p></div>}
      <div className="flex flex-wrap gap-2"><button aria-pressed={!category} className="control-surface rounded px-3 py-2 text-sm" onClick={() => change(() => { setCategory(''); setOffset(0); })}>全部</button>
        {Object.entries(names).map(([key, name]) => <button key={key} aria-pressed={category === key} className="control-surface rounded px-3 py-2 text-sm" onClick={() => change(() => { setCategory(key); setOffset(0); })}>{name} {data.counts[key as keyof typeof names]}</button>)}</div>
      {!compact && <form className="flex gap-2" onSubmit={event => { event.preventDefault(); change(() => { setSearch(query); setOffset(0); }); }}>
        <input className="control-surface min-w-0 flex-1 rounded px-3 py-2 text-sm" aria-label="搜索工作台微信线索" placeholder="搜索标题、原文或后续变化" maxLength={200} value={query} onChange={event => setQuery(event.target.value)} />
        <button className="control-surface rounded px-3 py-2 text-sm">搜索</button></form>}
      <div className="grid gap-3 xl:grid-cols-2">{data.items.slice(0, compact ? 4 : 30).map(item => <article key={item.id} className="rounded border border-[var(--border-soft)] p-4">
        <a className="font-semibold underline" href={item.url} target="_blank" rel="noreferrer">{item.title} ↗</a>
        <div className="my-2 text-xs text-[var(--text-3)]">{item.categories.map(c => names[c]).join(' · ')} · {statuses[item.status]}{item.unread ? ' · 有未读更新' : ''}</div>
        <p className="whitespace-pre-wrap text-sm">{item.summary}</p>
        {item.latest_note && item.latest_note !== item.summary && <p className="mt-2 whitespace-pre-wrap text-sm">最新更新：{item.latest_note}</p>}
        <p className="mt-3 text-xs text-[var(--text-3)]">更新 {clock(item.updated_at)} · 打开查看原文与完整历史</p>
      </article>)}</div>
      {!data.items.length && <p className="text-sm text-[var(--text-3)]">当前筛选暂无已保存线索，不代表没有相关微信消息。</p>}
      {!compact && <div className="flex gap-4 text-sm"><button disabled={offset === 0} onClick={() => change(() => setOffset(n => Math.max(0, n - 30)))}>上一页</button>
        <span>第 {Math.floor(offset / 30) + 1} 页</span><button disabled={data.next_offset === null} onClick={() => change(() => setOffset(data.next_offset ?? offset))}>下一页</button></div>}
      {compact && <a className="inline-block text-sm underline" href="/clues">在雷达查看全部微信线索 ↗</a>}
    </>}
  </section>;
}
