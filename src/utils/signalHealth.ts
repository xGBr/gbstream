/**
 * Saúde do sinal da placa de captura: detecta quando ela está conectada mas não entrega
 * quadros novos (travado) ou entrega só imagem preta (console desligado, HDMI solto).
 */
export type SignalHealth = 'ok' | 'frozen' | 'black';

/** Segundos seguidos sem nenhum quadro novo até avisar "travado" (a placa parou de enviar). */
export const FROZEN_AFTER_SECONDS = 6;
/**
 * Segundos seguidos de preto absoluto até avisar. É longo de propósito: telas de carregamento
 * e transições de jogo ficam pretas por 10 a 30 segundos e não são perda de sinal.
 */
export const BLACK_AFTER_SECONDS = 45;
/**
 * Luma média (0–255) abaixo da qual a imagem conta como preta. É bem baixa: cenas escuras,
 * fade e telas de carregamento com algum logotipo ou texto ficam acima disso.
 */
export const BLACK_LUMA_THRESHOLD = 3;

export interface SignalTiming {
  frozenAfterSeconds: number;
  blackAfterSeconds: number;
  blackLumaThreshold: number;
}

export const DEFAULT_SIGNAL_TIMING: SignalTiming = {
  frozenAfterSeconds: FROZEN_AFTER_SECONDS,
  blackAfterSeconds: BLACK_AFTER_SECONDS,
  blackLumaThreshold: BLACK_LUMA_THRESHOLD,
};

export interface SignalHealthState {
  frozenSeconds: number;
  blackSeconds: number;
  health: SignalHealth;
}

export const INITIAL_SIGNAL_HEALTH: SignalHealthState = {
  frozenSeconds: 0,
  blackSeconds: 0,
  health: 'ok',
};

/** Luma média de um quadro RGBA (Rec. 601). Vazio conta como preto. */
export function meanLuma(rgba: ArrayLike<number>): number {
  const pixels = Math.floor(rgba.length / 4);
  if (pixels === 0) return 0;
  let sum = 0;
  for (let i = 0; i < pixels; i++) {
    const o = i * 4;
    sum += 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
  }
  return sum / pixels;
}

/** Avança a máquina de estados com uma amostra por segundo (quadros/s medidos + luma média). */
export function nextSignalHealth(
  prev: SignalHealthState,
  sample: { fps: number; luma: number | null },
  timing: SignalTiming = DEFAULT_SIGNAL_TIMING
): SignalHealthState {
  const frozenSeconds = sample.fps <= 0 ? prev.frozenSeconds + 1 : 0;
  // Sem quadros novos a luma lida seria a do último quadro; só conta preto com sinal fluindo.
  const isBlack = sample.fps > 0 && sample.luma !== null && sample.luma < timing.blackLumaThreshold;
  const blackSeconds = isBlack ? prev.blackSeconds + 1 : 0;
  const health: SignalHealth =
    frozenSeconds >= timing.frozenAfterSeconds
      ? 'frozen'
      : blackSeconds >= timing.blackAfterSeconds
      ? 'black'
      : 'ok';
  return { frozenSeconds, blackSeconds, health };
}
