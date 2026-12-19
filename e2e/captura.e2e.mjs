import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';
import { launchBrowser, openApp, signalText, startPreview, tempDir, writeY4m } from './helpers.mjs';

let preview;
let browser;

before(async () => {
  const dir = tempDir();
  const y4m = join(dir, 'barras.y4m');
  writeY4m(y4m, { width: 640, height: 360, fps: 30, frames: 60 });
  preview = await startPreview();
  browser = await launchBrowser(y4m);
});

after(async () => {
  await browser?.close();
  preview?.stop();
});

describe('conexão da placa', () => {
  test('conecta sozinho, mostra o tamanho e o FPS reais do sinal e só tem as abas que ficaram', async () => {
    const { page, context, errors } = await openApp(browser, preview.url);
    await page.waitForFunction(() => /640×360/.test(document.querySelector('[data-testid="studio-signal-spec"]')?.textContent ?? ''), null, { timeout: 15000 });
    const spec = await signalText(page);
    const fps = Number(/(\d+)fps/.exec(spec)?.[1]);
    assert.ok(fps >= 24 && fps <= 32, `FPS da fonte deveria ficar perto de 30, veio: ${spec}`);

    const size = await page.$eval('[data-testid="broadcast-preview-canvas"]', (c) => `${c.width}x${c.height}`);
    assert.equal(size, '640x360', 'o canvas deve ter o tamanho do sinal, não o do monitor');

    const tabs = await page.$$eval('[data-testid^="nav-tab-"]', (els) => els.map((e) => e.getAttribute('data-testid')));
    assert.deepEqual(tabs, ['nav-tab-studio', 'nav-tab-audio', 'nav-tab-recording', 'nav-tab-gallery']);
    const body = await page.evaluate(() => document.body.innerText);
    assert.doesNotMatch(body, /Streamer|Sobreposi|Só conversa|Volto já|Forçar Reconexão/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('não conecta sozinho quando o dispositivo não parece uma placa de captura', async () => {
    const { page, context } = await openApp(browser, preview.url, { label: 'Integrated Webcam' });
    await page.waitForTimeout(3000);
    const button = await page.locator('[data-testid="connect-capture-btn"]').textContent();
    assert.match(button, /Conectar/);
    await context.close();
  });

  test('desconectar à mão não reconecta sozinho', async () => {
    const { page, context } = await openApp(browser, preview.url);
    await page.waitForFunction(() => /Desconectar/.test(document.querySelector('[data-testid="connect-capture-btn"]')?.textContent ?? ''), null, { timeout: 15000 });
    await page.click('[data-testid="connect-capture-btn"]');
    await page.waitForTimeout(2500);
    assert.match(await page.locator('[data-testid="connect-capture-btn"]').textContent(), /Conectar/);
    await context.close();
  });

  test('depois de desconectar à mão, tirar e plugar a placa reconecta sozinho', async () => {
    const { page, context } = await openApp(browser, preview.url);
    const btn = page.locator('[data-testid="connect-capture-btn"]');
    await page.waitForFunction(() => /Desconectar/.test(document.querySelector('[data-testid="connect-capture-btn"]')?.textContent ?? ''), null, { timeout: 15000 });
    await btn.click();
    await page.waitForFunction(() => /Conectar/.test(document.querySelector('[data-testid="connect-capture-btn"]')?.textContent ?? ''));
    await page.evaluate(() => { window.__hideCaptureCard = true; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); });
    await page.waitForTimeout(800);
    assert.match(await btn.textContent(), /Conectar/);
    await page.evaluate(() => { window.__hideCaptureCard = false; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); });
    await page.waitForFunction(() => /Desconectar/.test(document.querySelector('[data-testid="connect-capture-btn"]')?.textContent ?? ''), null, { timeout: 10000 });
    await context.close();
  });

  test('Copiar diagnóstico põe versão, placa e FPS medido na área de transferência', async () => {
    const { page, context } = await openApp(browser, preview.url);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.waitForFunction(() => /640×360/.test(document.querySelector('[data-testid="studio-signal-spec"]')?.textContent ?? ''), null, { timeout: 15000 });
    await page.waitForTimeout(2500); // dá tempo da primeira medição de FPS (1 por segundo)
    await page.click('[data-testid="copy-diagnostics-btn"]');
    await page.waitForSelector('[data-testid="studio-stage-toast"]', { timeout: 5000 });
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(text, /Diagnóstico CapiView/);
    assert.match(text, /Versão do app: 0\.1\.99/);
    assert.match(text, /Placa: Game Capture HD60 S\+/);
    assert.match(text, /640×360/);
    assert.match(text, /FPS medido de verdade: (2\d|3\d)/);
    await context.close();
  });

  test('o glossário padrão aparece só como ícone ⓘ com o caminho do arquivo', async () => {
    const { page, context, errors } = await openApp(browser, preview.url);
    await page.waitForSelector('[data-testid="studio-telemetry-sidebar"]', { timeout: 15000 }).catch(async () => {
      await page.click('[data-testid="toggle-telemetry-sidebar-btn"]');
    });
    await page.click('[data-testid="inspector-tab-translate"]');
    const info = page.locator('[data-testid="translation-glossary-builtin-info"]');
    await info.waitFor({ state: 'visible', timeout: 10000 });
    // a caixa de digitação continua vazia: as regras do padrão não aparecem nela
    assert.equal(await page.inputValue('[data-testid="translation-glossary"]'), '');
    assert.match(await page.locator('[data-testid="translation-glossary-count"]').textContent(), /0 regras \+ 1\.\d{3} padrão/);
    // passar o mouse mostra onde está o arquivo
    const tip = page.locator('#translation-glossary-builtin-tip');
    assert.equal(await tip.isVisible(), false);
    await info.hover();
    await tip.waitFor({ state: 'visible', timeout: 3000 });
    assert.match(await page.locator('[data-testid="translation-glossary-builtin-path"]').textContent(), /CapiView\\resources\\glossario-padrao\.csv$/);
    assert.match(await tip.textContent(), /regras/);
    // o botão abre a pasta pelo comando do app
    await page.click('[data-testid="translation-glossary-builtin-open"]');
    const calls = await page.evaluate(() => window.__calls);
    const open = calls.find((c) => c.cmd === 'open_output_folder');
    assert.match(open.args.path, /CapiView\\resources$/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('as 6 abas do inspetor ficam todas visíveis dentro do painel, sem rolagem horizontal', async () => {
    const { page, context } = await openApp(browser, preview.url);
    for (const size of [{ width: 1280, height: 720 }, { width: 1600, height: 900 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(size);
      await page.waitForSelector('[data-testid="studio-telemetry-sidebar"]', { timeout: 15000 }).catch(async () => {
        await page.click('[data-testid="toggle-telemetry-sidebar-btn"]');
        await page.waitForSelector('[data-testid="studio-telemetry-sidebar"]', { timeout: 5000 });
      });
      const side = await page.locator('[data-testid="studio-telemetry-sidebar"]').boundingBox();
      for (const tab of ['quality', 'framegen', 'color', 'audio', 'display', 'translate']) {
        const box = await page.locator(`[data-testid="inspector-tab-${tab}"]`).boundingBox();
        assert.ok(box, `aba ${tab} deveria existir (${size.width}px)`);
        assert.ok(box.x >= side.x - 1 && box.x + box.width <= side.x + side.width + 1, `aba ${tab} cortada em ${size.width}px`);
        const text = (await page.locator(`[data-testid="inspector-tab-${tab}"]`).textContent()).trim();
        const clipped = await page.locator(`[data-testid="inspector-tab-${tab}"]`).evaluate((el) => el.scrollWidth > el.clientWidth + 1);
        assert.equal(clipped, false, `texto da aba "${text}" cortado em ${size.width}px`);
      }
      const overflowX = await page.locator('[role="tablist"][aria-label="Seções do painel do Studio"]').evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      assert.equal(overflowX, false);
    }
    await context.close();
  });

  test('tirar um print acende a borda e toca o som de câmera; dá para desligar o som', async () => {
    const { page, context } = await openApp(browser, preview.url, {
      init: () => {
        window.__shutterNodes = 0;
        const proto = window.AudioContext?.prototype;
        if (proto) {
          const original = proto.createBufferSource;
          proto.createBufferSource = function (...args) {
            window.__shutterNodes += 1;
            return original.apply(this, args);
          };
        }
      },
    });
    await page.waitForFunction(() => /640×360/.test(document.querySelector('[data-testid="studio-signal-spec"]')?.textContent ?? ''), null, { timeout: 15000 });
    assert.equal(await page.locator('[data-testid="screenshot-flash"]').count(), 0);
    await page.click('[data-testid="studio-screenshot-btn"]');
    const flash = page.locator('[data-testid="screenshot-flash"]');
    await flash.waitFor({ state: 'attached', timeout: 2000 });
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('[data-testid="screenshot-flash"]')).opacity) > 0.2, null, { timeout: 2000 });
    assert.ok((await page.evaluate(() => window.__shutterNodes)) >= 2, 'o som deveria tocar clique e claque');
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('[data-testid="screenshot-flash"]')).opacity) < 0.01, null, { timeout: 3000 });

    // desliga o som na aba Tela: o efeito visual continua, o som não toca mais
    await page.waitForSelector('[data-testid="studio-telemetry-sidebar"]', { timeout: 15000 }).catch(async () => {
      await page.click('[data-testid="toggle-telemetry-sidebar-btn"]');
    });
    await page.click('[data-testid="inspector-tab-display"]');
    await page.locator('[data-testid="shutter-sound-toggle"]').click();
    const before = await page.evaluate(() => window.__shutterNodes);
    await page.click('[data-testid="studio-screenshot-btn"]');
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('[data-testid="screenshot-flash"]')).opacity) > 0.2, null, { timeout: 2000 });
    assert.equal(await page.evaluate(() => window.__shutterNodes), before);
    await context.close();
  });

  test('em tela cheia o ponteiro some com o mouse parado e volta ao mexer; em janela não some', async () => {
    const { page, context } = await openApp(browser, preview.url);
    await page.waitForFunction(() => /640×360/.test(document.querySelector('[data-testid="studio-signal-spec"]')?.textContent ?? ''), null, { timeout: 15000 });
    // em janela o ponteiro nunca é escondido
    await page.mouse.move(400, 400);
    await page.waitForTimeout(3500);
    assert.equal(await page.locator('[data-cursor-hidden="true"]').count(), 0);

    await page.click('[data-testid="studio-fullscreen-btn"]');
    const hidden = page.locator('[data-cursor-hidden="true"]');
    await hidden.waitFor({ state: 'attached', timeout: 8000 });
    assert.equal(await hidden.evaluate((el) => getComputedStyle(el).cursor), 'none');
    // inclusive sobre botões, que têm cursor próprio
    const dockButtonCursor = await page.evaluate(() => {
      const btn = document.querySelector('[data-cursor-hidden="true"] button');
      return btn ? getComputedStyle(btn).cursor : 'none';
    });
    assert.equal(dockButtonCursor, 'none');

    // mexer o mouse traz o ponteiro de volta
    await page.mouse.move(300, 300);
    await page.mouse.move(520, 420, { steps: 5 });
    await page.waitForFunction(() => document.querySelector('[data-cursor-hidden="true"]') === null, null, { timeout: 2000 });
    // parado de novo, some outra vez
    await hidden.waitFor({ state: 'attached', timeout: 8000 });

    // sair da tela cheia devolve o ponteiro
    await page.evaluate(() => document.exitFullscreen());
    await page.waitForFunction(() => document.querySelector('[data-cursor-hidden="true"]') === null, null, { timeout: 3000 });
    await context.close();
  });

  test('o botão de forçar reconexão só tem ícone e continua acessível', async () => {
    const { page, context } = await openApp(browser, preview.url);
    const button = page.locator('[data-testid="force-reconnect-btn"]');
    assert.equal((await button.textContent()).trim(), '');
    assert.match(await button.getAttribute('aria-label'), /reconex/i);
    await context.close();
  });

  test('apaga do navegador as chaves antigas de transmissão ao abrir', async () => {
    const { page, context } = await openApp(browser, preview.url, {
      init: () => localStorage.setItem('pulsecast.streamPlatforms.v1', '[{"streamKey":"segredo"}]'),
    });
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => localStorage.getItem('pulsecast.streamPlatforms.v1')), null);
    await context.close();
  });
});

