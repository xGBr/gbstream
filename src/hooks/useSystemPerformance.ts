import { useEffect, useRef, useState } from 'react';
import type { SystemPerformanceMetrics } from '../types/studio';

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

export function useSystemPerformance(enabled: boolean, targetFps: number) {
  const [metrics, setMetrics] = useState<SystemPerformanceMetrics>(INITIAL_METRICS);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const renderStatsRef = useRef({ fps: targetFps || 60, frameTimeMs: 16.7 });

  // Mede FPS real e frametime médio do navegador via rAF
  useEffect(() => {
    if (!enabled) return;
    let rafId = 0;
    let frameCount = 0;
    let windowStart = performance.now();

    const tick = (now: number) => {
      frameCount += 1;
      const elapsed = now - windowStart;
      if (elapsed >= 1000) {
        const measuredFps = Math.round((frameCount * 1000) / elapsed);
        const avgFrameMs = Number((elapsed / frameCount).toFixed(1));
        renderStatsRef.current = {
          fps: Math.max(1, measuredFps),
          frameTimeMs: avgFrameMs,
        };
        frameCount = 0;
        windowStart = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [enabled]);

  // Coleta CPU e RAM reais do host (/api/system/metrics) com fallback JS Heap
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let lastTick = performance.now();

    const sample = async () => {
      const perfWithMemory = performance as Performance & { memory?: BrowserMemoryInfo };
      const jsHeapUsedMb = perfWithMemory.memory
        ? Math.round(perfWithMemory.memory.usedJSHeapSize / (1024 * 1024))
        : undefined;
      const jsHeapLimitMb = perfWithMemory.memory
        ? Math.round(perfWithMemory.memory.jsHeapSizeLimit / (1024 * 1024))
        : undefined;

      try {
        const res = await fetch('/api/system/metrics');
        if (res.ok) {
          const data = (await res.json()) as {
            cpuPercent?: number;
            cpuCores?: number;
            cpuModel?: string;
            memoryPercent?: number;
            memoryUsedMb?: number;
            memoryTotalMb?: number;
            timestampMs?: number;
          };
          if (!active) return;
          const cpu = Math.min(100, Math.max(0, Math.round(data.cpuPercent ?? 0)));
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

      if (!active) return;
      const now = performance.now();
      const jitterMs = Math.max(0, now - lastTick - 2000);
      lastTick = now;
      const browserCpuEst = Math.min(100, Math.round(Math.min(100, jitterMs / 4)));
      const browserMemPct =
        jsHeapUsedMb && jsHeapLimitMb
          ? Math.min(100, Math.round((jsHeapUsedMb / jsHeapLimitMb) * 100))
          : 0;

      setMetrics({
        cpuPercent: browserCpuEst,
        cpuCores: navigator.hardwareConcurrency || 4,
        cpuModel: 'Navegador',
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
      setCpuHistory((prev) => [...prev.slice(-15), browserCpuEst]);
    };

    sample();
    const timer = window.setInterval(sample, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enabled]);

  return { metrics, cpuHistory };
}
