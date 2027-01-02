/**
 * Som que a pessoa ouve (monitor): Modo Noite e equalizador de 3 bandas.
 * Só mexe no que sai nas caixas/fones; a gravação continua com o som original da placa.
 */
export type NightLevel = 'soft' | 'normal' | 'strong';

export interface MonitorAudioConfig {
  nightMode: boolean;
  nightLevel: NightLevel;
  eqEnabled: boolean;
  eqLowDb: number;
  eqMidDb: number;
  eqHighDb: number;
}

export const DEFAULT_MONITOR_AUDIO: MonitorAudioConfig = {
  nightMode: false,
  nightLevel: 'normal',
  eqEnabled: false,
  eqLowDb: 0,
  eqMidDb: 0,
  eqHighDb: 0,
};

/** Quanto cada banda pode subir ou descer. */
export const EQ_LIMIT_DB = 12;

export const NIGHT_LEVELS: ReadonlyArray<{ id: NightLevel; label: string; hint: string }> = [
  { id: 'soft', label: 'Suave', hint: 'Tira só o pior dos picos' },
  { id: 'normal', label: 'Normal', hint: 'Explosões menores, vozes claras' },
  { id: 'strong', label: 'Forte', hint: 'Volume quase constante' },
];

export const EQ_PRESETS: ReadonlyArray<{ id: string; label: string; low: number; mid: number; high: number }> = [
  { id: 'flat', label: 'Plano', low: 0, mid: 0, high: 0 },
  { id: 'voice', label: 'Vozes', low: -3, mid: 4, high: 1 },
  { id: 'bass', label: 'Graves', low: 6, mid: 0, high: 2 },
  { id: 'soft', label: 'Menos agudos', low: 1, mid: 0, high: -5 },
];

export function clampEqDb(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.min(EQ_LIMIT_DB, Math.max(-EQ_LIMIT_DB, n)));
}

function isNightLevel(value: unknown): value is NightLevel {
  return value === 'soft' || value === 'normal' || value === 'strong';
}

/** Aceita qualquer coisa vinda do disco ou de um backup e devolve uma configuração válida. */
export function sanitizeMonitorAudio(raw: unknown): MonitorAudioConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    nightMode: r.nightMode === true,
    nightLevel: isNightLevel(r.nightLevel) ? r.nightLevel : DEFAULT_MONITOR_AUDIO.nightLevel,
    eqEnabled: r.eqEnabled === true,
    eqLowDb: clampEqDb(r.eqLowDb),
    eqMidDb: clampEqDb(r.eqMidDb),
    eqHighDb: clampEqDb(r.eqHighDb),
  };
}

export interface NightSettings {
  thresholdDb: number;
  kneeDb: number;
  ratio: number;
  attackSec: number;
  releaseSec: number;
  /** Ganho depois do compressor, para o som não ficar baixo demais à noite. */
  makeupDb: number;
}

const NIGHT_TABLE: Record<NightLevel, NightSettings> = {
  soft: { thresholdDb: -26, kneeDb: 20, ratio: 3, attackSec: 0.008, releaseSec: 0.3, makeupDb: 4 },
  normal: { thresholdDb: -32, kneeDb: 18, ratio: 5, attackSec: 0.006, releaseSec: 0.28, makeupDb: 8 },
  strong: { thresholdDb: -38, kneeDb: 16, ratio: 8, attackSec: 0.004, releaseSec: 0.25, makeupDb: 12 },
};

export function nightSettings(level: NightLevel): NightSettings {
  return NIGHT_TABLE[level];
}

/** Curva estática do compressor (joelho suave, como no Web Audio) mais o ganho de compensação. */
export function nightOutputDb(inputDb: number, s: NightSettings): number {
  const { thresholdDb: t, kneeDb: k, ratio: r } = s;
  let out: number;
  if (inputDb < t - k / 2) out = inputDb;
  else if (inputDb > t + k / 2) out = t + (inputDb - t) / r;
  else out = inputDb + (1 / r - 1) * Math.pow(inputDb - t + k / 2, 2) / (2 * k);
  return out + s.makeupDb;
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

export function eqIsFlat(c: MonitorAudioConfig): boolean {
  return c.eqLowDb === 0 && c.eqMidDb === 0 && c.eqHighDb === 0;
}

/**
 * O que deve estar ligado agora. O Modo Noite usa o compressor do navegador, que atrasa alguns
 * milissegundos: no modo Latência Zero ele fica de fora (o equalizador não atrasa e continua).
 */
export function monitorChainPlan(c: MonitorAudioConfig, zeroLatency: boolean): { eq: boolean; night: boolean } {
  return { eq: c.eqEnabled && !eqIsFlat(c), night: c.nightMode && !zeroLatency };
}
