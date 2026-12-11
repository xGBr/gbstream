import { expandTranslationBox, fitTextToBox, type TranslationBox } from './gameTranslation';

/**
 * Desenha as caixas de tradução no canvas (espaço lógico 1280x720):
 * uma caixa escura cobre o texto original e a tradução entra por cima, com a fonte ajustada.
 */
export function drawTranslationBoxes(
  ctx: CanvasRenderingContext2D,
  boxes: TranslationBox[],
  canvasWidth = 1280,
  canvasHeight = 720
): void {
  if (boxes.length === 0) return;
  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  for (const box of boxes) {
    const area = expandTranslationBox(box, canvasWidth, canvasHeight);
    const innerW = Math.max(20, area.width - 20);
    const innerH = Math.max(16, area.height - 10);
    const fitted = fitTextToBox(
      box.text,
      innerW,
      innerH,
      (text, size) => {
        ctx.font = `600 ${size}px "DM Sans", system-ui, sans-serif`;
        return ctx.measureText(text).width;
      },
      12,
      Math.max(14, Math.min(44, Math.round(box.height)))
    );
    ctx.font = `600 ${fitted.fontSize}px "DM Sans", system-ui, sans-serif`;

    ctx.globalAlpha = 0.92;
    ctx.fillStyle = '#0B0F17';
    ctx.beginPath();
    ctx.roundRect(area.x, area.y, area.width, area.height, 8);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(area.x, area.y, area.width, area.height, 8);
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    const lineH = fitted.fontSize * 1.2;
    const textBlockH = fitted.lines.length * lineH;
    let y = area.y + Math.max(4, (area.height - textBlockH) / 2);
    for (const line of fitted.lines) {
      ctx.fillText(line, area.x + 10, y);
      y += lineH;
    }
  }
  ctx.restore();
}
