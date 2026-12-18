/**
 * Detecção de quadros novos da fonte de vídeo.
 *
 * Comparar `video.currentTime` não serve para uma câmera/placa ao vivo: no WebView2 (Edge) ele
 * avança a cada atualização da tela, então o app contava a taxa do monitor (ex.: 165) como se
 * fosse o FPS da placa. `requestVideoFrameCallback` dispara uma vez por quadro realmente novo e
 * informa quantos quadros já foram apresentados.
 */

interface FrameMetadata {
  presentedFrames?: number;
}

type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: (now: number, metadata: FrameMetadata) => void) => number;
};

interface FrameCounter {
  /** Quadros apresentados até agora (cumulativo). */
  count: number;
}

const counters = new WeakMap<HTMLVideoElement, FrameCounter>();

export interface SourceFrameReading {
  /** Valor que muda quando chega um quadro novo da fonte. */
  id: number;
  /** Quadros novos desde a leitura anterior (0 se nenhum). */
  frames: number;
}

/** Verdadeiro quando o navegador entrega um contador real de quadros. */
export function hasVideoFrameCounter(video: HTMLVideoElement): boolean {
  return typeof (video as FrameCallbackVideo).requestVideoFrameCallback === 'function';
}

function ensureCounter(video: FrameCallbackVideo): FrameCounter {
  let counter = counters.get(video);
  if (counter) return counter;
  const created: FrameCounter = { count: 0 };
  counter = created;
  counters.set(video, counter);
  const tick = (_now: number, metadata: FrameMetadata) => {
    created.count =
      typeof metadata.presentedFrames === 'number' && metadata.presentedFrames >= created.count
        ? metadata.presentedFrames
        : created.count + 1;
    video.requestVideoFrameCallback?.(tick);
  };
  video.requestVideoFrameCallback?.(tick);
  return counter;
}

/**
 * Lê o estado dos quadros da fonte. `lastId` é o `id` da leitura anterior (-1 na primeira).
 * Sem `requestVideoFrameCallback`, volta a comparar `currentTime` (um quadro por mudança).
 */
export function readSourceFrames(video: HTMLVideoElement, lastId: number): SourceFrameReading {
  if (!hasVideoFrameCounter(video)) {
    const id = video.currentTime;
    return { id, frames: id !== lastId ? 1 : 0 };
  }
  const id = ensureCounter(video as FrameCallbackVideo).count;
  if (id === lastId) return { id, frames: 0 };
  // Na primeira leitura (ou depois de reiniciar o vídeo) conta só um quadro.
  return { id, frames: lastId < 0 || id < lastId ? 1 : id - lastId };
}
