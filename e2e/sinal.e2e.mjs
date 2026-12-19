import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';
import { launchBrowser, openApp, startPreview, tempDir, writeY4m } from './helpers.mjs';

let preview;
let blackBrowser;
let barsBrowser;

before(async () => {
  const dir = tempDir();
  writeY4m(join(dir, 'preto.y4m'), { width: 640, height: 360, fps: 30, frames: 60, pattern: 'black' });
  writeY4m(join(dir, 'barras.y4m'), { width: 640, height: 360, fps: 30, frames: 60 });
  preview = await startPreview();
  blackBrowser = await launchBrowser(join(dir, 'preto.y4m'));
  barsBrowser = await launchBrowser(join(dir, 'barras.y4m'));
});

after(async () => {
  await blackBrowser?.close();
  await barsBrowser?.close();
  preview?.stop();
});

describe('aviso de sinal sem imagem', () => {
  test('imagem preta por alguns segundos mostra o aviso', async () => {
    const { page, context } = await openApp(blackBrowser, preview.url, {
      // limites curtos só para o teste não demorar 45 s
      init: () => { window.__capiviewSignalTiming = { blackAfterSeconds: 4, frozenAfterSeconds: 3 }; },
    });
    const notice = page.locator('[data-testid="signal-health-notice"]');
    await notice.waitFor({ state: 'visible', timeout: 25000 });
    assert.equal(await notice.getAttribute('data-health'), 'black');
    assert.match(await notice.textContent(), /preta/i);
    assert.match(await notice.textContent(), /carregamento/i);
    await context.close();
  });

  test('com os limites de verdade, 10 s de preto (tela de carregamento) não avisa', async () => {
    const { page, context } = await openApp(blackBrowser, preview.url);
    await page.waitForFunction(() => /640×360/.test(document.querySelector('[data-testid="studio-signal-spec"]')?.textContent ?? ''), null, { timeout: 15000 });
    await page.waitForTimeout(10000);
    assert.equal(await page.locator('[data-testid="signal-health-notice"]').count(), 0);
    await context.close();
  });

  test('imagem normal não mostra aviso', async () => {
    const { page, context } = await openApp(barsBrowser, preview.url);
    await page.waitForFunction(() => /640×360/.test(document.querySelector('[data-testid="studio-signal-spec"]')?.textContent ?? ''), null, { timeout: 15000 });
    await page.waitForTimeout(8000);
    assert.equal(await page.locator('[data-testid="signal-health-notice"]').count(), 0);
    await context.close();
  });
});
