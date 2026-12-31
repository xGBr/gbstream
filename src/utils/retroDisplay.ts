import type { TranslationBox } from './gameTranslation';

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ScaledRect extends PixelRect {
  /** Fator de ampliação aplicado à imagem da placa. */
  scale: number;
  /** Verdadeiro quando o fator é um número inteiro (pixels nítidos, sem borrão). */
  integer: boolean;
}

/**
 * Maior ampliação inteira da imagem que ainda cabe na tela, centralizada (sobram faixas pretas).
 * Quando a imagem é maior que a tela não há fator inteiro possível: reduz proporcionalmente.
 */
export function integerScaleRect(srcW: number, srcH: number, canvasW: number, canvasH: number): ScaledRect {
  if (srcW <= 0 || srcH <= 0) return { x: 0, y: 0, w: canvasW, h: canvasH, scale: 1, integer: false };
  const fit = Math.min(canvasW / srcW, canvasH / srcH);
  const integer = fit >= 1;
  const scale = integer ? Math.floor(fit) : fit;
  const w = Math.round(srcW * scale);
  const h = Math.round(srcH * scale);
  return { x: Math.round((canvasW - w) / 2), y: Math.round((canvasH - h) / 2), w, h, scale, integer };
}

/**
 * As caixas da tradução vêm no espaço de 1280x720 como se a imagem ocupasse a tela toda.
 * Com a escala inteira a imagem ocupa só uma parte, então leva as caixas para dentro dela.
 * `inner` está em frações da tela (0 a 1).
 */
export function remapBoxesToRect(boxes: TranslationBox[], inner: PixelRect): TranslationBox[] {
  return boxes.map((b) => ({
    ...b,
    x: (inner.x + (b.x / 1280) * inner.w) * 1280,
    y: (inner.y + (b.y / 720) * inner.h) * 720,
    width: (b.width / 1280) * inner.w * 1280,
    height: (b.height / 720) * inner.h * 720,
  }));
}

/** Converte um ponto da tela (fração) para a fração da imagem que está dentro de `inner`. */
export function screenFractionToContent(value: number, innerOrigin: number, innerSize: number): number {
  if (innerSize <= 0) return value;
  return Math.min(1, Math.max(0, (value - innerOrigin) / innerSize));
}

/**
 * Fator inteiro com que o preview amplia o canvas para caber no palco (null quando nem 1x cabe,
 * caso em que o navegador reduz a imagem e não há ampliação inteira possível).
 */
export function cssIntegerScale(stageW: number, stageH: number, canvasW: number, canvasH: number): number | null {
  if (stageW <= 0 || stageH <= 0 || canvasW <= 0 || canvasH <= 0) return null;
  const k = Math.floor(Math.min(stageW / canvasW, stageH / canvasH));
  return k >= 1 ? k : null;
}

export interface ScanlinePlan {
  /** Altura, em pixels da tela, de cada linha da imagem original. */
  period: number;
  /** Quantas linhas de pixels ficam escuras ao fim de cada período. */
  darkRows: number;
  /** Opacidade do preto, de 0 a 1. */
  alpha: number;
}

/**
 * Linhas de varredura só ficam bonitas quando cada linha da imagem original ocupa um número inteiro
 * de pixels na tela (2 ou mais). Fora disso viram listras irregulares: não desenha.
 * `rowPx` é a altura, em pixels da tela, de uma linha da imagem da placa.
 */
export function scanlinePlan(rowPx: number, strengthPct: number): ScanlinePlan | null {
  if (!Number.isFinite(rowPx) || !Number.isInteger(rowPx) || rowPx < 2) return null;
  const strength = Math.min(100, Math.max(0, strengthPct));
  if (strength <= 0) return null;
  return {
    period: rowPx,
    darkRows: Math.max(1, Math.round(rowPx * 0.4)),
    alpha: 0.12 + (strength / 100) * 0.5,
  };
}

/** Fundo CSS das linhas de varredura: o trecho escuro fica no fim de cada linha original. */
export function scanlineBackground(plan: ScanlinePlan): string {
  const lit = plan.period - plan.darkRows;
  const dark = `rgba(0, 0, 0, ${plan.alpha.toFixed(3)})`;
  return `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lit}px, ${dark} ${lit}px, ${dark} ${plan.period}px)`;
}
