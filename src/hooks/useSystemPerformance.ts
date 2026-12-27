import { useEffect, useRef, useState } from 'react';
import type { SystemPerformanceMetrics } from '../types/studio';
import { getInvoke } from '../utils/tauri';

interface BrowserMemoryInfo {
  usedJSHeapSize: number;
  jsHeapSizeLimit: number;
}

const INITIAL_METRICS: SystemPerformanceMetrics = {
  cpuPercent: 0,
  cpuCores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
  cpuModel: 'Sistema',
  memoryPercent: 0,
  memoryUsedMb: 0,
  memoryTotalMb: 0,
  renderFps: 60,
  frameTimeMs: 16.7,
  source: 'browser',
  timestampMs: 0,
};

function measureEventLoopLagMs(): Promise<number> {
  return new Promise((resolve) => {
    const started = performance.now();
    window.setTimeout(() => {
      const actual = performance.now() - started;
      resolve(Math.max(0, actual - 100));
    }, 100);
  });
}

interface HostMetricsPayload {
  /** null = ainda sem segunda leitura para calcular a média. */
  cpuPercent?: number | null;
  cpuCores?: number;
  cpuModel?: string;
  memoryPercent?: number;
  memoryUsedMb?: number;
  memoryTotalMb?: number;
  timestampMs?: number;
}

/** App instalado: comando nativo do Tauri. Servidor de desenvolvimento: endpoint HTTP. */
async function fetchHostMetrics(): Promise<HostMetricsPayload | null> {
  const tauriInvoke = getInvoke();
  if (tauriInvoke) {
    try {
      return await tauriInvoke<HostMetricsPayload>('get_system_metrics');
    } catch {
      return null;
    }
  }
  try {
    const res = await fetch('/api/system/metrics', { cache: 'no-store' });
    return res.ok ? ((await res.json()) as HostMetricsPayload) : null;
  } catch {
    return null;
  }
}

