import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export function createModelSelectionStore(path: string, models: string[], defaultModel: string) {
  function selectedModel(): string {
    let raw: string;
    try { raw = readFileSync(path, 'utf8'); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return defaultModel;
      throw error;
    }
    const selected = JSON.parse(raw)?.selectedModel;
    return typeof selected === 'string' && models.includes(selected) ? selected : defaultModel;
  }

  function select(model: string): string {
    if (!models.includes(model)) throw new RangeError('请选择已配置的模型。');
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, JSON.stringify({ selectedModel: model }) + '\n', { flag: 'wx', mode: 0o600 });
      renameSync(temporary, path);
    } finally { rmSync(temporary, { force: true }); }
    return model;
  }
  return { selectedModel, select };
}

function registry(fallback?: string) {
  const defaults = [process.env.WECHAT_RADAR_TOPIC_MODEL, process.env.WECHAT_RADAR_LAB_MODEL].filter(Boolean) as string[];
  const models = [...new Set([
    ...defaults,
    ...(process.env.WECHAT_RADAR_LLM_MODELS ?? '').split(',').map((model) => model.trim()).filter(Boolean),
  ])];
  const dataDir = process.env.WECHAT_RADAR_DATA_DIR || join(homedir(), '.wechat-radar');
  return { models, store: createModelSelectionStore(join(dataDir, 'model-selection.json'), models, fallback ?? defaults[0] ?? models[0] ?? '') };
}

export function getModelSettings() {
  const { models, store } = registry();
  return { models, selectedModel: store.selectedModel() };
}

export function getSelectedModel(fallback: string): string {
  return registry(fallback).store.selectedModel();
}

export function selectModel(model: string) {
  const { store } = registry();
  store.select(model);
  return getModelSettings();
}
