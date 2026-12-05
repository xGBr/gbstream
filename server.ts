import express from 'express';
import http from 'node:http';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import tls from 'node:tls';
import path from 'node:path';
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import JSZip from 'jszip';

const PORT = 3000;
const ROOT_DIR = process.cwd();

interface TauriFileEntry {
  path: string;
  language: string;
  content: string;
  description: string;
}

const TAURI_FILE_MANIFEST: Array<{ relPath: string; language: string; description: string }> = [
  {
    relPath: 'src-tauri/Cargo.toml',
    language: 'toml',
    description: 'Dependências Rust (Tauri v2, Tokio, Tungstenite, Nokhwa UVC, CPAL áudio).',
  },
  {
    relPath: 'src-tauri/tauri.conf.json',
    language: 'json',
    description: 'Configuração da janela minimalista e empacotador de instaladores (NSIS, WiX, DMG, AppImage).',
  },
  {
    relPath: 'src-tauri/src/main.rs',
    language: 'rust',
    description: 'Ponto de entrada Tauri com comandos IPC para captura, multi-stream, chat e overlays.',
  },
  {
    relPath: 'src-tauri/src/capture.rs',
    language: 'rust',
    description: 'Detecção automática de Elgato HD60 S+ via UVC (vídeo) e UAC 48kHz (áudio).',
  },
  {
    relPath: 'src-tauri/src/stream.rs',
    language: 'rust',
    description: 'Pipeline único de codificação GPU (NVENC/VideoToolbox/x264) com FFmpeg tee multi-RTMP.',
  },
  {
    relPath: 'src-tauri/src/chat.rs',
    language: 'rust',
    description: 'Cliente WebSocket assíncrono para Twitch IRC em tempo real.',
  },
  {
    relPath: 'src-tauri/src/overlays.rs',
    language: 'rust',
    description: 'Serialização de sobreposições de texto e geração de filtros drawtext.',
  },
  {
    relPath: 'src-tauri/capabilities/default.json',
    language: 'json',
    description: 'Permissões de segurança Tauri v2 para eventos e janela principal.',
  },
  {
    relPath: 'src-tauri/build.rs',
    language: 'rust',
    description: 'Script de compilação padrão Tauri v2.',
  },
  {
    relPath: 'src-tauri/build-windows.cmd',
    language: 'batch',
    description: 'Atalho Windows (.cmd) que executa o build-windows.ps1 sem bloqueio de ExecutionPolicy.',
  },
  {
    relPath: 'src-tauri/build-windows.ps1',
    language: 'powershell',
    description: 'Script PowerShell para compilar os instaladores Windows (.exe NSIS e .msi WiX).',
  },
  {
    relPath: 'src-tauri/release-workflow.yml',
    language: 'yaml',
    description: 'Workflow GitHub Actions para compilar instaladores .exe, .msi, .dmg e .AppImage.',
  },
  {
    relPath: 'src-tauri/README-TAURI.md',
    language: 'markdown',
    description: 'Documentação de build local e boas práticas para Elgato HD60 S+.',
  },
];

function readCpuTimesSnapshot() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user +
      cpu.times.nice +
      cpu.times.sys +
      cpu.times.idle +
      cpu.times.irq;
  }
  return {
    idle,
    total,
    cores: cpus.length || 1,
    model: cpus[0]?.model?.trim() || 'CPU',
  };
}

let lastCpuSnapshot = readCpuTimesSnapshot();
let lastCpuSampleMs = Date.now();
let smoothedCpuPercent = 0;

async function readMemoryUsageMb(): Promise<{
  totalMb: number;
  usedMb: number;
  percent: number;
}> {
  const totalBytes = os.totalmem();
  const totalMb = Math.max(1, Math.round(totalBytes / (1024 * 1024)));
  let availableBytes = os.freemem();

  if (process.platform === 'linux') {
    try {
      const meminfo = await fs.readFile('/proc/meminfo', 'utf-8');
      const totalMatch = /^MemTotal:\s+(\d+)\s+kB/m.exec(meminfo);
      const availMatch = /^MemAvailable:\s+(\d+)\s+kB/m.exec(meminfo);
      if (totalMatch && availMatch) {
        const procTotalMb = Math.max(1, Math.round(Number(totalMatch[1]) / 1024));
        const procAvailMb = Math.max(0, Math.round(Number(availMatch[1]) / 1024));
        const procUsedMb = Math.max(0, procTotalMb - procAvailMb);
        return {
          totalMb: procTotalMb,
          usedMb: procUsedMb,
          percent: Math.min(100, Math.max(0, Math.round((procUsedMb / procTotalMb) * 100))),
        };
      }
    } catch {
      // Fallback para os.freemem()
    }
  }

  const usedBytes = Math.max(0, totalBytes - availableBytes);
  const usedMb = Math.round(usedBytes / (1024 * 1024));
  const percent = Math.min(100, Math.max(0, Math.round((usedBytes / totalBytes) * 100)));
  return { totalMb, usedMb, percent };
}

