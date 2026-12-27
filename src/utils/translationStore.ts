import { useSyncExternalStore } from 'react';
import type { TranslationBox } from './gameTranslation';

/**
 * Resultado da tradução fora do estado do React. A leitura da tela acontece várias vezes por segundo:
 * o desenho das legendas só lê as caixas (getTranslationBoxes) e só o painel da tradução assina o status,
 * então o App e o resto do Estúdio não redesenham a cada leitura.
 */
export type TranslationStatus =
  | { kind: 'off' }
  | { kind: 'starting' }
  | { kind: 'running'; ocrMs: number; translateMs: number; blocks: number }
  | { kind: 'no-signal' }
  | { kind: 'unsupported' }
  | { kind: 'missing-english' }
  | { kind: 'error'; message: string };

let boxes: TranslationBox[] = [];
let status: TranslationStatus = { kind: 'off' };
const statusListeners = new Set<() => void>();

export function publishTranslationBoxes(next: TranslationBox[]): void {
  boxes = next;
}

export function getTranslationBoxes(): TranslationBox[] {
  return boxes;
}

export function publishTranslationStatus(next: TranslationStatus): void {
  status = next;
  statusListeners.forEach((listener) => listener());
}

export function getTranslationStatus(): TranslationStatus {
  return status;
}

function subscribeTranslationStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

export function useTranslationStatus(): TranslationStatus {
  return useSyncExternalStore(subscribeTranslationStatus, getTranslationStatus, getTranslationStatus);
}