export function useSystemPerformance(
  enabled: boolean,
  targetFps: number,
  monitorFps = 60,
  /** Amostragem de CPU/RAM do host (a cada 2 s, barata). Fica ligada em todas as abas para o cabeçalho; o loop de FPS do canvas só roda com `enabled`. */
  hostSampling = enabled
) {
  const initialFps = Math.max(1, Math.min(targetFps || 60, monitorFps || 60));
  const [metrics, setMetrics] = useState<SystemPerformanceMetrics>({
    ...INITIAL_METRICS,
    renderFps: initialFps,
    frameTimeMs: Number((1000 / initialFps).toFixed(1)),
  });
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const renderStatsRef = useRef({
    fps: initialFps,
    frameTimeMs: Number((1000 / initialFps).toFixed(1)),
  });

  // Mede FPS real e frametime médio do navegador via rAF,
  // pausando e resetando a janela quando a aba fica em segundo plano para evitar falsos "2 fps"
  useEffect(() => {
    if (!enabled) return;
    let rafId = 0;
    let frameCount = 0;
    let windowStart = performance.now();
    let skipNextWindow = false;
    const recentFps: number[] = [];

    const resetWindow = () => {
      frameCount = 0;
      windowStart = performance.now();
      skipNextWindow = true;
    };

    const stopRaf = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const startRaf = () => {
      if (!rafId && !document.hidden) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const handleVisibility = () => {
      resetWindow();
      if (document.hidden) {
        stopRaf();
      } else {
        startRaf();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden) {
        resetWindow();
        return;
      }

      frameCount += 1;
      const elapsed = now - windowStart;

      // Descarta janelas anômalas causadas por suspensão do sistema/aba
      if (elapsed > 2500) {
        frameCount = 0;
        windowStart = now;
        skipNextWindow = false;
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (elapsed >= 1000) {
        if (skipNextWindow) {
          skipNextWindow = false;
        } else if (frameCount >= 2) {
          const rawFps = Math.max(1, Math.round((frameCount * 1000) / elapsed));
          recentFps.push(rawFps);
          if (recentFps.length > 3) recentFps.shift();
          const sorted = [...recentFps].sort((a, b) => a - b);
          const smoothedFps = sorted[Math.floor(sorted.length / 2)];
          const avgFrameMs = Number((1000 / smoothedFps).toFixed(1));
          renderStatsRef.current = {
            fps: smoothedFps,
            frameTimeMs: avgFrameMs,
          };
        }
        frameCount = 0;
        windowStart = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    startRaf();
    return () => {
      stopRaf();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled]);

  // Coleta CPU e RAM reais do host (/api/system/metrics) com fallback conservador do navegador
  useEffect(() => {
    if (!hostSampling) return;
    let active = true;
    let smoothedFallbackCpu = 0;
    // Última CPU real lida do sistema; a primeira leitura nativa pode vir sem média ainda
    let lastHostCpu: number | null = null;

    const sample = async () => {
      if (document.hidden) return;

      const perfWithMemory = performance as Performance & { memory?: BrowserMemoryInfo };
      const jsHeapUsedMb = perfWithMemory.memory
        ? Math.round(perfWithMemory.memory.usedJSHeapSize / (1024 * 1024))
        : undefined;
      const jsHeapLimitMb = perfWithMemory.memory
        ? Math.round(perfWithMemory.memory.jsHeapSizeLimit / (1024 * 1024))
        : undefined;

      try {
        const data = await fetchHostMetrics();
        if (data) {
          if (!active) return;
          if (typeof data.cpuPercent === 'number' && Number.isFinite(data.cpuPercent)) {
            lastHostCpu = Math.min(100, Math.max(0, Math.round(data.cpuPercent)));
          }
          // Sem média de CPU ainda: espera a próxima leitura em vez de mostrar um valor inventado
          if (lastHostCpu === null) return;
          const cpu = lastHostCpu;
          const memPct = Math.min(100, Math.max(0, Math.round(data.memoryPercent ?? 0)));

          setMetrics({
            cpuPercent: cpu,
            cpuCores: data.cpuCores ?? (navigator.hardwareConcurrency || 4),
            cpuModel: data.cpuModel || 'CPU',
            memoryPercent: memPct,
            memoryUsedMb: data.memoryUsedMb ?? 0,
            memoryTotalMb: data.memoryTotalMb ?? 0,
            jsHeapUsedMb,
            jsHeapLimitMb,
            renderFps: renderStatsRef.current.fps,
            frameTimeMs: renderStatsRef.current.frameTimeMs,
            source: 'host',
            timestampMs: data.timestampMs ?? Date.now(),
          });
          setCpuHistory((prev) => [...prev.slice(-15), cpu]);
          return;
        }
      } catch {
        // Fallback para telemetria local do navegador caso servidor web não responda
      }

      if (!active || document.hidden) return;

      // Medição curta e dedicada de atraso do event loop (100ms) com piso de ruído,
      // evitando transformar atraso normal do setInterval em 100% de CPU falso.
      const lagMs = await measureEventLoopLagMs();
      if (!active || document.hidden) return;
      const effectiveLag = Math.max(0, lagMs - 16);
      const instantBrowserCpu = Math.min(100, Math.round((effectiveLag / 120) * 100));
      smoothedFallbackCpu = Math.round(
        smoothedFallbackCpu * 0.6 + instantBrowserCpu * 0.4
      );

      const browserMemPct =
        jsHeapUsedMb && jsHeapLimitMb
          ? Math.min(100, Math.round((jsHeapUsedMb / jsHeapLimitMb) * 100))
          : 0;

      setMetrics({
        cpuPercent: smoothedFallbackCpu,
        cpuCores: navigator.hardwareConcurrency || 4,
        cpuModel: 'Navegador (estimativa)',
        memoryPercent: browserMemPct,
        memoryUsedMb: jsHeapUsedMb ?? 0,
        memoryTotalMb: jsHeapLimitMb ?? 0,
        jsHeapUsedMb,
        jsHeapLimitMb,
        renderFps: renderStatsRef.current.fps,
        frameTimeMs: renderStatsRef.current.frameTimeMs,
        source: 'browser',
        timestampMs: Date.now(),
      });
      setCpuHistory((prev) => [...prev.slice(-15), smoothedFallbackCpu]);
    };

    sample();
    const timer = window.setInterval(sample, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [hostSampling]);

  return { metrics, cpuHistory };
}