describe('capturas salvas em disco (Tauri simulado)', () => {
  test('o print é gravado em partes pela pasta de vídeos do app', async () => {
    const { page, context } = await openApp(browser, preview.url);
    await page.waitForFunction(() => /640×360/.test(document.querySelector('[data-testid="studio-signal-spec"]')?.textContent ?? ''), null, { timeout: 15000 });
    await page.click('[data-testid="studio-screenshot-btn"]');
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'save_media_finish'), null, { timeout: 10000 });
    const calls = await page.evaluate(() => window.__calls);
    const begin = calls.find((c) => c.cmd === 'save_media_begin');
    assert.match(begin.args.fileName, /\.(png|jpg|webp)$/);
    const bytes = calls.filter((c) => c.cmd === 'save_media_chunk').reduce((sum, c) => sum + (c.size ?? 0), 0);
    assert.ok(bytes > 1000, `o print deveria ter bytes, veio ${bytes}`);
    await context.close();
  });

  test('a gravação grava um vídeo de verdade em disco', async () => {
    const { page, context } = await openApp(browser, preview.url);
    await page.waitForFunction(() => /640×360/.test(document.querySelector('[data-testid="studio-signal-spec"]')?.textContent ?? ''), null, { timeout: 15000 });
    await page.locator('[data-testid="topbar-record-btn"]').dispatchEvent('click'); // sem esperar estabilidade visual: a CI renderiza por software e engasga durante a gravação
    await page.waitForTimeout(3000);
    await page.locator('[data-testid="topbar-record-btn"]').dispatchEvent('click'); // sem esperar estabilidade visual: a CI renderiza por software e engasga durante a gravação
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'save_media_finish'), null, { timeout: 45000 });
    const calls = await page.evaluate(() => window.__calls);
    const begin = calls.find((c) => c.cmd === 'save_media_begin');
    assert.match(begin.args.fileName, /\.(mkv|mp4|webm)$/);
    const bytes = calls.filter((c) => c.cmd === 'save_media_chunk').reduce((sum, c) => sum + (c.size ?? 0), 0);
    assert.ok(bytes > 3000, `a gravação deveria ter dados, veio ${bytes} bytes`);
    await context.close();
  });

  test('todas as abas do inspetor lateral abrem sem erro', async () => {
    const { page, context, errors } = await openApp(browser, preview.url);
    await page.waitForSelector('[data-testid="studio-telemetry-sidebar"]', { timeout: 15000 }).catch(async () => {
      await page.click('[data-testid="toggle-telemetry-sidebar-btn"]');
      await page.waitForSelector('[data-testid="studio-telemetry-sidebar"]', { timeout: 5000 });
    });
    for (const tab of ['quality', 'framegen', 'color', 'audio', 'display']) {
      await page.click(`[data-testid="inspector-tab-${tab}"]`);
      await page.waitForSelector(`[data-testid="inspector-panel-${tab}"]`, { timeout: 5000 });
    }
    assert.deepEqual(errors, []);
    await context.close();
  });
});
