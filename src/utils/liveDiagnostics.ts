import type { LiveEncoderStats } from './liveEncoder';

export type LiveHealthLevel = 'good' | 'warn' | 'bad';

export interface LiveHealth {
  level: LiveHealthLevel;
  message: string | null;
}

/** Interpreta as estatísticas do encoder e diz, em português, o que está limitando a transmissão. */
export function classifyLiveHealth(stats: LiveEncoderStats, targetFps: number): LiveHealth {
  if (stats.backlogSeconds > 2) {
    return { level: 'bad', message: 'Upload não acompanha: fila de envio crescendo.' };
  }
  if (stats.bitrateKbps < stats.targetKbps * 0.8) {
    return { level: 'warn', message: `Bitrate reduzido para ${stats.bitrateKbps} kbps por limite de upload.` };
  }
  if (targetFps > 0 && stats.videoFps > 0 && stats.videoFps < targetFps * 0.85) {
    return { level: 'warn', message: `Encoder em ${stats.videoFps} fps (alvo ${targetFps}): CPU/GPU no limite.` };
  }
  return { level: 'good', message: null };
}

/** Acumula extremos da sessão para o resumo gravado no log ao encerrar a live. */
export class LiveSessionSummary {
  private samples = 0;
  private maxBacklog = 0;
  private minBitrate = Number.POSITIVE_INFINITY;
  private fpsSum = 0;
  private lastDropped = 0;

  add(stats: LiveEncoderStats): void {
    this.samples += 1;
    this.maxBacklog = Math.max(this.maxBacklog, stats.backlogSeconds);
    this.minBitrate = Math.min(this.minBitrate, stats.bitrateKbps);
    this.fpsSum += stats.videoFps;
    this.lastDropped = stats.droppedFrames;
  }

  describe(): string | null {
    if (this.samples === 0) return null;
    return (
      `resumo da live: ${this.samples} amostras | fps médio=${(this.fpsSum / this.samples).toFixed(1)} | ` +
      `bitrate mínimo=${this.minBitrate}kbps | fila máxima=${this.maxBacklog.toFixed(1)}s | descartados=${this.lastDropped}`
    );
  }
}

export const MAX_RECONNECT_ATTEMPTS = 5;

/** Espera (ms) antes da tentativa `attempt` (1 = primeira); null quando as tentativas acabaram. */
export function nextReconnectDelayMs(attempt: number): number | null {
  if (attempt < 1 || attempt > MAX_RECONNECT_ATTEMPTS) return null;
  return Math.min(30_000, 3_000 * 2 ** (attempt - 1));
}
