/** Independent source results; workbench links are navigation only. */
import { z } from 'zod';
import { sourceBase } from './source-client';

export const categories = ['business', 'technology', 'topics', 'projects', 'other'] as const;
const category = z.enum(categories);
const number = z.number().int().nonnegative();
const identity = z.string().regex(/^[a-f0-9]{32}$/i);
const clue = z.object({
  id: identity, title: z.string(), summary: z.string(), latest_note: z.string().optional(),
  categories: z.array(category), status: z.enum(['candidate', 'verified', 'archived']),
  updated_at: z.string(), sources: z.array(z.string()), unread: z.boolean().optional(),
});
const listing = z.object({
  schema: z.literal('wechat-source/v1'), source: z.literal('wechat'),
  owner: z.literal('wechat-assistant'), available: z.literal(true),
  total: number, items: z.array(clue), next_offset: number.nullable(),
  counts: z.object({ business: number, technology: number, topics: number, projects: number, other: number }),
});

export type WorkbenchClue = z.infer<typeof clue> & { url: string };
export type WorkbenchPayload = {
  available: boolean; error?: string; warning?: string;
  url: string; schedules_url: string; total: number; next_offset: number | null;
  counts: Record<typeof categories[number], number>; items: WorkbenchClue[];
  analysis: null | { processed: number; has_pending: boolean; pending: number | null; cache_latest_time: string | null };
  worker: null | { enabled: boolean; running: boolean; model: string; minutes: number | null; last_status: string | null };
};

export function workbenchBase(value = process.env.WECHAT_RADAR_WORKBENCH_URL || 'http://127.0.0.1:8766'): string {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('工作台地址必须为本机地址，不能配置远端或带认证信息的地址');
  }
  return url.origin;
}

export async function loadWorkbenchData(params: URLSearchParams, fetcher: typeof fetch = fetch,
  configuredBase?: string): Promise<WorkbenchPayload> {
  const base = workbenchBase(configuredBase);
  const selected = params.get('category') || '';
  if (selected && !categories.includes(selected as typeof categories[number])) throw new Error('线索分类无效');
  const query = params.get('q') || '';
  const offset = params.get('offset') || '0';
  if (query.length > 200 || !/^\d{1,8}$/.test(offset)) throw new Error('检索词或分页范围无效');
  const p = new URLSearchParams({ kind: 'clues', q: query, category: selected, offset });
  const read = async (path: string) => {
    const response = await fetcher(sourceBase() + path, { method: 'GET', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('工作台读取失败');
    return response.json();
  };
  const empty: WorkbenchPayload = { available: false, url: base + '/clues.html', schedules_url: base + '/schedules.html',
    total: 0, next_offset: null, counts: { business: 0, technology: 0, topics: 0, projects: 0, other: 0 },
    items: [], analysis: null, worker: null };
  const [result, analysis, tasks] = await Promise.allSettled([
    read('/api/source/results?' + p), read('/api/source/status'), read('/api/source/status'),
  ]);
  if (result.status !== 'fulfilled') return { ...empty, error: '微信来源独立服务暂时无法连接；请检查雷达的后台服务。不能据此判断没有微信线索。' };
  const parsed = listing.safeParse(result.value);
  if (!parsed.success) return { ...empty, error: '微信来源线索格式需要核对；未用旧数据冒充本次结果。' };
  const payload: WorkbenchPayload = { ...empty, ...parsed.data,
    items: parsed.data.items.map(item => ({ ...item, url: base + '/clues.html?clue=' + item.id })) };
  const status = z.object({schema:z.literal('wechat-source/v1'),owner:z.literal('wechat-assistant'),stages:z.object({clues:z.object({available:z.literal(true),processed_versions:number,has_pending:z.boolean(),pending_versions:number.nullable(),cache_latest_time:z.string().nullable()})})})
    .safeParse(analysis.status === 'fulfilled' ? analysis.value : null);
  const progress = status.success ? {success:true as const,data:status.data.stages.clues} : {success:false as const};
  if (progress.success) payload.analysis = { processed: progress.data.processed_versions,
    has_pending: progress.data.has_pending, pending:progress.data.pending_versions, cache_latest_time: progress.data.cache_latest_time };
  const schedules = z.object({ tasks: z.array(z.object({ kind: z.string(), enabled: z.boolean(), running: z.boolean(),
    model_name: z.string(), frequency: z.string(), minutes: number.nullish(),
    last_run: z.object({ status: z.string() }).nullish() })) }).safeParse(tasks.status === 'fulfilled' ? tasks.value : null);
  const worker = schedules.success ? schedules.data.tasks.find(t => t.kind === 'wechat_clues') : undefined;
  if (worker) payload.worker = { enabled: worker.enabled, running: worker.running, model: worker.model_name,
    minutes: worker.frequency === 'interval' ? worker.minutes ?? null : null, last_status: worker.last_run?.status ?? null };
  if (!progress.success || !schedules.success) payload.warning = '线索已读取，但部分后台状态暂不可用。';
  return payload;
}

export async function loadRadarWorker(fetcher:typeof fetch=fetch) {
  try{
    const response=await fetcher(sourceBase()+'/api/source/status',{method:'GET',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw new Error('任务状态不可读');
    const raw=await response.json();
    const parsed=z.object({tasks:z.array(z.object({id:identity,kind:z.string(),name:z.string(),enabled:z.boolean(),running:z.boolean(),waiting_for_model:z.boolean().optional(),model_name:z.string(),frequency:z.string(),minutes:number.nullish(),radar_since:z.string().nullish(),last_run:z.object({status:z.string(),started_at:z.string(),finished_at:z.string().nullable()}).nullable()}))}).parse(raw);
    const task=parsed.tasks.find(t=>t.kind==='wechat_radar');
    return {available:true,task:task||null};
  }catch{return {available:false,task:null};}
}
