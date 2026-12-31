import type { CompareState } from './compareStore';

interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, align: 'left' | 'right'): void {
  ctx.save();
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  const padX = size * 0.6;
  const textW = ctx.measureText(text).width;
  const boxW = textW + padX * 2;
  const boxH = size * 1.7;
  const left = align === 'left' ? x : x - boxW;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.beginPath();
  ctx.roundRect(left, y, boxW, boxH, boxH / 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(text, left + padX, y + boxH / 2);
  ctx.restore();
}

/**
 * Mostra o sinal puro da placa (sem filtros, nitidez, escala inteira ou Frame Gen) por cima da imagem
 * ajustada: tela cheia enquanto segura, ou só a metade da esquerda no modo dividido.
 */
export function drawCompareOverlay(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  crop: CropRect,
  w: number,
  h: number,
  mirror: boolean,
  state: CompareState
): void {
  const splitX = Math.round((w * state.splitPos) / 100);
  ctx.save();
  if (state.split && !state.hold) {
    ctx.beginPath();
    ctx.rect(0, 0, splitX, h);
    ctx.clip();
  }
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  if ('filter' in ctx) ctx.filter = 'none';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
  ctx.restore();

  const size = Math.max(12, Math.round(h * 0.03));
  const pad = Math.round(size * 0.8);
  if (state.split && !state.hold) {
    ctx.save();
    const line = Math.max(2, Math.round(w / 640));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(splitX - line / 2, 0, line, h);
    ctx.restore();
    drawLabel(ctx, 'ANTES (sinal original)', pad, pad, size, 'left');
    drawLabel(ctx, 'DEPOIS (com ajustes)', w - pad, pad, size, 'right');
  } else {
    drawLabel(ctx, 'ORIGINAL · sem ajustes', pad, pad, size, 'left');
  }
}
