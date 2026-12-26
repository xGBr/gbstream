import { useSyncExternalStore } from 'react';
import type { AudioMeterLevels } from '../types/studio';
import { INITIAL_AUDIO_METER_LEVELS } from './defaultState';

/**
 * Níveis do VU meter fora do estado do React: o medidor atualiza ~12 vezes por segundo e só as
 * barras de áudio precisam redesenhar. Assim o App, a barra do topo e o canvas não renderizam de novo.
 */
let levels: AudioMeterLevels = INITIAL_AUDIO_METER_LEVELS;
const listeners = new Set<() => void>();

export function publishAudioMeterLevels(next: AudioMeterLevels): void {
  if (next === levels) return;
  levels = next;
  listeners.forEach((listener) => listener());
}

export function getAudioMeterLevels(): AudioMeterLevels {
  return levels;
}

/** Há alguma barra de áudio na tela? Sem ninguém olhando, o medidor nem lê o analisador. */
export function hasAudioMeterListeners(): boolean {
  return listeners.size > 0;
}

export function subscribeAudioMeter(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAudioMeterLevels(): AudioMeterLevels {
  return useSyncExternalStore(subscribeAudioMeter, getAudioMeterLevels, getAudioMeterLevels);
}
