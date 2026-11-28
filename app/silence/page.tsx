'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Sidebar from '@/components/Sidebar';
import GlobalSearch from '@/components/GlobalSearch';
import {
  ChevronDown,
  ChevronUp,
  Database,
  Ghost,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';

import type { GroupSilence, SilenceStatus, SilencePayload } from '@/lib/silence-source';
import { selectSilenceGroups, summarizeSilenceGroups } from '@/lib/silence-view';

type SilenceResp = SilencePayload & { ok: boolean; error?: string };

const STATUS_LABEL: Record<SilenceStatus, string> = {
  never: '缓存未见发言',
  silent_30d: '沉默 >30天',
  occasional: '偶尔 7-30天',
  active: '活跃 <7天',
};

const STATUS_COLOR: Record<SilenceStatus, string> = {
  never: 'bg-[var(--danger)]',
  silent_30d: 'bg-[var(--warn)]',
  occasional: 'bg-[var(--text-3)]',
  active: 'bg-[var(--accent)]',
};

export default function SilencePage() {
  const [data, setData] = useState<SilenceResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const r = await fetch('/api/silence', { cache: 'no-store' });
        const j = (await r.json()) as SilenceResp;
        if (cancelled) return;
        if (!j.ok) throw new Error(j.error ?? '加载失败');
        setData(j);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : '加载失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="flex h-screen bg-[var(--bg)]">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-soft)] bg-[var(--chrome-bg)] px-6 py-3 backdrop-blur">
          <div className="min-w-0 flex-1">
            <div className="report-kicker">Silence Analysis</div>
            <div className="mt-1 flex items-center gap-2 text-[16px] font-semibold">
              <Ghost size={17} className="text-[var(--warn)]" />
              <span>沉默成员分析</span>
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--text-3)]">
              {loading ? '加载中…' : data?.available ? `${data.summary.total_groups} 个群 · ${data.summary.total_silent + data.summary.total_never} 条沉默成员记录` : '数据不可用'}
            </div>
          </div>
          <div className="hidden items-center gap-2 lg:flex">
            <GlobalSearch />
            <div className="control-surface hidden items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] text-[var(--text-2)] xl:flex">
              <Database size={13} className="text-[var(--accent)]" />
              <span>contact.db + radar.db</span>
            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {error ? (
            <EmptyState title="加载失败" text={error} tall />
          ) : loading ? (
            <LoadingState />
          ) : !data?.available ? (
            <EmptyState title="无数据" text="需要 contact.db 和 radar.db 同步数据才能分析沉默成员。" tall />
          ) : (
            <SilenceContent data={data} />
          )}
        </div>
      </main>
    </div>
  );
}

