import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { mountApp } from './app.js';

const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');

function documentForTest() {
  return new JSDOM(html, { url: 'http://localhost:8080/' }).window.document;
}

test('タイマーの初期状態と読み上げ用の残り時間を表示する', () => {
  const document = documentForTest();
  const timer = document.querySelector('section[aria-labelledby="timer-heading"]');

  assert.ok(timer);
  assert.equal(document.documentElement.lang, 'ja');
  assert.equal(timer.querySelector('#timer-heading')?.textContent.trim(), '作業の準備');
  assert.equal(timer.querySelector('.timer-time')?.textContent.trim(), '25:00');
  assert.equal(timer.querySelector('[role="img"]')?.getAttribute('aria-label'), '残り時間 25分');
  assert.ok(timer.querySelector('svg circle.timer-ring-progress'));
});

test('画面から開始、一時停止、再開、リセットできる', () => {
  const document = documentForTest();
  let now = 0;
  const app = mountApp(document, { now: () => now, schedule: () => 1, cancel: () => {} });
  const primary = document.querySelector('.button-primary');
  const reset = document.querySelector('.button-secondary');
  primary.click();
  assert.equal(primary.textContent, '一時停止');
  now = 30_000;
  app.tick();
  assert.equal(document.querySelector('.timer-time').textContent, '24:30');
  primary.click();
  now = 60_000;
  app.tick();
  assert.equal(document.querySelector('.timer-time').textContent, '24:30');
  primary.click();
  now = 70_000;
  app.tick();
  assert.equal(document.querySelector('.timer-time').textContent, '24:20');
  reset.click();
  assert.equal(document.querySelector('.timer-time').textContent, '25:00');
  assert.equal(primary.textContent, '開始');
  app.destroy();
});

test('今日の進捗をゼロから表示する', () => {
  const document = documentForTest();
  const progress = document.querySelector('section[aria-labelledby="progress-heading"]');

  assert.ok(progress);
  assert.equal(progress.querySelector('#progress-heading')?.textContent.trim(), '今日の進捗');
  const stats = [...progress.querySelectorAll('.progress-stats > div')].map((stat) => ({
    value: stat.querySelector('.progress-value')?.textContent.trim(),
    label: stat.querySelector('.progress-label')?.textContent.trim(),
  }));
  assert.deepEqual(stats, [
    { value: '0', label: '完了' },
    { value: '0分', label: '集中時間' },
  ]);
});

test('作業完了後に休憩を手動で開始できる', () => {
  const document = documentForTest();
  let now = 0;
  const app = mountApp(document, { now: () => now, schedule: () => 1, cancel: () => {} });
  const primary = document.querySelector('.button-primary');
  primary.click();
  now = 25 * 60 * 1000;
  app.tick();
  assert.equal(document.querySelector('#timer-heading').textContent, '作業完了');
  assert.equal(primary.textContent, '休憩を開始');
  assert.equal(document.querySelector('#completed-count').textContent, '1');
  assert.equal(document.querySelector('#focus-time').textContent, '25分');
  primary.click();
  assert.equal(document.querySelector('#timer-heading').textContent, '休憩中');
  assert.equal(document.querySelector('.timer-time').textContent, '05:00');
  now += 5 * 60 * 1000;
  app.tick();
  assert.equal(document.querySelector('#completed-count').textContent, '1');
  assert.equal(primary.textContent, '作業を開始');
  app.destroy();
});

test('ページを閉じた間の完了を復元し、繰り返し復元しても二重計上しない', () => {
  const first = documentForTest();
  const storage = first.defaultView.localStorage;
  let now = 1000;
  const options = {
    now: () => now,
    schedule: () => 1,
    cancel: () => {},
    createId: () => 'work-1',
    getStorage: () => storage,
  };
  const app = mountApp(first, options);
  first.querySelector('.button-primary').click();
  app.destroy();

  now += 25 * 60_000 + 30_000;
  const second = documentForTest();
  const restored = mountApp(second, options);
  assert.equal(second.querySelector('#timer-heading').textContent, '作業完了');
  assert.equal(second.querySelector('#completed-count').textContent, '1');
  assert.equal(second.querySelector('#focus-time').textContent, '25分');
  const saved = JSON.parse(storage.getItem('pomodoro.state.v1'));
  assert.equal(saved.records[0].completedAt, 1000 + 25 * 60_000);
  restored.destroy();

  const third = documentForTest();
  const again = mountApp(third, options);
  assert.equal(third.querySelector('#completed-count').textContent, '1');
  assert.equal(JSON.parse(storage.getItem('pomodoro.state.v1')).records.length, 1);
  again.destroy();
});