async function checkFfmpegAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('ffmpeg', ['-version'], { timeout: 2500 }, (err) => {
      resolve(!err);
    });
  });
}

function probeTcpOrTlsHost(
  protocol: 'rtmp' | 'rtmps',
  host: string,
  port: number,
  timeoutMs = 4000
): Promise<{ reachable: boolean; latencyMs?: number; detail: string }> {
  return new Promise((resolve) => {
    const start = Date.now();
    let settled = false;
    const finish = (reachable: boolean, detail: string) => {
      if (settled) return;
      settled = true;
      resolve({
        reachable,
        latencyMs: reachable ? Date.now() - start : undefined,
        detail,
      });
    };

    const socket =
      protocol === 'rtmps'
        ? tls.connect({ host, port, servername: host, rejectUnauthorized: true })
        : net.connect({ host, port });

    socket.setTimeout(timeoutMs);

    const onConnected = () => {
      socket.end();
      socket.destroy();
      finish(true, `Servidor ${protocol.toUpperCase()} acessível em ${host}:${port}`);
    };

    socket.once(protocol === 'rtmps' ? 'secureConnect' : 'connect', onConnected);
    socket.once('timeout', () => {
      socket.destroy();
      finish(false, `Tempo esgotado ao conectar em ${host}:${port}`);
    });
    socket.once('error', (err: Error) => {
      socket.destroy();
      finish(false, `Falha de conexão (${host}:${port}): ${err.message}`);
    });
  });
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'capiview' });
  });

  app.get('/api/system/metrics', async (_req, res) => {
    const nowMs = Date.now();
    const current = readCpuTimesSnapshot();
    const elapsedMs = nowMs - lastCpuSampleMs;
    const deltaTotal = current.total - lastCpuSnapshot.total;
    const deltaIdle = current.idle - lastCpuSnapshot.idle;

    // Atualiza o cálculo de CPU apenas quando há janela temporal suficiente (>= 500ms),
    // evitando picos falsos quando múltiplas abas/requisições consultam quase juntas.
    if (elapsedMs >= 500 && deltaTotal >= 20) {
      const instantCpu = Math.min(
        100,
        Math.max(0, ((deltaTotal - deltaIdle) / deltaTotal) * 100)
      );
      smoothedCpuPercent =
        smoothedCpuPercent === 0
          ? Math.round(instantCpu)
          : Math.round(instantCpu * 0.65 + smoothedCpuPercent * 0.35);
      lastCpuSnapshot = current;
      lastCpuSampleMs = nowMs;
    } else if (smoothedCpuPercent === 0 && deltaTotal > 0) {
      const instantCpu = Math.min(
        100,
        Math.max(0, ((deltaTotal - deltaIdle) / deltaTotal) * 100)
      );
      smoothedCpuPercent = Math.round(instantCpu);
      lastCpuSnapshot = current;
      lastCpuSampleMs = nowMs;
    }

    const mem = await readMemoryUsageMb();
    res.json({
      cpuPercent: smoothedCpuPercent,
      cpuCores: current.cores,
      cpuModel: current.model,
      memoryPercent: mem.percent,
      memoryUsedMb: mem.usedMb,
      memoryTotalMb: mem.totalMb,
      loadAvg1m: Number((os.loadavg()[0] || 0).toFixed(2)),
      timestampMs: nowMs,
    });
  });

  app.get('/api/stream/capabilities', async (_req, res) => {
    const ffmpegAvailable = await checkFfmpegAvailable();
    res.json({
      ffmpegAvailable,
      modes: ffmpegAvailable ? ['web-ffmpeg-relay', 'tauri-native'] : ['tauri-native'],
    });
  });

  app.post('/api/stream/verify-targets', async (req, res) => {
    const rawTargets = Array.isArray(req.body?.targets) ? req.body.targets : [];
    const results = await Promise.all(
      rawTargets.map(async (item: { id?: string; rtmpUrl?: string }) => {
        const id = String(item?.id ?? '');
        const rtmpUrl = String(item?.rtmpUrl ?? '').trim();
        const match = /^(rtmps?):\/\/([^/:?#\s]+)(?::(\d+))?(?:\/.*)?$/i.exec(rtmpUrl);
        if (!match) {
          return {
            id,
            reachable: false,
            protocol: 'invalid' as const,
            host: '',
            port: 0,
            detail: 'URL RTMP/RTMPS inválida ou vazia.',
          };
        }
        const protocol = match[1].toLowerCase() === 'rtmps' ? ('rtmps' as const) : ('rtmp' as const);
        const host = match[2];
        const port = match[3] ? Number(match[3]) : protocol === 'rtmps' ? 443 : 1935;
        const probe = await probeTcpOrTlsHost(protocol, host, port);
        return {
          id,
          reachable: probe.reachable,
          protocol,
          host,
          port,
          latencyMs: probe.latencyMs,
          detail: probe.detail,
        };
      })
    );
    res.json({ results });
  });

  app.get('/api/tauri-files', async (_req, res) => {
    try {
      const files: TauriFileEntry[] = await Promise.all(
        TAURI_FILE_MANIFEST.map(async (item) => {
          const fullPath = path.join(ROOT_DIR, item.relPath);
          const content = await fs.readFile(fullPath, 'utf-8');
          return {
            path: item.relPath,
            language: item.language,
            description: item.description,
            content,
          };
        })
      );
      res.json({ files });
    } catch {
      res.status(500).json({ error: 'Falha ao carregar arquivos do projeto Tauri.' });
    }
  });

  app.get('/api/download-tauri-zip', async (_req, res) => {
    try {
      const zip = new JSZip();

      async function addFolderToZip(dirRel: string) {
        const fullDir = path.join(ROOT_DIR, dirRel);
        const entries = await fs.readdir(fullDir, { withFileTypes: true });
        for (const entry of entries) {
          const entryRel = path.posix.join(dirRel, entry.name);
          if (entry.isDirectory()) {
            await addFolderToZip(entryRel);
          } else if (entry.isFile()) {
            const buf = await fs.readFile(path.join(ROOT_DIR, entryRel));
            zip.file(entryRel, buf);
          }
        }
      }

      await addFolderToZip('src');
      await addFolderToZip('src-tauri');

      for (const rootFile of ['index.html', 'tsconfig.json', 'vite.config.ts']) {
        const content = await fs.readFile(path.join(ROOT_DIR, rootFile));
        zip.file(rootFile, content);
      }

      // Coloca o workflow no caminho padrão do GitHub Actions e inclui .gitignore no .zip
      const workflowBuf = await fs.readFile(path.join(ROOT_DIR, 'src-tauri/release-workflow.yml'));
      zip.file('.github/workflows/release.yml', workflowBuf);
      const gitignoreBuf = await fs.readFile(path.join(ROOT_DIR, '.gitignore'));
      zip.file('.gitignore', gitignoreBuf);

      // Gera package.json limpo para build Tauri desktop (sem esbuild 0.25 conflitante com Vite 8 nem pacotes de servidor)
      const rawPkg = JSON.parse(await fs.readFile(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
      const excludedDeps = new Set([
        'express',
        'dotenv',
        'ws',
        'jszip',
        '@google/genai',
      ]);
      const excludedDevDeps = new Set([
        'esbuild',
        'tsx',
        '@types/express',
        '@types/ws',
        '@types/node',
      ]);

      const desktopDeps = Object.fromEntries(
        Object.entries(rawPkg.dependencies ?? {}).filter(([k]) => !excludedDeps.has(k))
      );
      const desktopDevDeps = Object.fromEntries(
        Object.entries(rawPkg.devDependencies ?? {}).filter(([k]) => !excludedDevDeps.has(k))
      );

      const desktopPkg = {
        name: 'capiview',
        version: '0.1.0',
        private: true,
        type: 'module',
        scripts: {
          dev: 'vite',
          build: 'vite build',
          tauri: 'tauri',
        },
        dependencies: desktopDeps,
        devDependencies: {
          ...desktopDevDeps,
          '@tauri-apps/cli': '^2.1.0',
        },
      };
      zip.file('package.json', JSON.stringify(desktopPkg, null, 2));

      const outBuffer = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="capiview-windows-tauri.zip"');
      res.send(outBuffer);
    } catch {
      res.status(500).json({ error: 'Falha ao empacotar o projeto Tauri para download.' });
    }
  });

  const server = http.createServer(app);

  // Servidor WebSocket para relay unificado de chat e transmissão multi-RTMP
  const wss = new WebSocketServer({ noServer: true });
  const streamWss = new WebSocketServer({ noServer: true });
  const clients = new Set<WebSocket>();

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/ws/chat') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/stream') {
      streamWss.handleUpgrade(request, socket, head, (ws) => {
        streamWss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws) => {
    clients.add(ws);

    ws.on('message', (rawData) => {
      try {
        const parsed = JSON.parse(rawData.toString());
        const payload = JSON.stringify({
          type: 'chat_message',
          message: parsed,
        });
        for (const client of clients) {
          if (client.readyState === WebSocket.OPEN) {
            client.send(payload);
          }
        }
      } catch {
        // Ignorar payloads malformados
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
    });
  });

  streamWss.on('connection', (ws) => {
    let ffmpegProc: ChildProcessWithoutNullStreams | null = null;

    const cleanupFfmpeg = () => {
      if (ffmpegProc) {
        try {
          ffmpegProc.stdin.end();
        } catch {
          // ignore
        }
        try {
          ffmpegProc.kill('SIGTERM');
        } catch {
          // ignore
        }
        ffmpegProc = null;
      }
    };

    ws.on('message', async (data, isBinary) => {
      if (isBinary) {
        if (ffmpegProc && ffmpegProc.stdin.writable) {
          ffmpegProc.stdin.write(data);
        }
        return;
      }

      try {
        const msg = JSON.parse(data.toString());
        if (msg.action === 'stop') {
          cleanupFfmpeg();
          ws.send(JSON.stringify({ type: 'stopped' }));
          return;
        }

        if (msg.action === 'start') {
          cleanupFfmpeg();
          const hasFfmpeg = await checkFfmpegAvailable();
          if (!hasFfmpeg) {
            ws.send(
              JSON.stringify({
                type: 'error',
                code: 'FFMPEG_NOT_FOUND',
                message:
                  'FFmpeg não detectado neste servidor web. Para transmitir ao vivo direto via RTMP (Twitch, YouTube, Kick, TikTok), use o app Desktop Windows/macOS (.exe/.dmg) ou instale o FFmpeg no PATH.',
              })
            );
            return;
          }

          const targets = Array.isArray(msg.targets) ? msg.targets : [];
          const teeOutputs: string[] = [];
          for (const t of targets) {
            const raw = String(t?.rtmpUrl ?? '').trim();
            const key = String(t?.streamKey ?? '').trim();
            if (/^rtmps?:\/\//i.test(raw) && key.length >= 6) {
              const qIdx = raw.indexOf('?');
              const fullUrl =
                qIdx >= 0
                  ? `${raw.slice(0, qIdx).replace(/\/+$/, '')}/${key}${raw.slice(qIdx)}`
                  : `${raw.replace(/\/+$/, '')}/${key}`;
              teeOutputs.push(`[f=flv:flvflags=no_duration_filesize:onfail=ignore]${fullUrl}`);
            }
          }

          if (teeOutputs.length === 0) {
            ws.send(
              JSON.stringify({
                type: 'error',
                code: 'NO_VALID_TARGETS',
                message: 'Nenhum destino RTMP válido informado.',
              })
            );
            return;
          }

          const bitrateKbps = Math.min(25000, Math.max(1500, Number(msg.bitrateKbps) || 6000));
          const fps = Math.min(120, Math.max(30, Number(msg.fps) || 60));
          const audioKbps = Number(msg.audioBitrateKbps) || 160;
          const gop = String(fps * 2);

          ffmpegProc = spawn('ffmpeg', [
            '-hide_banner',
            '-loglevel',
            'warning',
            '-re',
            '-i',
            'pipe:0',
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-tune',
            'zerolatency',
            '-b:v',
            `${bitrateKbps}k`,
            '-maxrate',
            `${bitrateKbps}k`,
            '-bufsize',
            `${bitrateKbps * 2}k`,
            '-g',
            gop,
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            `${audioKbps}k`,
            '-ar',
            '48000',
            '-flags',
            '+global_header',
            '-f',
            'tee',
            '-map',
            '0:v',
            '-map',
            '0:a?',
            teeOutputs.join('|'),
          ]);

          ffmpegProc.stderr.on('data', (chunk) => {
            const text = chunk.toString().trim();
            if (text && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'log', message: text }));
            }
          });

          ffmpegProc.on('close', (code) => {
            ffmpegProc = null;
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ended', code }));
            }
          });

          ws.send(
            JSON.stringify({
              type: 'started',
              activeTargets: teeOutputs.length,
            })
          );
        }
      } catch {
        // Ignorar JSON inválido
      }
    });

    ws.on('close', cleanupFfmpeg);
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CapiView ativo em http://localhost:${PORT}`);
  });
}

startServer();
