import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';
import { launchBrowser, openApp, startPreview, tempDir, writeY4m } from './helpers.mjs';

let preview;
let browser;

before(async () => {
  const dir = tempDir();
  writeY4m(join(dir, 'barras.y4m'), { width: 640, height: 360, fps: 30, frames: 60 });
  preview = await startPreview();
  browser = await launchBrowser(join(dir, 'barras.y4m'));
});

after(async () => {
  await browser?.close();
  preview?.stop();
});

const waitSignal = (page) =>
  page.waitForFunction(
    () => /640×360/.test(document.querySelector('[data-testid="studio-signal-spec"]')?.textContent ?? ''),
    null,
    { timeout: 15000 }
  );

describe('galeria e capturas na sessão', () => {
  test('com 150 arquivos mostra 60 por vez e só carrega miniaturas de vídeo perto da tela', async () => {
    const { page, context } = await openApp(browser, preview.url, {
      init: () => {
        const dir = 'C:\\Users\\Teste\\Videos\\CapiView';
        const files = Array.from({ length: 150 }, (_, i) => ({
          path: `${dir}\\clip-${String(i).padStart(3, '0')}.mp4`,
          dir,
          fileName: `clip-${String(i).padStart(3, '0')}.mp4`,
          sizeBytes: 2_000_000,
          createdMs: 1_800_000_000_000 - i * 1000,
        }));
        window.__tauriOverrides = { list_media: () => Promise.resolve(files) };
      },
    });
    await waitSignal(page);
    await page.click('[data-testid="nav-tab-gallery"]');
    await page.waitForSelector('[data-testid^="gallery-item-"]', { timeout: 10000 });
    assert.equal(await page.locator('[data-testid^="gallery-item-"]').count(), 60);
    const videos = await page.locator('[data-testid^="gallery-item-"] video').count();
    assert.ok(videos < 40, `só os vídeos perto da tela deveriam carregar, vieram ${videos}`);
    await page.click('[data-testid="gallery-show-more"]');
    assert.equal(await page.locator('[data-testid^="gallery-item-"]').count(), 120);
    await context.close();
  });

  test('renomear um print tirado nesta sessão atualiza o endereço da imagem', async () => {
    const { page, context } = await openApp(browser, preview.url, {
      init: () => {
        window.__tauriOverrides = { rename_media: (args) => Promise.resolve(args.newName) };
      },
    });
    await waitSignal(page);
    await page.click('[data-testid="studio-screenshot-btn"]');
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'save_media_finish'), null, { timeout: 10000 });
    await page.click('[data-testid="nav-tab-gallery"]');
    await page.waitForSelector('[data-testid^="gallery-item-"] img', { timeout: 10000 });
    await page.click('[data-testid="gallery-rename-btn"]');
    await page.fill('[data-testid="gallery-rename-input"]', 'meu-print.png');
    await page.press('[data-testid="gallery-rename-input"]', 'Enter');
    await page.waitForFunction(
      () => [...document.querySelectorAll('[data-testid^="gallery-item-"] img')].some((i) => i.src.includes('meu-print.png')),
      null,
      { timeout: 5000 }
    );
    await context.close();
  });

  test('parar a gravação em outra aba cria uma única sessão', async () => {
    const { page, context } = await openApp(browser, preview.url);
    await waitSignal(page);
    await page.locator('[data-testid="topbar-record-btn"]').dispatchEvent('click');
    await page.waitForTimeout(1500);
    // sem esperar estabilidade visual: a CI renderiza por software e a página nunca "assenta" durante a gravação
    await page.locator('[data-testid="nav-tab-gallery"]').dispatchEvent('click');
    await page.waitForTimeout(1500);
    await page.locator('[data-testid="topbar-record-btn"]').dispatchEvent('click');
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'save_media_finish'), null, { timeout: 45000 });
    await page.waitForTimeout(1500);
    assert.equal(await page.locator('[data-testid^="gallery-item-"]').count(), 1);
    await context.close();
  });

  test('ao abrir, o app fecha arquivos que ficaram abertos de uma janela anterior', async () => {
    const { page, context } = await openApp(browser, preview.url);
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'close_orphan_media'), null, { timeout: 10000 });
    await context.close();
  });
});

describe('glossário', () => {
  test('Limpar pede confirmação dentro da tela, sem a janela do sistema', async () => {
    const { page, context } = await openApp(browser, preview.url);
    const dialogs = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await waitSignal(page);
    await page.click('[data-testid="inspector-tab-translate"]');
    await page.fill('[data-testid="translation-glossary"]', 'Start Game = Iniciar jogo;');
    await page.click('[data-testid="translation-glossary-clear"]');
    await page.waitForSelector('[data-testid="translation-glossary-clear-confirm"]');
    await page.click('[data-testid="translation-glossary-clear-no"]');
    assert.equal(await page.inputValue('[data-testid="translation-glossary"]'), 'Start Game = Iniciar jogo;');
    await page.click('[data-testid="translation-glossary-clear"]');
    await page.click('[data-testid="translation-glossary-clear-yes"]');
    assert.equal(await page.inputValue('[data-testid="translation-glossary"]'), '');
    assert.deepEqual(dialogs, []);
    await context.close();
  });
});
