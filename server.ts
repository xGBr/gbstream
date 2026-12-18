import express from 'express';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';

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

  const server = http.createServer(app);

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
