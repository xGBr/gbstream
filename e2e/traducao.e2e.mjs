import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';
import { launchBrowser, openApp, openSettings, openStudio, startPreview, tempDir, waitForSignal, writeY4m } from './helpers.mjs';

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

const openTranslation = async (page) => {
  await openSettings(page);
  await page.locator('[data-testid="inspector-tab-translate"]').dispatchEvent('click');
  await page.waitForSelector('[data-testid="inspector-panel-translate"]', { timeout: 10000 });
};

const toastText = (page) => page.locator('[data-testid="hotkey-toast"]').textContent().catch(() => '');

/** Ocr e tradutor falsos: o modelo real não existe no navegador de teste. */
const fakeOcr = () => {
  window.__tauriOverrides = {
    ocr_status: async () => ({ supported: true, hasEnglish: true }),
    ocr_recognize: async () => ({
      lines: [{ text: 'Open the door', x: 20, y: 10, width: 200, height: 24 }],
    }),
  };
  window.__capiviewE2E = {
    createTranslator: async () => ({ translate: async (t) => `PT:${t}`, dispose() {} }),
  };
};

describe('tradução: pacotes, áreas fixas, traduzir agora e histórico', () => {
  test('pacotes de glossário: criar, editar separado do geral, renomear, ligar ao perfil e excluir', async () => {
    const { page, context } = await openApp(browser, preview.url);
    try {
      await waitForSignal(page);
      await openTranslation(page);

      await page.locator('[data-testid="translation-glossary"]').fill('Mushroom = Cogumelo');

      await page.locator('[data-testid="translation-pack-new"]').dispatchEvent('click');
      await page.locator('[data-testid="translation-pack-name"]').fill('Zelda');
      await page.locator('[data-testid="translation-pack-save"]').dispatchEvent('click');
      const select = page.locator('[data-testid="translation-pack-select"]');
      assert.equal(await select.locator('option:checked').textContent(), 'Zelda');

      // Passa a editar o pacote: a caixa começa vazia e não mexe no glossário geral
      assert.equal(await page.locator('[data-testid="translation-glossary"]').inputValue(), '');
      await page.locator('[data-testid="translation-glossary"]').fill('Rupee = Rúpia');
      await page.locator('[data-testid="translation-edit-general"]').dispatchEvent('click');
      assert.equal(await page.locator('[data-testid="translation-glossary"]').inputValue(), 'Mushroom = Cogumelo');
      await page.locator('[data-testid="translation-edit-pack"]').dispatchEvent('click');
      assert.equal(await page.locator('[data-testid="translation-glossary"]').inputValue(), 'Rupee = Rúpia');

      await page.locator('[data-testid="translation-pack-rename"]').dispatchEvent('click');
      await page.locator('[data-testid="translation-pack-name"]').fill('Zelda TOTK');
      await page.locator('[data-testid="translation-pack-save"]').dispatchEvent('click');
      assert.equal(await select.locator('option:checked').textContent(), 'Zelda TOTK');

      // Ligado ao perfil em uso: trocar para "Nenhum" e reaplicar o perfil traz o pacote de volta
      await page.locator('[data-testid="translation-pack-link"]').dispatchEvent('click');
      assert.match(await page.locator('[data-testid="translation-packs"]').textContent(), /Ligado ao perfil/);
      await select.selectOption('');
      assert.equal(await select.inputValue(), '');
      await page.locator('[data-testid="inspector-tab-quality"]').dispatchEvent('click');
      const profileBtn = page.locator('[data-testid^="console-profile-btn-"]').first();
      await profileBtn.dispatchEvent('click');
      await page.locator('[data-testid="inspector-tab-translate"]').dispatchEvent('click');
      assert.equal(
        await page.locator('[data-testid="translation-pack-select"] option:checked').textContent(),
        'Zelda TOTK'
      );

      await page.locator('[data-testid="translation-pack-delete"]').dispatchEvent('click');
      await page.locator('[data-testid="translation-pack-delete-yes"]').dispatchEvent('click');
      assert.equal(await page.locator('[data-testid="translation-pack-select"]').inputValue(), '');
      assert.equal(await page.locator('[data-testid="translation-glossary"]').inputValue(), 'Mushroom = Cogumelo');
    } finally {
      await context.close();
    }
  });

  test('áreas fixas: desenhar sobre o preview, listar, usar e remover', async () => {
    const { page, context } = await openApp(browser, preview.url);
    try {
      await waitForSignal(page);
      await openTranslation(page);
      assert.equal(await page.locator('[data-testid="translation-region"] option[value="custom"]').count(), 0);

      await page.locator('[data-testid="translation-region-draw"]').dispatchEvent('click');
      const overlay = page.locator('[data-testid="region-editor-overlay"]');
      await overlay.waitFor({ timeout: 8000 });
      const box = await overlay.boundingBox();
      assert.ok(box && box.width > 200);
      await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.9, { steps: 6 });
      await page.mouse.up();

      // Soltou o mouse: volta para as Configurações com a área já na lista e em uso
      await page.waitForSelector('[data-testid="translation-region-item"]', { timeout: 8000 });
      assert.equal(await page.locator('[data-testid="translation-region-item"]').count(), 1);
      assert.equal(await page.locator('[data-testid="translation-region"]').inputValue(), 'custom');

      await page.locator('[data-testid="translation-region-remove"]').dispatchEvent('click');
      assert.equal(await page.locator('[data-testid="translation-region-item"]').count(), 0);
      assert.notEqual(
        await page.locator('[data-testid="translation-region"]').inputValue(),
        'custom',
        'sem áreas, volta para uma região pronta'
      );
    } finally {
      await context.close();
    }
  });

  test('Traduzir a tela agora (Alt+Shift+T) lê uma vez, fixa o resultado e alimenta o histórico', async () => {
    const { page, context } = await openApp(browser, preview.url, { init: fakeOcr });
    try {
      await waitForSignal(page);
      await page.keyboard.press('Alt+Shift+T');
      await page.waitForFunction(
        () => /trecho traduzido/.test(document.querySelector('[data-testid="hotkey-toast"]')?.textContent ?? ''),
        null,
        { timeout: 15000 }
      );
      const calls = await page.evaluate(() => window.__calls.filter((c) => c.cmd === 'ocr_recognize').length);
      assert.equal(calls, 1, 'uma única leitura de OCR');

      // Aperte de novo: limpa a tradução fixada
      await page.waitForTimeout(300);
      await page.keyboard.press('Alt+Shift+T');
      await page.waitForFunction(
        () => /fixada removida/.test(document.querySelector('[data-testid="hotkey-toast"]')?.textContent ?? ''),
        null,
        { timeout: 8000 }
      );

      // O texto lido está no histórico e vira regra de glossário com um clique
      await openTranslation(page);
      const item = page.locator('[data-testid="translation-history-item"]').first();
      await item.waitFor({ timeout: 8000 });
      assert.match(await item.textContent(), /Open the door/);
      assert.match(await item.textContent(), /PT:Open the door/);
      await item.locator('[data-testid="translation-history-add"]').dispatchEvent('click');
      assert.match(await page.locator('[data-testid="translation-glossary"]').inputValue(), /Open the door = PT:Open the door/);

      // Corrigir antes de salvar
      await item.locator('[data-testid="translation-history-edit"]').dispatchEvent('click');
      await page.locator('[data-testid="translation-history-edit-input"]').fill('Abra a porta');
      await page.locator('[data-testid="translation-history-edit-save"]').dispatchEvent('click');
      const glossary = await page.locator('[data-testid="translation-glossary"]').inputValue();
      assert.match(glossary, /Open the door = Abra a porta/);
      assert.doesNotMatch(glossary, /PT:Open the door/, 'a correção substitui a regra anterior');

      // Botão da tela de tradução também dispara a leitura única
      await openStudio(page);
      await openTranslation(page);
      await page.locator('[data-testid="translate-now-btn"]').dispatchEvent('click');
      await page.waitForFunction(
        () => window.__calls.filter((c) => c.cmd === 'ocr_recognize').length >= 2,
        null,
        { timeout: 15000 }
      );
    } finally {
      await context.close();
    }
  });

  test('sem o app instalado avisa em vez de falhar em silêncio', async () => {
    const { page, context } = await openApp(browser, preview.url, { tauri: false });
    try {
      await waitForSignal(page);
      await page.keyboard.press('Alt+Shift+T');
      await page.waitForFunction(
        () => /só funciona no app instalado/.test(document.querySelector('[data-testid="hotkey-toast"]')?.textContent ?? ''),
        null,
        { timeout: 8000 }
      );
    } finally {
      await context.close();
    }
  });
});
