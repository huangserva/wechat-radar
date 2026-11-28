/** Authoritative local knowledge and event adapters. No source writes/model calls. */
import { z } from 'zod';
import { workbenchBase } from './workbench-source';

const id = z.string().regex(/^[a-f0-9]{32}$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const count = z.number().int().nonnegative();
const dateTime = z.string().refine(v => Number.isFinite(Date.parse(v)), '时间无效');
const source = z.object({ id: z.string(), name: z.string(), kind: z.string(), status: z.string(), count,
  synced_at: z.string().nullable(), latest: z.string().nullable().optional() });
const document = z.object({ id, hash, title: z.string(), source: z.string(), kind: z.string(),
  modified: z.string(), excerpt: z.string(), excerpt_start: count, tags: z.array(z.string()) });
const searchResult = z.object({ results: z.array(document), total: count, offset: count, next_offset: count.nullable() });
const knowledgeStatus = z.object({ total: count, syncing: z.boolean(), sources: z.array(source),
  dossiers: z.array(z.object({ id, title: z.string(), modified: z.string() })) });
const action = z.object({ id, summary: z.string(), owner: z.string(), owner_is_self: z.boolean(),
  due_at: z.string(), status: z.enum(['open', 'waiting', 'done', 'cancelled', 'needs_confirmation']),
  evidence_ids: z.array(id) });
const evidence = z.object({ id, document_id: id, hash, title: z.string(), kind: z.string(),
  start: count, end: count, modified: z.string(), state: z.enum(['fresh', 'stale', 'missing']).optional() });
const event = z.object({ id, title: z.string(), summary: z.string(), priority: z.enum(['normal', 'important']),
  needs_confirmation: z.boolean(), updated_at: dateTime, actions: z.array(action), evidence: z.array(evidence) });
const eventResult = z.object({ events: z.array(event), counts: z.record(z.string(), count) });

export type KnowledgeProduct = {
  available: boolean; error?: string; warning?: string; url: string; total: number;
  next_offset: number | null; sources: z.infer<typeof source>[]; dossiers: Array<{id: string; title: string; url: string}>;
  items: Array<z.infer<typeof document> & { url: string }>;
};
export type EventItem = Omit<z.infer<typeof event>, 'evidence'> & { url: string; evidence: Array<z.infer<typeof evidence> & { url: string }> };
export type EventsProduct = {
  available: boolean; error?: string; url: string; items: EventItem[]; counts: Record<string, number>;
  scope: string; truncated: boolean; scanned: number; since?: string; until?: string;
};

async function read(path: string, base: string, fetcher: typeof fetch) {
  // Full-text searches over the shared local index can exceed the clue-list
  // timeout while concurrent ingestion runs. Keep a bounded, longer read here.
  const response = await fetcher(base + path, { method: 'GET', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('工作台读取失败');
  return response.json();
}
function query(params: URLSearchParams) {
  const q = params.get('q') || '';
  if (q.length > 200) throw new Error('检索词最多 200 字');
  return q;
}
export async function loadWorkbenchKnowledge(params: URLSearchParams, fetcher: typeof fetch = fetch, configuredBase?: string): Promise<KnowledgeProduct> {
  const base = workbenchBase(configuredBase), q = query(params);
  const kind = params.get('kind') || '', selectedSource = params.get('source') || '', offset = params.get('offset') || '0';
  if (!/^\d{1,6}$/.test(offset) || Number(offset) > 100000) throw new Error('分页范围无效');
  if (kind && !['wechat','wechat_links','mail','articles','projects','notes','github'].includes(kind)) throw new Error('资料类型无效');
  if (selectedSource && !/^[a-zA-Z0-9_-]{1,100}$/.test(selectedSource)) throw new Error('来源编号无效');
  const p = new URLSearchParams({ q, kind, source: selectedSource, offset });
  const empty: KnowledgeProduct = { available: false, url: base+'/knowledge.html', total: 0, next_offset: null, sources: [], dossiers: [], items: [] };
  const [listing, metadata] = await Promise.allSettled([read('/api/knowledge/search?'+p,base,fetcher),read('/api/knowledge',base,fetcher)]);
  if (listing.status !== 'fulfilled') return {...empty,error:'工作台知识库暂时无法连接；现有资料不会删除。'};
  const parsed = searchResult.safeParse(listing.value);
  if (!parsed.success) return {...empty,error:'知识资料格式需核对；没有把无法读取当作零条资料。'};
  const status = knowledgeStatus.safeParse(metadata.status === 'fulfilled' ? metadata.value : null);
  return {...empty, available:true,total:parsed.data.total,next_offset:parsed.data.next_offset,
    items:parsed.data.results.map(d=>({...d,url:base+'/knowledge.html?'+new URLSearchParams({document:d.id,hash:d.hash,start:String(d.excerpt_start),end:String(d.excerpt_start+Array.from(d.excerpt).length)})})),
    sources:status.success?status.data.sources:[],
    dossiers:status.success?status.data.dossiers.map(d=>({id:d.id,title:d.title,url:base+'/knowledge.html?dossier='+d.id})):[],
    ...(status.success?{}:{warning:'资料已读取，来源同步状态暂不可用。'})};
}

const views = ['all','important','mine','waiting','confirm','calendar'];
export async function loadWorkbenchEvents(params: URLSearchParams, fetcher: typeof fetch = fetch, configuredBase?: string): Promise<EventsProduct> {
  const base = workbenchBase(configuredBase), q = query(params), view = params.get('view') || 'all';
  if (!views.includes(view)) throw new Error('事项视图无效');
  const empty: EventsProduct = {available:false,url:base+'/events.html',items:[],counts:{},scope:'最近 100 件匹配事项',truncated:false,scanned:0};
  let raw;
  try { raw=await read('/api/events?'+new URLSearchParams({q,view,limit:'100'}),base,fetcher); }
  catch { return {...empty,error:'工作台事项暂时无法连接；不能据此判断没有待办。'}; }
  const parsed = eventResult.safeParse(raw);
  if (!parsed.success) return {...empty,error:'事项格式需核对；未自动接受建议或推断日程。'};
  const matched = parsed.data.counts[view] ?? parsed.data.counts.all ?? parsed.data.events.length;
  return {...empty,available:true,counts:parsed.data.counts,scanned:parsed.data.events.length,truncated:matched>parsed.data.events.length,
    items:parsed.data.events.map(e=>({...e,url:base+'/events.html?event='+e.id,evidence:e.evidence.map(v=>({...v,url:base+'/knowledge.html?'+new URLSearchParams({document:v.document_id,hash:v.hash,start:String(v.start),end:String(v.end)})}))}))};
}

function calendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value+'T00:00:00Z');
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0,10)===value;
}
export function shanghaiDate(value: string) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
}
export async function loadWorkbenchReview(params: URLSearchParams, fetcher: typeof fetch = fetch, configuredBase?: string): Promise<EventsProduct> {
  const since=params.get('since')||'',until=params.get('until')||'';
  if (!calendarDate(since)||!calendarDate(until)||since>until) throw new Error('请填写有效的起止日期');
  const result=await loadWorkbenchEvents(new URLSearchParams({q:query(params),view:'all'}),fetcher,configuredBase);
  return {...result,since,until,scope:'按最近 100 件匹配事项的最后更新时间回看（北京时间），不代表完整变更历史',
    items:result.items.filter(e=>{const d=shanghaiDate(e.updated_at);return d>=since&&d<=until;})};
}

export async function loadWorkbenchSourceStatus(fetcher:typeof fetch=fetch,configuredBase?:string) {
  const base=workbenchBase(configuredBase);
  const [knowledge,events]=await Promise.allSettled([read('/api/knowledge',base,fetcher),read('/api/events?limit=1',base,fetcher)]);
  const k=knowledgeStatus.safeParse(knowledge.status==='fulfilled'?knowledge.value:null);
  const e=eventResult.safeParse(events.status==='fulfilled'?events.value:null);
  return {url:base,knowledge:{available:k.success,total:k.success?k.data.total:null,sources:k.success?k.data.sources:[],dossiers:k.success?k.data.dossiers.length:null},events:{available:e.success,counts:e.success?e.data.counts:null}};
}
