import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { chromium } from 'playwright';

// サブディレクトリ配信と、未保存ツールを開いたときのURLを再現する。
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml'
};
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const file = pathname.slice('/tools/'.length) + (pathname.endsWith('/') ? 'index.html' : '');
  if (!pathname.startsWith('/tools/') || !types[extname(file)] || !/^[\w/-]+\.[a-z]+$/.test(file)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const content = await readFile(new URL('../' + file, import.meta.url));
    response.writeHead(200, { 'Content-Type': types[extname(file)] }).end(content);
  } catch {
    response.writeHead(404).end();
  }
});

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseURL = `http://127.0.0.1:${server.address().port}/tools/`;
  const context = await browser.newContext({ baseURL, reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
  context.setDefaultTimeout(10000);
  const page = await context.newPage();
  await page.goto('./');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.goto('tools/hose-length/');
  await page.getByRole('link', { name: 'ツール一覧へ戻る' }).click();
  await page.locator('#toolListTitle').waitFor();
  assert.equal(page.url(), baseURL);
  await context.setOffline(false);
  console.log('OK  圏外で未保存ツールから一覧へ戻れる');

  await page.goto('tools/jan-scanner/');
  const other = await context.newPage();
  await other.goto('tools/jan-scanner/');
  await page.fill('#manualInput', '4901234567894');
  await page.click('#addBtn');
  await page.locator('.item .jan').waitFor();
  await Promise.all([other.waitForEvent('close'), other.close({ runBeforeUnload: true })]);
  // 元のタブの終了時に再保存される可能性があるため、新規タブで確認する。
  const reader = await context.newPage();
  await reader.goto('tools/jan-scanner/');
  assert.equal(await reader.textContent('#count'), '1');
  assert.equal(await reader.textContent('.item .jan'), '4901234567894');
  await reader.close();
  console.log('OK  未編集の別タブを閉じてもJANが残る');

  await page.goto('tools/markup-calculator/');
  await page.click('#costInput');
  await page.keyboard.type('700');
  await page.click('#rateInput');
  await page.keyboard.type('30');
  assert.equal(await page.textContent('#resultAmount'), '1,000');
  assert.match(await page.textContent('#resultDetail'), /端数なし/);
  console.log('OK  値入率30%で仕入れ700円の販売価格が1,000円になる');

  await page.goto('tools/wood-cut-planner/');
  await page.locator('.sheet-tab-item').first().waitFor();
  await page.click('#cutSvg .piece-rect');
  await page.fill('#cutOffsetInput', '100');
  await page.click('#applyCutButton');
  await page.locator('#cutSvg').scrollIntoViewIfNeeded();
  const { x, y, scale } = await page.locator('#cutSvg .cut-hit').evaluate(line => {
    const rect = line.getBoundingClientRect();
    return { x: rect.x, y: rect.y + rect.height / 2, scale: line.getScreenCTM().a };
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 1, y);
  await page.mouse.up();
  assert.equal(Number(await page.inputValue('#cutOffsetInput')), 100 + Math.round(1 / scale));
  console.log('OK  図面に余白があってもカット線はドラッグした分だけ移動する');

  await page.goto('tools/pesticide-search/');
  await page.waitForFunction(() => !!globalThis.PesticideApp);
  const matches = await page.evaluate(() => {
    const row = (id, crop) => [id, '用途', '種類', 'テスト商品' + id, '登録者', crop, '対象', '', '', '', '', '', '', ''];
    const source = row('A', '作物(品種Aを除く)');
    indexRows([source, row('B', source[5]), row('C', '作物'), row('D', '作物(品種Bを除く)')]);
    return equivalentProducts(source).map(candidate => candidate[0]);
  });
  assert.deepEqual(matches, ['B']);
  console.log('OK  同等品候補では作物の除外条件も照合する');
} finally {
  await browser.close();
  server.close();
}
