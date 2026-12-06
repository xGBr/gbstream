/**
 * Controle de bitrate dinâmico (equivalente ao "Dynamic Bitrate" do OBS).
 * A fila de envio só cresce quando a internet não escoa o que o encoder produz,
 * então o bitrate cai rapidamente e volta devagar quando a conexão se recupera.
 */
export interface AdaptiveBitrateState {
  targetKbps: number;
  currentKbps: number;
  stableSeconds: number;
  secondsSinceCut: number;
  /** Fila crítica: descarta quadros de vídeo (antes de codificar) até a fila esvaziar. */
  dropping: boolean;
  /** Vazões medidas (kbps, áudio incluso) nos últimos segundos em que havia fila. */
  drainSamples: number[];
  /** Maior bitrate de vídeo que a conexão sustentou no último congestionamento. */
  ceilingKbps: number | null;
}

/** Fração da capacidade medida usada pelo vídeo, deixando folga para oscilações. */
const CAPACITY_MARGIN = 0.85;
/** Só volta a testar acima do teto conhecido depois deste tempo sem congestionar. */
const CEILING_MEMORY_SECONDS = 180;

export function createAdaptiveBitrateState(targetKbps: number): AdaptiveBitrateState {
  return {
    targetKbps,
    currentKbps: targetKbps,
    stableSeconds: 0,
    secondsSinceCut: 99,
    dropping: false,
    drainSamples: [],
    ceilingKbps: null,
  };
}

export function minimumBitrateKbps(targetKbps: number): number {
  return Math.min(targetKbps, Math.max(1500, Math.round(targetKbps * 0.35)));
}

/**
 * Deve ser chamada uma vez por segundo. `drainKbps` é o que de fato saiu da fila no último
 * segundo; com fila acumulada, ele equivale à capacidade real de upload.
 */
export function stepAdaptiveBitrate(
  state: AdaptiveBitrateState,
  backlogSeconds: number,
  drainKbps = 0,
  audioKbps = 160
): AdaptiveBitrateState {
  let { currentKbps, stableSeconds, secondsSinceCut, dropping, drainSamples, ceilingKbps } = state;
  secondsSinceCut += 1;

  if (backlogSeconds > 4) dropping = true;
  else if (backlogSeconds < 1) dropping = false;

  drainSamples = backlogSeconds > 0.25 && drainKbps > 0 ? [...drainSamples, drainKbps].slice(-3) : [];

  if (backlogSeconds > 1) {
    stableSeconds = 0;
    if (secondsSinceCut >= 3) {
      const floor = minimumBitrateKbps(state.targetKbps);
      let next: number;
      if (drainSamples.length > 0) {
        // Vai direto ao que a conexão comporta, em vez de cortar às cegas
        const capacity = drainSamples.reduce((sum, v) => sum + v, 0) / drainSamples.length;
        const sustainable = Math.max(floor, Math.round(capacity * CAPACITY_MARGIN - audioKbps));
        next = Math.min(currentKbps, sustainable);
        ceilingKbps = Math.max(floor, Math.round(capacity - audioKbps));
      } else {
        next = Math.max(floor, Math.round(currentKbps * 0.75));
      }
      if (next < currentKbps) {
        currentKbps = next;
        secondsSinceCut = 0;
      }
    }
  } else if (backlogSeconds < 0.25) {
    stableSeconds += 1;
    if (stableSeconds >= 20 && currentKbps < state.targetKbps) {
      let next = Math.min(state.targetKbps, Math.round(currentKbps * 1.1));
      if (ceilingKbps !== null) {
        if (secondsSinceCut >= CEILING_MEMORY_SECONDS) ceilingKbps = null;
        else next = Math.max(currentKbps, Math.min(next, Math.round(ceilingKbps * 0.92)));
      }
      currentKbps = next;
      stableSeconds = 0;
    }
  } else {
    stableSeconds = 0;
  }

  return {
    targetKbps: state.targetKbps,
    currentKbps,
    stableSeconds,
    secondsSinceCut,
    dropping,
    drainSamples,
    ceilingKbps,
  };
}
