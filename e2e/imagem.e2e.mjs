import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';
import { launchBrowser, openApp, openSettings, openStudio, startPreview, tempDir, waitForSignal, writeY4m } from './helpers.mjs';

let preview;
let browser;
let browserSmall;
let dir;

before(async () => {
  dir = tempDir();
  writeY4m(join(dir, 'barras.y4m'), { width: 640, height: 360, fps: 30, frames: 30 });
  writeY4m(join(dir, 'pequeno.y4m'), { width: 320, height: 180, fps: 30, frames: 30 });
  preview = await startPreview();
  browser = await launchBrowser(join(dir, 'barras.y4m'));
  browserSmall = await launchBrowser(join(dir, 'pequeno.y4m'));
});

after(async () => {
  await browser?.close();
  await browserSmall?.close();
  preview?.stop();
});

const canvasPixel = (page, fx, fy) =>
  page.evaluate(
    ({ fx, fy }) => {
      const c = document.querySelector('[data-testid="broadcast-preview-canvas"]');
      const d = c.getContext('2d').getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data;
      return [d[0], d[1], d[2]];
    },
    { fx, fy }
  );
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

/** Brilho forte: a imagem ajustada fica bem diferente do sinal original. */
const brightImage = () => {
  localStorage.setItem(
    'pulsecast.imageConfig.v1',
    JSON.stringify({ preset: 'custom', brightness: 160, contrast: 100, saturate: 100 })
  );
};

const waitToast = (page, pattern, timeout = 15000) =>
  page.waitForFunction(
    (src) => new RegExp(src).test(document.querySelector('[data-testid="hotkey-toast"]')?.textContent ?? ''),
    pattern,
    { timeout }
  );

