import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';
import { launchBrowser, openApp, startPreview, tempDir, writeY4m } from './helpers.mjs';

let preview;
let browser;

before(async () => {
  const dir = tempDir();
  writeY4m(join(dir, 'barras.y4m'), { width: 640, height: 360, fps: 30, frames: 30 });
  preview = await startPreview();
  browser = await launchBrowser(join(dir, 'barras.y4m'));
});

after(async () => {
  await browser?.close();
  preview?.stop();
});

describe('abertura do app', () => {
  test('não depende de nenhum site externo (fontes vêm embutidas)', async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const external = [];
    page.on('request', (req) => {
      const { hostname } = new URL(req.url());
      if (hostname !== '127.0.0.1' && hostname !== 'localhost' && !req.url().startsWith('data:') && !req.url().startsWith('blob:')) {
        external.push(req.url());
      }
    });
    await page.goto(preview.url);
    await page.waitForSelector('[data-testid="nav-tab-studio"]', { timeout: 15000 });
    assert.deepEqual(external, []);
    await context.close();
  });

  test('as fontes do app carregam localmente', async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(preview.url);
    await page.waitForSelector('[data-testid="nav-tab-studio"]', { timeout: 15000 });
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      const ok = (family) => document.fonts.check(`16px "${family}"`) && [...document.fonts].some((f) => f.family.replace(/"/g, '') === family && f.status === 'loaded');
      return { dm: ok('DM Sans'), jakarta: ok('Plus Jakarta Sans'), mono: ok('JetBrains Mono') };
    });
    assert.deepEqual(loaded, { dm: true, jakarta: true, mono: true });
    await context.close();
  });

  test('o HTML já abre com fundo escuro e mini-abertura, sem tela branca', async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    // só o HTML cru, sem rodar o JavaScript do app
    await page.route('**/*.js', (route) => route.abort());
    await page.goto(preview.url, { waitUntil: 'domcontentloaded' });
    const info = await page.evaluate(() => ({
      bg: getComputedStyle(document.documentElement).backgroundColor,
      splash: document.getElementById('capiview-splash')?.textContent ?? '',
    }));
    assert.equal(info.bg, 'rgb(7, 10, 15)');
    assert.match(info.splash, /CAPIVIEW/);
    await context.close();
  });

  test('o app mostra a janela (Tauri) só depois de desenhar a interface', async () => {
    const { page, context } = await openApp(browser, preview.url);
    await page.waitForSelector('[data-testid="nav-tab-studio"]', { timeout: 15000 });
    await page.waitForFunction(() => (window.__calls ?? []).some((c) => c.cmd === 'show_main_window'), null, { timeout: 5000 });
    const calls = await page.evaluate(() => window.__calls.map((c) => c.cmd));
    assert.equal(calls.filter((c) => c === 'show_main_window').length, 1);
    // a interface já estava desenhada e a mini-abertura foi substituída
    assert.equal(await page.locator('#capiview-splash').count(), 0);
    await context.close();
  });
});
