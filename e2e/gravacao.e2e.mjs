import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';
import { launchBrowser, openApp, startPreview, tempDir, waitForSignal, writeY4m } from './helpers.mjs';

let preview;
let browser;

before(async () => {
  const dir = tempDir();
  writeY4m(join(dir, 'barras.y4m'), { width: 320, height: 180, fps: 30, frames: 60 });
  preview = await startPreview();
  browser = await launchBrowser(join(dir, 'barras.y4m'));
});

after(async () => {
  await browser?.close();
  preview?.stop();
});

const DIR = 'C:\\Users\\Teste\\Videos\\CapiView';
const click = (page, id) =>
  page.evaluate((t) => document.querySelector(`[data-testid="${t}"]`)?.click(), id);
// Durante a gravação a CI renderiza por software e os esperadores do Playwright (que usam quadros de animação) travam:
// aqui se consulta a página por intervalo fixo e se lê o texto direto do DOM.
const waitFor = (page, id) =>
  page.waitForFunction((t) => !!document.querySelector(`[data-testid="${t}"]`), id, { polling: 200, timeout: 90000 });
const textOf = (page, id) =>
  page.evaluate((t) => document.querySelector(`[data-testid="${t}"]`)?.textContent ?? null, id);
const pressed = (page, value) =>
  page.waitForFunction(
    (v) => document.querySelector('[data-testid="studio-rec-pause-btn"]')?.getAttribute('aria-pressed') === v,
    value,
    { polling: 200, timeout: 90000 }
  );

describe('pausar e marcar a gravação', () => {
  test('pausa congela o contador, retoma volta e os marcadores vão salvos ao lado do vídeo', async () => {
    const { page, context } = await openApp(browser, preview.url);
    try {
      await waitForSignal(page, '320x180');
      await click(page, 'studio-record-btn');
      await waitFor(page, 'studio-rec-pause-btn');
      assert.equal(await textOf(page, 'studio-rec-bookmark-count'), null);

      await page.waitForTimeout(1000);
      await click(page, 'studio-rec-bookmark-btn');
      await waitFor(page, 'studio-rec-bookmark-count');
      assert.equal(await textOf(page, 'studio-rec-bookmark-count'), '1');

      await click(page, 'studio-rec-pause-btn');
      await pressed(page, 'true');
      const state = await textOf(page, 'status-bar');
      assert.match(state, /pausada/i);
      await page.waitForTimeout(1800);
      assert.equal(await textOf(page, 'status-bar'), state, 'o contador não pode andar pausado');

      await click(page, 'studio-rec-pause-btn');
      await pressed(page, 'false');
      await page.waitForTimeout(800);
      await click(page, 'studio-record-btn');
      await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'save_media_finish'), null, { timeout: 90000 });
      await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'save_media_bookmarks'), null, { timeout: 20000 });
      const saved = await page.evaluate(() => window.__calls.find((c) => c.cmd === 'save_media_bookmarks').args);
      assert.equal(saved.marks.length, 1);
      assert.ok(saved.marks[0] >= 0, `marcador inválido: ${saved.marks[0]}`);
      assert.match(saved.fileName, /\.(mkv|mp4|webm)$/);
    } finally {
      await context.close();
    }
  });

  test('os atalhos Alt+R e Alt+K pausam e marcam', async () => {
    const { page, context } = await openApp(browser, preview.url);
    try {
      await waitForSignal(page, '320x180');
      await page.keyboard.press('Alt+k'); // sem gravação não faz nada
      assert.equal(await textOf(page, 'studio-rec-pause-btn'), null);
      await click(page, 'studio-record-btn');
      await waitFor(page, 'studio-rec-pause-btn');
      await page.waitForTimeout(800);
      await page.keyboard.press('Alt+k');
      await waitFor(page, 'studio-rec-bookmark-count');
      await page.keyboard.press('Alt+r');
      await pressed(page, 'true');
      await click(page, 'studio-record-btn'); // parar com a gravação pausada fecha o arquivo normalmente
      await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'save_media_finish'), null, { timeout: 90000 });
    } finally {
      await context.close();
    }
  });
});

