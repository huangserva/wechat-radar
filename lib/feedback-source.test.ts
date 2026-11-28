import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';

// Dedicated test process: every path points at this isolated fixture.
const root = mkdtempSync(join(tmpdir(), 'radar-feedback-fixture-'));
process.env.WECHAT_RADAR_DATA_DIR = join(root, 'radar');
process.env.WECHAT_RADAR_WECHAT_ASSISTANT_DIR = join(root, 'assistant');
mkdirSync(process.env.WECHAT_RADAR_WECHAT_ASSISTANT_DIR);
const path = join(process.env.WECHAT_RADAR_WECHAT_ASSISTANT_DIR, 'assistant.db');

test('configured assistant path, missing table and absent inference remain honest', async t => {
  const { loadFeedbackData } = await import('./feedback-source');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(loadFeedbackData().available, false);
  const db = new Database(path);
  db.exec('CREATE TABLE unrelated(id INTEGER)');
  assert.equal(loadFeedbackData().available, false);
  db.exec('CREATE TABLE push_feedback(id INTEGER, push_time TEXT, push_type TEXT, content_summary TEXT, priority TEXT)');
  db.prepare('INSERT INTO push_feedback VALUES(?,?,?,?,?)').run(1, '2026-10-05T10:00:00+08:00', 'synthetic', '合成历史推送', 'normal');
  const data = loadFeedbackData();
  assert.equal(data.available, true); assert.equal(data.total, 1);
  assert.equal(data.by_action.unknown, 1); assert.equal(data.by_action.acted, 0);
  assert.equal(data.recent[0].inferred_action, null);
  assert.deepEqual(db.prepare('SELECT COUNT(*) AS n FROM push_feedback').get(), { n: 1 });
  assert.equal(data.recent[0].content_summary, '合成历史推送');
  db.close();
});
