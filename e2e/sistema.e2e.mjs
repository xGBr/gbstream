import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';
import { launchBrowser, openApp, openSettings, startPreview, tempDir, waitForSignal, writeY4m } from './helpers.mjs';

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

const calls = (page, cmd) =>
  page.evaluate((c) => window.__calls.filter((x) => x.cmd === c).map((x) => x.args), cmd);

describe('janela e sistema', () => {
  test('mini-player: Alt+C encolhe a janela, esconde a barra e o botão Voltar restaura', async () => {
    const { page, context } = await openApp(browser, preview.url);
    try {
      await waitForSignal(page);
      assert.ok(await page.locator('[data-testid="studio-record-btn"]').isVisible());
      await page.keyboard.press('Alt+c');
      await page.locator('[data-testid="compact-bar"]').waitFor({ timeout: 5000 });
      assert.equal(await page.locator('[data-testid="studio-record-btn"]').count(), 0, 'sem barra de ferramentas');
      assert.equal(await page.locator('[data-testid="header-readout"]').count(), 0, 'sem cabeçalho');
      assert.ok((await calls(page, 'set_compact_window')).some((a) => a.enabled === true));
      assert.ok((await calls(page, 'set_always_on_top')).some((a) => a.value === true), 'mini-player fica no topo');

      await page.locator('[data-testid="compact-restore-btn"]').dispatchEvent('click');
      await page.locator('[data-testid="studio-record-btn"]').waitFor({ timeout: 5000 });
      assert.ok((await calls(page, 'set_compact_window')).some((a) => a.enabled === false));
      const lastTop = (await calls(page, 'set_always_on_top')).at(-1);
      assert.equal(lastTop.value, false, 'volta a não ficar no topo');
    } finally {
      await context.close();
    }
  });

  test('Alt+↑ e Alt+↓ mudam o volume de 5 em 5 e mostram o valor', async () => {
    const { page, context } = await openApp(browser, preview.url);
    try {
      await waitForSignal(page);
      await page.keyboard.press('Alt+ArrowUp');
      await page.getByText('Volume: 95%').waitFor({ timeout: 4000 });
      await page.waitForTimeout(250);
      await page.keyboard.press('Alt+ArrowDown');
      await page.getByText('Volume: 90%').waitFor({ timeout: 4000 });
    } finally {
      await context.close();
    }
  });

  test('roda do mouse no mini-player muda o volume', async () => {
    const { page, context } = await openApp(browser, preview.url);
    try {
      await waitForSignal(page);
      await page.keyboard.press('Alt+c');
      await page.locator('[data-testid="compact-bar"]').waitFor({ timeout: 5000 });
      await page.mouse.move(600, 400);
      await page.mouse.wheel(0, -100);
      await page.getByText(/Volume: \d+%/).waitFor({ timeout: 4000 });
    } finally {
      await context.close();
    }
  });

  test('atalhos globais: ligar registra as teclas no sistema e desligar limpa', async () => {
    const { page, context } = await openApp(browser, preview.url, {
      init: () => {
        window.__tauriOverrides = { set_global_hotkeys: () => Promise.resolve([]) };
      },
    });
    try {
      assert.equal((await calls(page, 'set_global_hotkeys')).length, 0, 'desligado por padrão: nada é registrado');
      await openSettings(page);
      await page.locator('[data-testid="inspector-tab-display"]').dispatchEvent('click').catch(() => undefined);
      const toggle = page.locator('[data-testid="toggle-global-hotkeys"]');
      await toggle.waitFor({ timeout: 5000 });
      await toggle.dispatchEvent('click');
      await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'set_global_hotkeys'), null, { timeout: 5000 });
      const first = (await calls(page, 'set_global_hotkeys')).at(-1);
      const ids = first.entries.map((e) => e.id);
      assert.ok(ids.includes('toggleRecording'));
      assert.equal(first.entries.find((e) => e.id === 'toggleRecording').accelerator, 'F9');
      assert.ok(!ids.includes('toggleFullscreen'));
      await toggle.dispatchEvent('click');
      await page.waitForFunction(
        () => window.__calls.filter((c) => c.cmd === 'set_global_hotkeys').at(-1)?.args?.entries?.length === 0,
        null,
        { timeout: 5000 }
      );
    } finally {
      await context.close();
    }
  });

  test('o Wake Lock é pedido quando a placa entrega sinal', async () => {
    const { page, context } = await openApp(browser, preview.url, {
      init: () => {
        window.__wakeRequests = 0;
        Object.defineProperty(navigator, 'wakeLock', {
          configurable: true,
          value: {
            request: () => {
              window.__wakeRequests += 1;
              return Promise.resolve({ release: () => Promise.resolve(), addEventListener: () => undefined });
            },
          },
        });
      },
    });
    try {
      await waitForSignal(page);
      await page.waitForFunction(() => window.__wakeRequests >= 1, null, { timeout: 5000 });
    } finally {
      await context.close();
    }
  });
});