describe('galeria: marcadores, lote, tamanho, apagar e converter', () => {
  const files = [
    { fileName: 'jogo-grande.mkv', sizeBytes: 300 * 1024 * 1024, createdMs: 1_800_000_003_000, bookmarks: [12.3, 40] },
    { fileName: 'jogo-medio.mkv', sizeBytes: 60 * 1024 * 1024, createdMs: 1_800_000_002_000 },
    { fileName: 'print.png', sizeBytes: 2 * 1024 * 1024, createdMs: 1_800_000_001_000 },
  ];
  const open = async () => {
    const { page, context } = await openApp(browser, preview.url, {
      init: (payload) => {
        const dir = 'C:\\Users\\Teste\\Videos\\CapiView';
        const list = payload.map((f) => ({ ...f, dir, path: `${dir}\\${f.fileName}` }));
        window.__deleted = [];
        window.__tauriOverrides = {
          list_media: () => Promise.resolve(list),
          delete_media: (args) => {
            window.__deleted.push(...args.fileNames);
            return Promise.resolve({ deleted: args.fileNames, failed: [] });
          },
        };
      },
      initArg: files,
    });
    await waitForSignal(page, '320x180');
    await click(page, 'nav-tab-gallery');
    await page.waitForSelector('[data-testid^="gallery-item-"]', { timeout: 10000 });
    return { page, context };
  };
  const itemId = async (page, name) =>
    page.evaluate(
      (n) =>
        [...document.querySelectorAll('[data-testid^="gallery-item-"]')]
          .find((el) => el.textContent.includes(n))
          ?.getAttribute('data-testid'),
      name
    );

  test('o vídeo com marcadores mostra os pontos e cada um leva até aquele segundo', async () => {
    const { page, context } = await open();
    await page.locator(`[data-testid="${await itemId(page, 'jogo-grande.mkv')}"]`).dispatchEvent('click');
    await page.waitForSelector('[data-testid="gallery-bookmarks"]');
    const secs = await page.$$eval('[data-testid="gallery-bookmark-chip"]', (els) => els.map((e) => e.dataset.seconds));
    assert.deepEqual(secs, ['12.3', '40']);
    await page.locator(`[data-testid="${await itemId(page, 'jogo-medio.mkv')}"]`).dispatchEvent('click');
    assert.equal(await page.locator('[data-testid="gallery-bookmarks"]').count(), 0, 'vídeo sem marcadores não mostra a faixa');
    await context.close();
  });

  test('filtro por tamanho mostra só os arquivos grandes', async () => {
    const { page, context } = await open();
    assert.equal(await page.locator('[data-testid^="gallery-item-"]').count(), 3);
    await page.selectOption('[data-testid="gallery-size-filter"]', '200');
    assert.equal(await page.locator('[data-testid^="gallery-item-"]').count(), 1);
    await page.selectOption('[data-testid="gallery-size-filter"]', '50');
    assert.equal(await page.locator('[data-testid^="gallery-item-"]').count(), 2);
    await context.close();
  });

  test('selecionar em lote e apagar do disco só apaga depois de confirmar', async () => {
    const { page, context } = await open();
    await page.selectOption('[data-testid="gallery-size-filter"]', '50');
    await click(page, 'gallery-select-mode-btn');
    await click(page, 'gallery-select-all-btn');
    assert.match(await page.locator('[data-testid="gallery-batch-count"]').innerText(), /^2 marcado/);
    await click(page, 'gallery-batch-delete-btn');
    await page.waitForSelector('[data-testid="gallery-delete-confirm"]');
    await click(page, 'gallery-delete-cancel-btn');
    assert.deepEqual(await page.evaluate(() => window.__deleted), []);
    assert.equal(await page.locator('[data-testid^="gallery-item-"]').count(), 2);

    await click(page, 'gallery-batch-delete-btn');
    await click(page, 'gallery-delete-confirm-btn');
    await page.waitForFunction(() => window.__deleted.length === 2, null, { timeout: 5000 });
    assert.deepEqual((await page.evaluate(() => window.__deleted)).sort(), ['jogo-grande.mkv', 'jogo-medio.mkv']);
    await page.selectOption('[data-testid="gallery-size-filter"]', '0');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid^="gallery-item-"]').length === 1);
    await context.close();
  });

  test('"Tirar da Galeria" não apaga nada do disco', async () => {
    const { page, context } = await open();
    await click(page, 'gallery-select-mode-btn');
    await page.locator(`[data-testid="${await itemId(page, 'print.png')}"]`).dispatchEvent('click');
    await click(page, 'gallery-batch-remove-btn');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid^="gallery-item-"]').length === 2);
    assert.deepEqual(await page.evaluate(() => window.__deleted), []);
    await context.close();
  });

  test('converter um PNG cria um JPG novo e mantém o original', async () => {
    const { page, context } = await openApp(browser, preview.url, {
      init: () => {
        // No app instalado o Rust entrega os bytes da foto; aqui a foto é desenhada na hora
        window.__tauriOverrides = {
          read_media_image: async () => {
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 36;
            canvas.getContext('2d').fillRect(0, 0, 64, 36);
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
            return blob.arrayBuffer();
          },
        };
      },
    });
    await waitForSignal(page, '320x180');
    await click(page, 'studio-screenshot-btn');
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'save_media_finish'), null, { timeout: 10000 });
    await click(page, 'nav-tab-gallery');
    await page.waitForSelector('[data-testid="gallery-convert-jpg-btn"]', { timeout: 10000 });
    assert.equal(await page.locator('[data-testid="gallery-convert-webp-btn"]').count(), 1);
    await click(page, 'gallery-convert-jpg-btn');
    await page.waitForFunction(
      () => document.querySelector('[data-testid="gallery-selected-filename"]')?.textContent?.endsWith('.jpg'),
      null,
      { timeout: 10000 }
    );
    assert.equal(await page.locator('[data-testid^="gallery-item-"]').count(), 2, 'o PNG original continua na lista');
    // Já é JPG: não oferece converter para o mesmo formato
    assert.equal(await page.locator('[data-testid="gallery-convert-jpg-btn"]').count(), 0);
    await context.close();
  });
});
