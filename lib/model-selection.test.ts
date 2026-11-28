import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createModelSelectionStore } from './model-selection';
import { PUT } from '../app/api/models/route';

function fixture(run: (path: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'radar-model-test-'));
  try { run(join(dir, 'selection.json')); }
  finally { rmSync(dir, { recursive: true, force: true }); }
}
const models = ['original-model', 'new-model'];

test('selection survives a new store instance without changing the registry', () => fixture((path) => {
  const first = createModelSelectionStore(path, models, models[0]);
  assert.equal(first.selectedModel(), models[0]);
  first.select(models[1]);
  const restarted = createModelSelectionStore(path, models, models[0]);
  assert.equal(restarted.selectedModel(), models[1]);
  restarted.select(models[0]);
  assert.equal(first.selectedModel(), models[0]);
}));

test('unregistered model requests cannot overwrite a previous choice', () => fixture((path) => {
  const store = createModelSelectionStore(path, models, models[0]);
  store.select(models[1]);
  const before = readFileSync(path);
  assert.throws(() => store.select('unregistered-model'), RangeError);
  assert.deepEqual(readFileSync(path), before);
}));

test('selection writes a private file atomically without credentials or leftover files', () => fixture((path) => {
  createModelSelectionStore(path, models, models[0]).select(models[1]);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { selectedModel: models[1] });
  assert.deepEqual(readdirSync(join(path, '..')), ['selection.json']);
}));

test('a removed model falls back but corrupt configuration is reported', () => fixture((path) => {
  writeFileSync(path, JSON.stringify({ selectedModel: 'removed-model' }));
  const store = createModelSelectionStore(path, models, models[0]);
  assert.equal(store.selectedModel(), models[0]);
  writeFileSync(path, 'invalid JSON');
  assert.throws(() => store.selectedModel(), SyntaxError);
}));

test('local browser origins follow the original Host despite Next URL canonicalization', async () => {
  for (const host of ['127.0.0.1:3000', 'localhost:3000']) {
    const request = new Request('http://localhost:3000/api/models', {
      method: 'PUT', headers: { host, origin: `http://${host}`, 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    // Invalid payload proves origin passed, without changing any configuration.
    assert.equal((await PUT(request)).status, 400);
  }
  const crossOrigin = new Request('http://localhost:3000/api/models', {
    method: 'PUT', headers: { host: '127.0.0.1:3000', origin: 'https://unrelated.example' },
    body: JSON.stringify({}),
  });
  assert.equal((await PUT(crossOrigin)).status, 403);
});
