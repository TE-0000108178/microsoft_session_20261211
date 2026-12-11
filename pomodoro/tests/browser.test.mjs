import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

let directory;
let executable;
let server;
let browser;
let baseURL;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'pomodoro-test-'));
  executable = join(directory, 'pomodoro');
  execFileSync('go', ['build', '-o', executable, '.']);
  server = spawn(executable, ['-addr', '127.0.0.1:0'], { stdio: ['ignore', 'ignore', 'pipe'] });
  baseURL = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Server did not start')), 20_000);
    server.stderr.on('data', (data) => {
      output += data.toString();
      const match = output.match(/Listening on (127\.0\.0\.1:\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(`http://${match[1]}`);
      }
    });
    server.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    server.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Server exited with ${code}: ${output}`));
    });
  });
  browser = await chromium.launch();
});

after(async () => {
  if (browser) await browser.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  if (executable) await unlink(executable).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (directory) await rmdir(directory);
});

test('実ブラウザで作業、復元、休憩を操作できる', async () => {
  const page = await browser.newPage();
  try {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.clock.install({ time: new Date('2026-01-02T10:00:00') });
    await page.goto(baseURL);
    const primary = page.locator('.button-primary');
    await primary.click();
    await page.clock.fastForward('00:30');
    assert.equal(await page.locator('.timer-time').textContent(), '24:30');
    await primary.click();
    await page.clock.fastForward('01:00');
    assert.equal(await page.locator('.timer-time').textContent(), '24:30');
    await page.reload();
    assert.equal(await primary.textContent(), '再開');
    await primary.click();
    await page.clock.fastForward('24:30');
    assert.equal(await page.locator('#timer-heading').textContent(), '作業完了');
    assert.equal(await page.locator('#completed-count').textContent(), '1');
    assert.equal(await page.locator('#focus-time').textContent(), '25分');
    await page.reload();
    assert.equal(await page.locator('#completed-count').textContent(), '1');
    await primary.click();
    assert.equal(await page.locator('#timer-heading').textContent(), '休憩中');
    await page.clock.fastForward('05:00');
    assert.equal(await page.locator('#timer-heading').textContent(), '休憩完了');
    assert.equal(await page.locator('#completed-count').textContent(), '1');
    assert.equal(await primary.textContent(), '作業を開始');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

test('狭い画面でもはみ出さず、キーボードで操作できる', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 680 } });
  try {
    await page.goto(baseURL);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), '開始');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#timer-heading').textContent(), '作業中');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.equal(await page.locator('.timer-ring-progress').evaluate((element) => getComputedStyle(element).stroke), 'rgb(112, 126, 232)');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#timer-heading').textContent(), '作業の準備');
    await page.setViewportSize({ width: 240, height: 680 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  } finally {
    await page.close();
  }
});
