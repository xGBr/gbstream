import {
  DEFAULT_SUBTITLE_STYLE,
  layoutTranslationBox,
  type SubtitleStyle,
  type TranslationBox,
} from './gameTranslation';

/** Cor "#RRGGBB" → "r, g, b" para montar rgba(). */
function hexToRgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

/**
 * Desenha as caixas de tradução no canvas (espaço lógico 1280x720):
 * uma caixa cobre o texto original e a tradução entra por cima, com a fonte ajustada.
 * Cores, transparência do fundo e tamanho do texto vêm de `style`.
 */
export function drawTranslationBoxes(
  ctx: CanvasRenderingContext2D,
  boxes: TranslationBox[],
  style: SubtitleStyle = DEFAULT_SUBTITLE_STYLE,
  canvasWidth = 1280,
  canvasHeight = 720
): void {
  if (boxes.length === 0) return;
  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const bgOpacity = Math.min(1, Math.max(0, style.backgroundOpacity / 100));
  for (const box of boxes) {
    const layout = layoutTranslationBox(
      box,
      style,
      (text, size) => {
        ctx.font = `600 ${size}px "DM Sans", system-ui, sans-serif`;
        return ctx.measureText(text).width;
      },
      canvasWidth,
      canvasHeight
    );
    const { area, fontSize, lines } = layout;
    ctx.font = `600 ${fontSize}px "DM Sans", system-ui, sans-serif`;

    if (bgOpacity > 0) {
      ctx.fillStyle = `rgba(${hexToRgb(style.backgroundColor)}, ${bgOpacity})`;
      ctx.beginPath();
      ctx.roundRect(area.x, area.y, area.width, area.height, 8);
      ctx.fill();
    }
    if (style.border) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(area.x, area.y, area.width, area.height, 8);
      ctx.stroke();
    }

    ctx.fillStyle = style.textColor;
    // Contorno escuro fino: mantém o texto legível quando o fundo é transparente
    const outline = bgOpacity < 0.6;
    if (outline) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, fontSize * 0.1);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    }
    const lineH = fontSize * 1.2;
    const textBlockH = lines.length * lineH;
    let y = area.y + Math.max(4, (area.height - textBlockH) / 2);
    for (const line of lines) {
      if (outline) ctx.strokeText(line, area.x + 10, y);
      ctx.fillText(line, area.x + 10, y);
      y += lineH;
    }
  }
  ctx.restore();
}
