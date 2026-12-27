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

describe('medição do sistema', () => {
  test('só mede CPU/RAM nas telas que mostram o resultado (Captura e Configurações)', async () => {
    const hidden = await openApp(browser, preview.url, {
      init: () => {
        localStorage.setItem('pulsecast.perfOverlay.v1', 'false');
      },
    });
    // fora da Captura e das Configurações ninguém vê o número: não mede
    await hidden.page.locator('[data-testid="nav-tab-gallery"]').dispatchEvent('click');
    const visible = await openApp(browser, preview.url);
    try {
      await hidden.page.waitForTimeout(3500);
      await visible.page.waitForTimeout(3500);
      const count = (page) =>
        page.evaluate(() => window.__calls.filter((c) => /get_system_metrics/i.test(c.cmd)).length);
      const afterLeaving = await count(hidden.page);
      await hidden.page.waitForTimeout(3500);
      assert.equal(await count(hidden.page), afterLeaving, 'na Galeria: sem novas leituras');
      assert.ok((await count(visible.page)) >= 1, 'visível: lê o sistema');
    } finally {
      await hidden.context.close();
      await visible.context.close();
    }
  });
});
