import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';
import { launchBrowser, openApp, openSettings, startPreview, tempDir, waitForSignal, writeY4m } from './helpers.mjs';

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

const click = (page, id) => page.locator(`[data-testid="${id}"]`).dispatchEvent('click');

/** Guarda os nós de áudio criados para o teste poder olhar os valores deles. */
function spyAudio() {
  // O app só captura áudio de uma entrada que pareça a da placa: a de teste ganha o nome dela
  const enumerate = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
  navigator.mediaDevices.enumerateDevices = async () =>
    (await enumerate()).map((d) =>
      d.kind === 'audioinput' && d.label === 'Fake Audio Input 1'
        ? { deviceId: d.deviceId, kind: d.kind, groupId: d.groupId, label: 'Game Capture HD60 S+ Audio', toJSON() { return this; } }
        : d
    );
  window.__compressors = [];
  window.__biquads = [];
  const proto = window.AudioContext.prototype;
  const makeComp = proto.createDynamicsCompressor;
  proto.createDynamicsCompressor = function () {
    const node = makeComp.call(this);
    window.__compressors.push(node);
    return node;
  };
  const makeBiquad = proto.createBiquadFilter;
  proto.createBiquadFilter = function () {
    const node = makeBiquad.call(this);
    window.__biquads.push(node);
    return node;
  };
}

const openAudioTab = async (page) => {
  await waitForSignal(page, '320x180');
  await openSettings(page);
  await page.locator('[data-testid="inspector-tab-audio"]').dispatchEvent('click');
  await page.waitForSelector('[data-testid="monitor-audio-section"]', { timeout: 15000 });
};

describe('som para ouvir: Modo Noite e equalizador', () => {
  test('o áudio do monitor ganha o EQ e os ajustes chegam aos nós de verdade', async () => {
    const { page, context } = await openApp(browser, preview.url, { init: spyAudio });
    await openAudioTab(page);
    // Três filtros do EQ (graves, médios, agudos) ficam no caminho do monitor desde o início
    const types = await page.evaluate(() => window.__biquads.map((b) => b.type));
    assert.deepEqual(types, ['lowshelf', 'peaking', 'highshelf']);

    // Sem o EQ ligado os filtros passam o som sem mexer
    assert.deepEqual(await page.evaluate(() => window.__biquads.map((b) => b.gain.value)), [0, 0, 0]);

    await click(page, 'toggle-eq');
    await page.waitForSelector('[data-testid="eq-preset-voice"]');
    await click(page, 'eq-preset-voice'); // graves -3, médios +4, agudos +1
    await page.waitForFunction(
      () => Math.abs(window.__biquads[1].gain.value - 4) < 0.05 && Math.abs(window.__biquads[0].gain.value + 3) < 0.05,
      null,
      { timeout: 10000 }
    );
    assert.ok(Math.abs((await page.evaluate(() => window.__biquads[2].gain.value)) - 1) < 0.05);

    // Desligar o EQ volta tudo a zero, sem perder o que estava marcado
    await click(page, 'toggle-eq');
    await page.waitForFunction(() => window.__biquads.every((b) => Math.abs(b.gain.value) < 0.05), null, { timeout: 10000 });
    await context.close();
  });

  test('Modo Noite ajusta o compressor do áudio conforme o nível escolhido', async () => {
    const { page, context } = await openApp(browser, preview.url, { init: spyAudio });
    await openAudioTab(page);
    const nightNode = () =>
      page.evaluate(() => {
        // Todos os compressores do áudio do monitor, com os valores que estão valendo
        return window.__compressors.map((c) => ({ t: c.threshold.value, r: c.ratio.value, k: c.knee.value }));
      });
    const before = await nightNode();
    await click(page, 'toggle-night-mode');
    await click(page, 'night-level-strong');
    await page.waitForFunction(
      () => window.__compressors.some((c) => Math.abs(c.threshold.value + 38) < 0.5 && Math.abs(c.ratio.value - 8) < 0.2),
      null,
      { timeout: 10000 }
    );
    await click(page, 'night-level-soft');
    await page.waitForFunction(
      () => window.__compressors.some((c) => Math.abs(c.threshold.value + 26) < 0.5 && Math.abs(c.ratio.value - 3) < 0.2),
      null,
      { timeout: 10000 }
    );
    assert.ok(before.length >= 2, 'o compressor do Modo Noite existe desde o início');
    await context.close();
  });

  test('o que foi escolhido continua depois de reabrir o app', async () => {
    const { page, context } = await openApp(browser, preview.url);
    await openAudioTab(page);
    await click(page, 'toggle-night-mode');
    await click(page, 'night-level-strong');
    await click(page, 'toggle-eq');
    await page.waitForFunction(
      () => {
        try {
          const saved = JSON.parse(localStorage.getItem('capiview.monitorAudio.v1') ?? '{}');
          return saved.nightMode === true && saved.nightLevel === 'strong' && saved.eqEnabled === true;
        } catch {
          return false;
        }
      },
      null,
      { timeout: 10000 }
    );
    await page.reload();
    await openAudioTab(page);
    assert.equal(await page.locator('[data-testid="toggle-night-mode"]').getAttribute('aria-checked'), 'true');
    assert.equal(await page.locator('[data-testid="toggle-eq"]').getAttribute('aria-checked'), 'true');
    assert.equal(await page.locator('[data-testid="night-level-strong"]').getAttribute('aria-checked'), 'true');

    await click(page, 'monitor-audio-reset');
    await page.waitForFunction(
      () => document.querySelector('[data-testid="toggle-night-mode"]')?.getAttribute('aria-checked') === 'false',
      null,
      { timeout: 10000 }
    );
    await context.close();
  });
});
