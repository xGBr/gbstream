/**
 * Decide se o preview pode pular um redesenho do canvas.
 *
 * O desenho do vídeo (drawImage) é praticamente todo o custo do app. Em um monitor de 165 Hz o
 * loop roda 165 vezes por segundo, mas a placa entrega 60: os outros quadros redesenham a mesma
 * imagem. Pular só vale quando nada pode ter mudado e nada depende do ritmo do canvas.
 */
export interface PreviewDrawState {
  isRecording: boolean;
  replayEnabled: boolean;
  frameGenEnabled: boolean;
  facecamEnabled: boolean;
  /** O navegador informa quadros novos da fonte (requestVideoFrameCallback). */
  hasFrameCounter: boolean;
  newSourceFrames: number;
  /** A interface (React) mudou desde o último desenho. */
  dirty: boolean;
  msSinceLastDraw: number;
}

/** Mesmo sem quadro novo, redesenha a cada tanto para refletir overlays que mudam por referência. */
export const PREVIEW_MAX_STALE_MS = 250;

export function canSkipPreviewDraw(state: PreviewDrawState): boolean {
  if (state.isRecording || state.replayEnabled) return false;
  if (state.frameGenEnabled || state.facecamEnabled) return false;
  if (!state.hasFrameCounter) return false;
  if (state.newSourceFrames > 0 || state.dirty) return false;
  return state.msSinceLastDraw < PREVIEW_MAX_STALE_MS;
}
