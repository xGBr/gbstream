import type { FrameGenConfig } from '../types/studio';
import { FrameInterpolator } from './frameInterpolator';
import { readSourceFrames } from './sourceFrames';

export interface SourceCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Fonte entregando pelo menos esta fração do alvo dispensa a geração de quadros. */
const BYPASS_RATIO = 0.95;

/** Decide se faltam quadros: só gera quando a fonte mede abaixo de ~95% do FPS alvo. */
export function shouldGenerateFrames(sourceIntervalMs: number, targetFps: number): boolean {
  if (sourceIntervalMs <= 0) return false;
  return 1000 / sourceIntervalMs < Math.max(15, targetFps) * BYPASS_RATIO;
}

/**
 * Geração de quadros do preview/live: guarda o quadro anterior e o atual da captura e, entre dois
 * quadros reais, desenha o intermediário (movimento compensado na GPU ou mistura simples).
 * Mostra o intervalo [anterior → atual] com um quadro de atraso, na ordem temporal correta.
 */
export class FrameGenRenderer {
  private prev: HTMLCanvasElement | null = null;
  private curr: HTMLCanvasElement | null = null;
  private interpolator: FrameInterpolator | null = null;
  private interpolatorFailed = false;
  private lastFrameId = -1;
  private lastChangeMs = 0;
  private hasPrev = false;
  private sourceIntervalMs = 0;

  draw(
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    crop: SourceCropRect,
    w: number,
    h: number,
    timeMs: number,
    fg: FrameGenConfig,
    targetFps: number
  ): void {
    const prev = (this.prev ??= document.createElement('canvas'));
    const curr = (this.curr ??= document.createElement('canvas'));
    if (prev.width !== w || prev.height !== h || curr.width !== w || curr.height !== h) {
      prev.width = curr.width = w;
      prev.height = curr.height = h;
      this.hasPrev = false;
      this.disposeInterpolator();
    }

    const useMotion = fg.method === 'optical_flow_gpu';
    if (useMotion && !this.interpolator && !this.interpolatorFailed) {
      try {
        this.interpolator = new FrameInterpolator(w, h, fg.motionQuality);
      } catch {
        this.interpolatorFailed = true; // sem WebGL2: cai na mistura simples
      }
    }
    const interp = useMotion ? this.interpolator : null;
    if (interp) interp.quality = fg.performanceMode ? 'low' : fg.motionQuality;

    const reading = readSourceFrames(video, this.lastFrameId);
    if (reading.frames > 0) {
      const prevCtx = prev.getContext('2d');
      const currCtx = curr.getContext('2d');
      if (prevCtx && currCtx) {
        if (this.lastFrameId >= 0) {
          // Com o movimento na GPU já funcionando, o interpolador guarda os dois quadros em texturas
          // próprias; a cópia 2D só serve à mistura simples e ao período de aquecimento.
          if (!(interp && interp.ready)) {
            prevCtx.clearRect(0, 0, w, h);
            prevCtx.drawImage(curr, 0, 0, w, h);
          }
          this.hasPrev = true;
          const gap = timeMs - this.lastChangeMs;
          if (gap > 4 && gap < 250) {
            this.sourceIntervalMs =
              this.sourceIntervalMs > 0 ? this.sourceIntervalMs * 0.85 + gap * 0.15 : gap;
          }
        }
        currCtx.clearRect(0, 0, w, h);
        currCtx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
        interp?.push(curr);
      }
      this.lastFrameId = reading.id;
      this.lastChangeMs = timeMs;
    }

    const generate =
      fg.method !== 'external_lossless' &&
      this.hasPrev &&
      shouldGenerateFrames(this.sourceIntervalMs, targetFps);
    if (!generate) {
      ctx.drawImage(curr, 0, 0, w, h);
      return;
    }
    const progress = Math.min(1, Math.max(0, (timeMs - this.lastChangeMs) / this.sourceIntervalMs));
    if (interp && interp.ready) {
      interp.render(progress);
      ctx.drawImage(interp.canvas, 0, 0, w, h);
    } else {
      ctx.drawImage(prev, 0, 0, w, h);
      ctx.globalAlpha = progress;
      ctx.drawImage(curr, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  dispose(): void {
    this.disposeInterpolator();
  }

  private disposeInterpolator(): void {
    this.interpolator?.dispose();
    this.interpolator = null;
  }
}