describe('imagem: comparador, modo retrô e perfil pelo sinal', () => {
  test('segurar Alt+O mostra o sinal original e soltar volta ao ajustado', async () => {
    const { page, context } = await openApp(browser, preview.url, { init: brightImage });
    try {
      await waitForSignal(page);
      await page.waitForTimeout(500);
      const adjusted = await canvasPixel(page, 0.3, 0.5);

      await page.keyboard.down('Alt');
      await page.keyboard.down('o');
      await page.waitForTimeout(500);
      const original = await canvasPixel(page, 0.3, 0.5);
      assert.ok(dist(adjusted, original) > 40, `original ${original} deveria ser bem diferente de ${adjusted}`);

      await page.keyboard.up('o');
      await page.keyboard.up('Alt');
      await page.waitForTimeout(500);
      assert.ok(dist(await canvasPixel(page, 0.3, 0.5), adjusted) < 12, 'soltou: volta ao ajustado');
    } finally {
      await context.close();
    }
  });

  test('Alt+D divide a tela: esquerda original, direita ajustada', async () => {
    const { page, context } = await openApp(browser, preview.url, { init: brightImage });
    try {
      await waitForSignal(page);
      await page.waitForTimeout(500);
      const leftBefore = await canvasPixel(page, 0.3, 0.5);
      const rightBefore = await canvasPixel(page, 0.7, 0.5);

      await page.keyboard.press('Alt+d');
      await waitToast(page, 'antes \\| depois ligado');
      await page.waitForTimeout(500);
      assert.ok(dist(await canvasPixel(page, 0.3, 0.5), leftBefore) > 40, 'lado esquerdo virou o original');
      assert.ok(dist(await canvasPixel(page, 0.7, 0.5), rightBefore) < 12, 'lado direito segue ajustado');

      await page.keyboard.press('Alt+d');
      await waitToast(page, 'Comparador desligado');
      await page.waitForTimeout(500);
      assert.ok(dist(await canvasPixel(page, 0.3, 0.5), leftBefore) < 12);
    } finally {
      await context.close();
    }
  });

  test('o menu Filtros tem o botão de segurar e a divisória, e o comparador some ao gravar', async () => {
    const { page, context } = await openApp(browser, preview.url, { init: brightImage });
    try {
      await waitForSignal(page);
      await page.locator('[data-testid="studio-filters-btn"]').dispatchEvent('click');
      await page.locator('[data-testid="compare-hold-btn"]').waitFor({ timeout: 5000 });
      await page.locator('[data-testid="compare-split-toggle"]').check();
      await page.locator('[data-testid="compare-split-pos"]').waitFor({ timeout: 3000 });
      await page.waitForTimeout(400);
      const splitRight = await canvasPixel(page, 0.3, 0.5);

      await page.keyboard.press('Escape');
      await page.locator('[data-testid="studio-record-btn"]').dispatchEvent('click');
      await page.waitForTimeout(900);
      // Gravando: o comparador sai de cena e a imagem volta a ser a ajustada
      const recording = await canvasPixel(page, 0.3, 0.5);
      assert.ok(dist(recording, splitRight) > 40, 'durante a gravação não há metade original');
      await page.locator('[data-testid="studio-record-btn"]').dispatchEvent('click');
    } finally {
      await context.close();
    }
  });

  test('modo retrô: escala inteira com pixels nítidos e linhas de varredura', async () => {
    const { page, context } = await openApp(browserSmall, preview.url);
    try {
      await waitForSignal(page, '320x180');
      assert.equal(await page.locator('[data-testid="broadcast-preview-canvas"]').getAttribute('data-integer-scale'), null);

      await openSettings(page);
      await page.locator('[data-testid="inspector-tab-display"]').dispatchEvent('click');
      await page.locator('[data-testid="toggle-integer-scaling"]').dispatchEvent('click');
      await page.locator('[data-testid="scanlines-slider"]').fill('60');
      await openStudio(page);

      const canvas = page.locator('[data-testid="broadcast-preview-canvas"]');
      await page.waitForFunction(
        () => document.querySelector('[data-testid="broadcast-preview-canvas"]')?.getAttribute('data-integer-scale'),
        null,
        { timeout: 8000 }
      );
      const k = Number(await canvas.getAttribute('data-integer-scale'));
      assert.ok(k >= 2, `fator ${k}`);
      const box = await canvas.boundingBox();
      assert.ok(Math.abs(box.width - 320 * k) < 1 && Math.abs(box.height - 180 * k) < 1, `${box.width}x${box.height} com fator ${k}`);
      assert.equal(await canvas.evaluate((el) => getComputedStyle(el).imageRendering), 'pixelated');
      assert.equal(await page.locator('[data-testid="scanlines-overlay"]').count(), 1);

      await openSettings(page);
      await page.locator('[data-testid="inspector-tab-display"]').dispatchEvent('click');
      await page.locator('[data-testid="scanlines-slider"]').fill('0');
      await openStudio(page);
      assert.equal(await page.locator('[data-testid="scanlines-overlay"]').count(), 0);

      await openSettings(page);
      await page.locator('[data-testid="inspector-tab-display"]').dispatchEvent('click');
      await page.locator('[data-testid="toggle-integer-scaling"]').dispatchEvent('click');
      await openStudio(page);
      assert.equal(await canvas.getAttribute('data-integer-scale'), null, 'desligado volta ao encaixe normal');
    } finally {
      await context.close();
    }
  });

  test('perfil ligado ao sinal entra sozinho com aviso, e Alt+Shift+P passa para o próximo perfil', async () => {
    const { page, context } = await openApp(browser, preview.url);
    try {
      await waitForSignal(page);
      await openSettings(page);
      await page.locator('[data-testid="inspector-tab-quality"]').dispatchEvent('click');
      const buttons = page.locator('[data-testid^="console-profile-btn-"]');
      await buttons.nth(1).waitFor({ timeout: 8000 });
      const secondId = (await buttons.nth(1).getAttribute('data-testid')).replace('console-profile-btn-', '');
      const secondName = (await buttons.nth(1).locator('span').first().textContent()).trim();
      // O sinal de teste é 640x360 (480p ou menos)
      await page.locator(`[data-testid="profile-signal-${secondId}"]`).selectOption('sd');

      await page.reload();
      await waitForSignal(page);
      await waitToast(page, `Sinal 480p ou menos detectado · Perfil aplicado: ${secondName}`, 20000);

      // Troca rápida: o próximo perfil da lista
      await page.waitForTimeout(2600);
      await page.keyboard.press('Alt+Shift+P');
      await waitToast(page, 'Perfil aplicado: ');
    } finally {
      await context.close();
    }
  });
});