test('一時停止中の残り時間を再表示後も維持する', () => {
  const first = documentForTest();
  const storage = first.defaultView.localStorage;
  let now = 0;
  const options = {
    now: () => now,
    schedule: () => 1,
    cancel: () => {},
    createId: () => 'work-1',
    getStorage: () => storage,
  };
  const app = mountApp(first, options);
  first.querySelector('.button-primary').click();
  now = 30_000;
  first.querySelector('.button-primary').click();
  app.destroy();

  now = 120_000;
  const second = documentForTest();
  const restored = mountApp(second, options);
  assert.equal(second.querySelector('.timer-time').textContent, '24:30');
  assert.equal(second.querySelector('.button-primary').textContent, '再開');
  second.querySelector('.button-primary').click();
  now += 10_000;
  restored.tick();
  assert.equal(second.querySelector('.timer-time').textContent, '24:20');
  restored.destroy();
});

test('不正な保存データは上書きせず、復元エラーを表示する', (t) => {
  t.mock.method(console, 'error', () => {});
  const document = documentForTest();
  const storage = document.defaultView.localStorage;
  storage.setItem('pomodoro.state.v1', '{"status":"running"}');
  const app = mountApp(document, { schedule: () => 1, cancel: () => {} });
  assert.match(document.querySelector('#storage-error').textContent, /復元できません/);
  assert.equal(document.querySelector('#storage-error').hidden, false);
  assert.equal(document.querySelector('.button-primary').disabled, true);
  assert.equal(storage.getItem('pomodoro.state.v1'), '{"status":"running"}');
  app.destroy();
});

test('ストレージにアクセスできない場合は操作を無効にして復元エラーを表示する', (t) => {
  t.mock.method(console, 'error', () => {});
  const document = documentForTest();
  const app = mountApp(document, {
    schedule: () => 1,
    cancel: () => {},
    getStorage: () => { throw new Error('storage unavailable'); },
  });
  assert.match(document.querySelector('#storage-error').textContent, /復元できません/);
  assert.equal(document.querySelector('.button-primary').disabled, true);
  assert.equal(document.querySelector('.button-secondary').disabled, true);
  app.destroy();
});

test('複数の作業の集中時間を時間と分で表示する', () => {
  const document = documentForTest();
  const now = new Date(2026, 0, 2, 12).getTime();
  const records = Array.from({ length: 4 }, (_, index) => ({
    id: `work-${index}`, completedAt: now - index * 1000, durationMs: 25 * 60_000,
  }));
  document.defaultView.localStorage.setItem('pomodoro.state.v1', JSON.stringify({
    mode: 'work', status: 'ready', remainingMs: 25 * 60_000, endsAt: null, sessionId: null, records,
  }));
  const app = mountApp(document, { now: () => now, schedule: () => 1, cancel: () => {} });
  assert.equal(document.querySelector('#completed-count').textContent, '4');
  assert.equal(document.querySelector('#focus-time').textContent, '1時間40分');
  app.destroy();
});

test('保存失敗を表示し、後の保存が成功すればエラーを解除する', (t) => {
  t.mock.method(console, 'error', () => {});
  const document = documentForTest();
  let fail = true;
  const storage = {
    getItem: () => null,
    setItem: () => {
      if (fail) throw new Error('storage unavailable');
    },
  };
  const app = mountApp(document, {
    now: () => 0,
    schedule: () => 1,
    cancel: () => {},
    createId: () => 'work-1',
    getStorage: () => storage,
  });
  document.querySelector('.button-primary').click();
  assert.match(document.querySelector('#storage-error').textContent, /保存できません/);
  assert.equal(document.querySelector('#storage-error').hidden, false);
  fail = false;
  document.querySelector('.button-primary').click();
  assert.equal(document.querySelector('#storage-error').hidden, true);
  app.destroy();
});
