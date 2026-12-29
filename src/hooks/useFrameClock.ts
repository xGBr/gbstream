import { useEffect, type MutableRefObject } from 'react';

/**
 * Relógio em Web Worker, sem pausa do navegador: mantém o FPS da gravação constante mesmo quando
 * o CapiView fica atrás de um jogo em tela cheia (o requestAnimationFrame para nessa situação).
 */
export function useFrameClock(
  isRecording: boolean,
  effectiveFpsRef: MutableRefObject<number>,
  lastDrawMsRef: MutableRefObject<number>,
  drawFrameRef: MutableRefObject<((now: number) => void) | null>
): void {
  useEffect(() => {
    if (!isRecording) return;
    const targetFps = Math.min(120, Math.max(30, effectiveFpsRef.current || 60));
    const intervalMs = Math.max(8, Math.floor(1000 / targetFps));
    const minGapMs = Math.max(7, 1000 / targetFps - 2);

    const onTick = () => {
      const now = performance.now();
      if (now - lastDrawMsRef.current >= minGapMs) {
        drawFrameRef.current?.(now);
      }
    };

    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    let fallbackTimer: number | null = null;

    try {
      const workerCode = `
        let timer = null;
        self.onmessage = (e) => {
          if (e.data && e.data.type === 'start') {
            if (timer) clearInterval(timer);
            const ms = Math.max(8, Math.min(66, Number(e.data.intervalMs) || 16));
            timer = setInterval(() => self.postMessage(0), ms);
          } else if (e.data && e.data.type === 'stop') {
            if (timer) { clearInterval(timer); timer = null; }
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      worker.onmessage = onTick;
      worker.postMessage({ type: 'start', intervalMs });
    } catch {
      fallbackTimer = window.setInterval(onTick, intervalMs);
    }

    return () => {
      if (worker) {
        try {
          worker.postMessage({ type: 'stop' });
          worker.terminate();
        } catch {
          // ignore
        }
      }
      if (workerUrl) {
        URL.revokeObjectURL(workerUrl);
      }
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer);
      }
    };
  }, [isRecording, effectiveFpsRef, lastDrawMsRef, drawFrameRef]);
}
