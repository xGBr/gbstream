import { useSyncExternalStore } from 'react';
import {
  DEFAULT_MONITOR_AUDIO,
  sanitizeMonitorAudio,
  type MonitorAudioConfig,
} from './monitorAudio';

/**
 * Configuração do som do monitor (Modo Noite e EQ). Fica fora do estado do React porque o áudio só
 * lê o valor e o painel assina: mexer num controle não redesenha o resto do app.
 */
export const MONITOR_AUDIO_STORAGE_KEY = 'capiview.monitorAudio.v1';

function load(): MonitorAudioConfig {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(MONITOR_AUDIO_STORAGE_KEY) : null;
    return raw ? sanitizeMonitorAudio(JSON.parse(raw)) : { ...DEFAULT_MONITOR_AUDIO };
  } catch {
    return { ...DEFAULT_MONITOR_AUDIO };
  }
}

let state: MonitorAudioConfig = load();
const listeners = new Set<() => void>();

function emit(next: MonitorAudioConfig): void {
  state = next;
  try {
    localStorage.setItem(MONITOR_AUDIO_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
  listeners.forEach((listener) => listener());
}

export function getMonitorAudio(): MonitorAudioConfig {
  return state;
}

export function updateMonitorAudio(patch: Partial<MonitorAudioConfig>): void {
  emit(sanitizeMonitorAudio({ ...state, ...patch }));
}

export function resetMonitorAudio(): void {
  emit({ ...DEFAULT_MONITOR_AUDIO });
}

export function subscribeMonitorAudio(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMonitorAudio(): MonitorAudioConfig {
  return useSyncExternalStore(subscribeMonitorAudio, getMonitorAudio, getMonitorAudio);
}
