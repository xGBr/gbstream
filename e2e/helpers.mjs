// Utilitários dos testes de navegador (câmera falsa gerada em código + app compilado).
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

/** Escreve um vídeo Y4M (4:2:0) que vira a "câmera" do Chromium: barras de cor com um bloco que anda. */
export function writeY4m(path, { width = 640, height = 360, fps = 30, frames = 60, pattern = 'bars' } = {}) {
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F${fps}:1 Ip A1:1 C420jpeg\n`);
  const chunks = [header];
  const cw = width / 2;
  const ch = height / 2;
  const barY = [180, 162, 131, 112, 84, 65, 35, 16];
  const barU = [128, 44, 156, 72, 184, 100, 212, 128];
  const barV = [128, 142, 44, 58, 198, 212, 114, 128];
  for (let f = 0; f < frames; f++) {
    const y = Buffer.alloc(width * height);
    const u = Buffer.alloc(cw * ch);
    const v = Buffer.alloc(cw * ch);
    if (pattern === 'black') {
      y.fill(16);
      u.fill(128);
      v.fill(128);
    } else {
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          y[row * width + col] = barY[Math.floor((col / width) * 8)];
        }
      }
      for (let row = 0; row < ch; row++) {
        for (let col = 0; col < cw; col++) {
          const bar = Math.floor((col / cw) * 8);
          u[row * cw + col] = barU[bar];
          v[row * cw + col] = barV[bar];
        }
      }
      // bloco branco que anda: garante que cada quadro é diferente
      const bx = Math.floor((f / frames) * (width - 40));
      for (let row = 20; row < 60; row++) for (let col = bx; col < bx + 40; col++) y[row * width + col] = 235;
    }
    chunks.push(Buffer.from('FRAME\n'), y, u, v);
  }
  writeFileSync(path, Buffer.concat(chunks));
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

/** Sobe o `vite preview` do app já compilado (rode `npx vite build` antes). */
export async function startPreview() {
  const port = await freePort();
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    stdio: 'ignore',
  });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return { url, stop: () => child.kill() };
    } catch {
      // ainda subindo
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error('vite preview não respondeu');
}

/** Abre o Chromium com a câmera falsa apontando para um Y4M. */
export async function launchBrowser(y4mPath) {
  return chromium.launch({
    executablePath: process.env.E2E_CHROMIUM || undefined,
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${y4mPath}`,
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
}

export function tempDir() {
  return mkdtempSync(join(tmpdir(), 'capiview-e2e-'));
}

/**
 * Abre uma página do app. `label` é o nome que o Windows daria à câmera falsa; `tauri` liga um
 * Tauri simulado que registra as chamadas em `window.__calls` (para ver o que seria salvo em disco).
 */
export async function openApp(browser, url, { label = 'Game Capture HD60 S+', tauri = true, init, initArg, csp } = {}) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await context.addInitScript(
    ({ label, tauri, glossaryText }) => {
      window.__deviceLabel = label;
      window.__calls = [];
      const original = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
      navigator.mediaDevices.enumerateDevices = async () => {
        const devices = await original();
        if (window.__hideCaptureCard) return devices.filter((d) => d.kind !== 'videoinput');
        return devices.map((d) =>
          d.kind === 'videoinput'
            ? { deviceId: d.deviceId, kind: d.kind, groupId: d.groupId, label: window.__deviceLabel, toJSON() { return this; } }
            : d
        );
      };
      if (tauri) {
        const dir = 'C:\\Users\\Teste\\Videos\\CapiView';
        window.__TAURI_INTERNALS__ = {
          transformCallback: () => 0,
          convertFileSrc: (p) => 'asset://' + encodeURIComponent(p),
          invoke: (cmd, args) => {
            const size = args && typeof args.byteLength === 'number' ? args.byteLength : undefined;
            window.__calls.push({ cmd, args: size === undefined ? args : undefined, size });
            const override = window.__tauriOverrides && window.__tauriOverrides[cmd];
            if (override) return override(args);
            if (cmd === 'get_app_version') return Promise.resolve('0.1.99');
            if (cmd === 'list_media') return Promise.resolve([]);
            if (cmd === 'get_builtin_glossary') {
              return Promise.resolve({
                text: glossaryText,
                path: 'C:\\Users\\Teste\\AppData\\Local\\CapiView\\resources\\glossario-padrao.csv',
                folder: 'C:\\Users\\Teste\\AppData\\Local\\CapiView\\resources',
              });
            }
            if (cmd === 'save_media_begin') {
              return Promise.resolve({ token: 1, path: dir + '\\' + args.fileName, fileName: args.fileName });
            }
            return Promise.resolve(null);
          },
        };
      }
    },
    { label, tauri, glossaryText: readFileSync(join(process.cwd(), 'src-tauri/resources/glossario-padrao.csv'), 'utf8') }
  );
  if (init) await context.addInitScript(init, initArg);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  if (csp) {
    // simula a política de segurança do app instalado e anota qualquer bloqueio
    await context.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
      });
    });
    await page.route('**/*', async (route) => {
      if (route.request().resourceType() !== 'document') return route.continue();
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': csp } });
    });
  }
  await page.goto(url);
  return { page, context, errors };
}

/** Texto do cabeçalho: "FPS: 30 • CPU: 1.2% • 360p30". */
export const signalText = (page) =>
  page.locator('[data-testid="header-readout"]').first().textContent();

/** Espera a placa simulada (640x360) conectar: o cabeçalho informa o tamanho real do sinal. */
export const waitForSignal = (page, size = '640x360', timeout = 15000) =>
  page.waitForFunction(
    (expected) => document.querySelector('[data-testid="header-readout"]')?.getAttribute('data-signal') === expected,
    size,
    { timeout }
  );

/** Abre a aba Configurações (o painel lateral agora mora lá). */
export async function openSettings(page) {
  await page.locator('[data-testid="nav-tab-settings"]').dispatchEvent('click'); // a CI renderiza por software
  await page.waitForSelector('[data-testid="settings-panels"]', { timeout: 15000 });
}

/** Volta para a Captura USB. */
export async function openStudio(page) {
  await page.locator('[data-testid="nav-tab-studio"]').dispatchEvent('click');
  await page.waitForSelector('[data-testid="studio-screenshot-btn"]', { state: 'visible', timeout: 15000 });
}