function SilenceContent({ data }: { data: SilenceResp }) {
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('count');
  const [page, setPage] = useState(0);
  const headingRef = useRef<HTMLDivElement>(null);
  const changePage = (next: number) => {setPage(next);headingRef.current?.scrollIntoView({behavior:'smooth',block:'start'});};
  const groups = useMemo(() => selectSilenceGroups(data.groups, category, query, sort), [data.groups, category, query, sort]);
  const summary = useMemo(() => summarizeSilenceGroups(groups), [groups]);
  const pageSize = 12;
  const pageCount = Math.max(1, Math.ceil(groups.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const unclassified = data.groups.filter(g => g.category_ids.length === 0).length;
  const categories = [{key:'all', name:'全部群', count:data.groups.length}, ...data.categories.map(c => ({key:String(c.id), name:[c.emoji,c.name].filter(Boolean).join(' '), count:c.group_count})), {key:'unclassified',name:'未分类',count:unclassified}];
  const selected = categories.find(c => c.key === category)?.name || '全部群';
  return (
    <div className="space-y-5">
      <section className="card space-y-3 p-4" aria-label="按群类别查看沉默成员">
        <div className="flex items-center justify-between gap-2"><span className="text-[13px] font-semibold">先选群类别，再查看成员</span><Link href="/groups" className="shrink-0 text-[11px] text-[var(--accent)] underline">管理群分类 ↗</Link></div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 2xl:grid-cols-6">
          {categories.map(c => <button key={c.key} title={c.name} aria-pressed={category === c.key} onClick={() => {setCategory(c.key);setPage(0);}} className={`flex min-w-0 items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-[12px] ${category === c.key ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]' : 'border-[var(--border-soft)] hover:bg-[var(--surface-2)]'}`}><span className="truncate">{c.name}</span><span className="shrink-0 tabular-nums">{c.count}</span></button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <input aria-label="搜索当前类别的群" type="search" placeholder="搜索群名或群编号" value={query} onChange={e => {setQuery(e.target.value);setPage(0);}} className="control-surface min-w-0 flex-1 rounded-md px-3 py-2 text-[12px]" />
          <select aria-label="群列表排序" value={sort} onChange={e => {setSort(e.target.value);setPage(0);}} className="control-surface rounded-md px-3 py-2 text-[12px]"><option value="count">沉默记录最多</option><option value="ratio">沉默比例最高</option><option value="name">按群名</option></select>
        </div>
        <p className="text-[11px] text-[var(--text-3)]">沿用群列表分类，手动分类优先；一个群可属于多个类别，全部群不重复计数。统计仅基于本机已同步消息及姓名匹配，“未见发言”不代表真正从未发言。</p>
      </section>
      <div ref={headingRef} className="flex items-center justify-between gap-2"><h2 className="text-[14px] font-semibold">{selected}{query ? ' · 搜索结果' : ''}</h2><span className="text-[12px] text-[var(--text-3)]">{groups.length} 个群</span></div>
      <SummaryTiles summary={summary} />
      {groups.length === 0 ? <EmptyState title="没有匹配的群" text="切换类别或清空群名搜索。" /> : <>
        <div className="space-y-3">{groups.slice(currentPage*pageSize, (currentPage+1)*pageSize).map(g => <GroupCard key={g.chatroom_id} group={g} categories={data.categories.filter(c => g.category_ids.includes(c.id)).map(c => c.name)} />)}</div>
        <nav aria-label="群列表分页" className="flex flex-wrap items-center justify-between gap-3 text-[12px]"><span className="text-[var(--text-3)]">{currentPage*pageSize+1}–{Math.min((currentPage+1)*pageSize,groups.length)} / {groups.length} 个群</span><div className="flex items-center gap-3"><button className="control-surface rounded px-3 py-2 disabled:opacity-40" disabled={currentPage === 0} onClick={() => changePage(currentPage-1)}>上一页</button><span>{currentPage+1} / {pageCount}</span><button className="control-surface rounded px-3 py-2 disabled:opacity-40" disabled={currentPage+1 >= pageCount} onClick={() => changePage(currentPage+1)}>下一页</button></div></nav>
      </>}
    </div>
  );
}

function SummaryTiles({ summary }: { summary: SilenceResp['summary'] }) {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Tile icon={<Users size={15} />} label="分析群数" value={String(summary.total_groups)} sub={`${summary.total_members} 条成员记录`} />
      <Tile icon={<Volume2 size={15} />} label="活跃成员" value={String(summary.total_active)} sub="7 天内有发言" accent="good" />
      <Tile icon={<VolumeX size={15} />} label="沉默 >30天" value={String(summary.total_silent)} sub={`${pct(summary.total_silent, summary.total_members)} 的成员`} accent="bad" />
      <Tile icon={<Ghost size={15} />} label="缓存未见发言" value={String(summary.total_never)} sub={`${pct(summary.total_never, summary.total_members)} 的成员`} accent="bad" />
    </div>
  );
}

function Tile({ icon, label, value, sub, accent }: { icon: React.ReactNode; label: string; value: string; sub: string; accent?: 'good' | 'bad' }) {
  const cls = accent === 'good' ? 'text-[var(--accent)]' : accent === 'bad' ? 'text-[var(--danger)]' : '';
  return (
    <div className="card px-4 py-3">
      <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-2)]">{icon}{label}</div>
      <div className={`mt-2 text-[28px] font-semibold leading-none tabular-nums ${cls}`}>{value}</div>
      <div className="mt-1.5 text-[11px] text-[var(--text-3)]">{sub}</div>
    </div>
  );
}

function GroupCard({ group, categories }: { group: GroupSilence; categories: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const silentTotal = group.never_count + group.silent_30d_count;
  const silentPct = pct(silentTotal, group.total_members);

  return (
    <section className="rounded-md border border-[var(--border-soft)] bg-[var(--surface)]">
      <button
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-[var(--surface-2)]"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            {silentTotal > 0 ? <VolumeX size={14} className="shrink-0 text-[var(--danger)]" /> : <Volume2 size={14} className="shrink-0 text-[var(--accent)]" />}
            <span className="truncate">{group.group_name}</span>
          </div>
          <div className="mt-0.5 text-[10px] text-[var(--text-3)]">{categories.length ? categories.join(' · ') : '未分类'}</div>
          <div className="mt-1 text-[11px] text-[var(--text-3)]">
            {group.total_members} 成员 · {silentPct} 沉默/未见
          </div>
        </div>

        {/* Distribution bar */}
        <div className="flex w-[60px] shrink-0 md:w-[200px] items-center gap-2">
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
            {(['active', 'occasional', 'silent_30d', 'never'] as SilenceStatus[]).map((s) => {
              const count = s === 'active' ? group.active_count : s === 'occasional' ? group.occasional_count : s === 'silent_30d' ? group.silent_30d_count : group.never_count;
              const w = group.total_members > 0 ? (count / group.total_members) * 100 : 0;
              if (w === 0) return null;
              return <div key={s} className={`h-full ${STATUS_COLOR[s]}`} style={{ width: `${w}%` }} title={`${STATUS_LABEL[s]}: ${count}`} />;
            })}
          </div>
          {expanded ? <ChevronUp size={14} className="shrink-0 text-[var(--text-3)]" /> : <ChevronDown size={14} className="shrink-0 text-[var(--text-3)]" />}
        </div>
      </button>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-[var(--border-soft)] px-4 py-1.5 text-[10px] text-[var(--text-3)]">
        <span className="flex items-center gap-1"><span className={`inline-block size-2 rounded-full ${STATUS_COLOR.active}`} />活跃 {group.active_count}</span>
        <span className="flex items-center gap-1"><span className={`inline-block size-2 rounded-full ${STATUS_COLOR.occasional}`} />偶尔 {group.occasional_count}</span>
        <span className="flex items-center gap-1"><span className={`inline-block size-2 rounded-full ${STATUS_COLOR.silent_30d}`} />沉默 {group.silent_30d_count}</span>
        <span className="flex items-center gap-1"><span className={`inline-block size-2 rounded-full ${STATUS_COLOR.never}`} />未见 {group.never_count}</span>
      </div>

      {expanded && (
        <div className="border-t border-[var(--border-soft)] p-3">
          {group.top_silent.length === 0 ? (
            <div className="py-4 text-center text-[12px] text-[var(--text-3)]">该群无沉默成员数据</div>
          ) : (
            <div className="space-y-1">
              <div className="px-2 pb-1 text-[11px] font-semibold text-[var(--text-2)]">沉默 Top {group.top_silent.length}</div>
              {group.top_silent.map((m) => (
                <div key={m.wxid} className="flex flex-wrap items-center gap-2 rounded px-2 py-1.5 text-[11px]">
                  <span className={`inline-block size-2 shrink-0 rounded-full ${STATUS_COLOR[m.status]}`} />
                  <span className="min-w-0 w-[120px] shrink-0 truncate font-medium text-[var(--text)]">{m.display_name}</span>
                  <span className="hidden w-[120px] shrink-0 truncate text-[var(--text-3)] lg:block">{m.nick_name !== m.display_name ? m.nick_name : ''}</span>
                  <span className="flex-1 text-[var(--text-3)]">
                    {m.status === 'never' ? '缓存未见发言' : m.days_since != null ? `${m.days_since} 天前` : '—'}
                  </span>
                  {m.last_spoken_ts && (
                    <span className="shrink-0 text-[var(--text-3)]">{formatDate(m.last_spoken_ts)}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function EmptyState({ title, text, tall }: { title: string; text: string; tall?: boolean }) {
  return (
    <div className={`flex items-center justify-center rounded-md border border-dashed border-[var(--border-soft)] px-4 py-8 text-center ${tall ? 'min-h-[420px]' : ''}`}>
      <div>
        <div className="text-[13px] font-semibold">{title}</div>
        <div className="mt-1 text-[11px] leading-5 text-[var(--text-3)]">{text}</div>
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-[96px] animate-pulse rounded-md border border-[var(--border-soft)] bg-[var(--surface)]" />
        ))}
      </div>
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-[72px] animate-pulse rounded-md border border-[var(--border-soft)] bg-[var(--surface)]" />
        ))}
      </div>
    </div>
  );
}

function pct(n: number, total: number): string {
  if (total === 0) return '0%';
  return `${Math.round((n / total) * 100)}%`;
}

function formatDate(ts: number): string {
  const d = new Date(ts * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
