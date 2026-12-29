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

describe('atualização automática', () => {
  test('falha na instalação mostra o motivo e permite tentar de novo', async () => {
    let installs = 0;
    const { page, context } = await openApp(browser, preview.url, {
      init: () => {
        window.__installCalls = 0;
        window.__tauriOverrides = {
          check_app_update: () => Promise.resolve({ version: '9.9.9' }),
          install_app_update: () => {
            window.__installCalls += 1;
            return Promise.reject('request timed out');
          },
        };
      },
    });
    try {
      await page.locator('[data-testid="update-install-btn"]').waitFor({ timeout: 15000 });
      await page.locator('[data-testid="update-install-btn"]').click();
      const retry = page.locator('[data-testid="update-retry-btn"]');
      await retry.waitFor({ timeout: 10000 });
      const banner = await page.locator('[data-testid="update-banner"]').textContent();
      assert.match(banner, /Não foi possível atualizar sozinho/);
      assert.match(banner, /internet/);
      await retry.click();
      await page.waitForFunction(() => window.__installCalls >= 2, null, { timeout: 10000 });
      installs = await page.evaluate(() => window.__installCalls);
      assert.ok(installs >= 2);
    } finally {
      await context.close();
    }
  });
});

describe('progresso do download da atualização', () => {
  test('mostra a barra e a porcentagem enquanto baixa', async () => {
    const { page, context } = await openApp(browser, preview.url, {
      init: () => {
        window.__percent = 0;
        window.__tauriOverrides = {
          check_app_update: () => Promise.resolve({ version: '9.9.9' }),
          // A instalação "demora": o teste controla o andamento pelo get_update_progress
          install_app_update: () => new Promise(() => undefined),
          get_update_progress: () =>
            Promise.resolve({ downloaded: window.__percent, total: 100, percent: window.__percent }),
        };
      },
    });
    try {
      await page.locator('[data-testid="update-install-btn"]').waitFor({ timeout: 15000 });
      await page.locator('[data-testid="update-install-btn"]').click();
      await page.evaluate(() => { window.__percent = 42; });
      const bar = page.locator('[data-testid="update-progress"]');
      await bar.waitFor({ timeout: 5000 });
      await page.waitForFunction(
        () => document.querySelector('[data-testid="update-progress"]')?.getAttribute('aria-valuenow') === '42',
        null,
        { timeout: 5000 }
      );
      const banner = await page.locator('[data-testid="update-banner"]').textContent();
      assert.match(banner, /42%/);
      await page.evaluate(() => { window.__percent = 100; });
      await page.waitForFunction(
        () => /Instalando/.test(document.querySelector('[data-testid="update-banner"]')?.textContent ?? ''),
        null,
        { timeout: 5000 }
      );
    } finally {
      await context.close();
    }
  });
});

describe('medição do sistema', () => {
  test('o cabeçalho mostra CPU em todas as abas e a leitura do host continua em 2 s', async () => {
    const { page, context } = await openApp(browser, preview.url);
    try {
      for (const tab of ['studio', 'audio', 'recording', 'gallery', 'settings']) {
        await page.locator(`[data-testid="nav-tab-${tab}"]`).dispatchEvent('click');
        await page.waitForSelector('[data-testid="header-readout"]', { timeout: 5000 });
        const text = await page.locator('[data-testid="header-readout"]').textContent();
        assert.match(text, /CPU:/, `aba ${tab}: cabeçalho com CPU`);
      }
      const count = () =>
        page.evaluate(() => window.__calls.filter((c) => /get_system_metrics/i.test(c.cmd)).length);
      const before = await count();
      await page.waitForTimeout(4500);
      const delta = (await count()) - before;
      assert.ok(delta >= 1 && delta <= 4, `leitura do host a cada ~2 s (leituras em 4,5 s: ${delta})`);
    } finally {
      await context.close();
    }
  });
});
