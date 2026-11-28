'use client';

import { useEffect, useState } from 'react';

type ModelSettings = { models: string[]; selectedModel: string };

export default function ModelSelector() {
  const [settings, setSettings] = useState<ModelSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/models', { cache: 'no-store' }).then((response) => response.json()).then((data) => {
      if (!cancelled && data.ok) setSettings(data);
    }).catch(() => { if (!cancelled) setError('模型配置加载失败'); });
    return () => { cancelled = true; };
  }, []);

  async function change(model: string) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/models', {
        method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || '切换模型失败');
      setSettings(data);
      window.dispatchEvent(new Event('radar-model-changed'));
    } catch (cause) { setError(cause instanceof Error ? cause.message : '切换模型失败'); }
    finally { setBusy(false); }
  }

  return (
    <div className="mt-3">
      <label className="block text-[11px] text-[var(--text-3)]">
        交互分析模型
        <select
          aria-label="交互分析模型"
          title={settings?.selectedModel}
          className="control-surface mt-1 w-full min-w-0 rounded-md px-2 py-1.5 text-[11px] text-[var(--text)]"
          value={settings?.selectedModel ?? ''}
          onChange={(event) => change(event.target.value)}
          disabled={busy || !settings?.models.length}
        >
          {!settings?.models.length && <option value="">{settings ? '未配置模型' : '加载模型…'}</option>}
          {settings?.models.map((model) => <option key={model} value={model}>{model}</option>)}
        </select>
      </label>
      <a href="http://127.0.0.1:8766/schedules.html" target="_blank" rel="noreferrer" className="mt-1 block text-[10px] text-[var(--text-3)] underline">后台任务的模型与频率 ↗</a>
      {error && <p role="alert" className="mt-1 text-[10px] text-red-500">{error}</p>}
    </div>
  );
}
