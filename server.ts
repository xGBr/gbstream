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

const PORT = 3000;
const ROOT_DIR = process.cwd();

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

  const server = http.createServer(app);

  // Servidor WebSocket do relay de transmissão multi-RTMP (modo web)
  const streamWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/ws/stream') {
      streamWss.handleUpgrade(request, socket, head, (ws) => {
        streamWss.emit('connection', ws, request);
      });
    }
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
