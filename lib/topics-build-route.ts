type Progress = {
  type: string;
  date?: string;
  done?: number;
  total?: number;
  count?: number;
  topics?: number;
  messages?: number;
  message?: string;
  error?: string;
};
type Build = (date: string, progress: (event: Progress) => void) => Promise<{ topics: number; messages: number }>;

const CONFIG_ERROR = '话题聚合尚未配置模型服务。聊天记录已导入，可以正常搜索。';

/** Inject the builder so route tests never read chats or call a real model. */
export function createTopicsBuildHandlers(isConfigured: () => boolean, build: Build) {
  const activeDates = new Set<string>();

  function GET() {
    return Response.json({ ok: true, modelConfigured: isConfigured() });
  }

  async function POST(req: Request) {
    const body = await req.json().catch(() => null);
    const date = body?.date;
    if (typeof date !== 'string' || !validDate(date)) {
      return Response.json({ ok: false, error: '请选择有效日期。' }, { status: 400 });
    }
    if (!isConfigured()) {
      return Response.json({ ok: false, error: CONFIG_ERROR }, { status: 503 });
    }
    if (activeDates.has(date)) {
      return Response.json({ ok: false, error: '该日期的话题正在构建，请稍后查看。' }, { status: 409 });
    }

    activeDates.add(date);
    let disconnected = false;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const encoder = new TextEncoder();
        const send = (event: Progress) => {
          if (disconnected) return;
          try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); }
          catch { disconnected = true; }
        };
        try {
          send({ type: 'start', date });
          const result = await build(date, send);
          send({ type: 'finished', ...result });
        } catch (error) {
          send({ type: 'error', error: error instanceof Error ? error.message : '话题构建失败，请稍后重试。' });
        } finally {
          activeDates.delete(date);
          if (!disconnected) controller.close();
        }
      },
      cancel() { disconnected = true; },
    });
    return new Response(stream, { headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    } });
  }
  return { GET, POST };
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
