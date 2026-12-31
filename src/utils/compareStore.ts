import { useSyncExternalStore } from 'react';

/**
 * Comparador antes/depois. Fica fora do estado do React porque o desenho do canvas só lê o valor
 * (getCompareState) e só os controles assinam, então o resto do app não redesenha ao segurar a tecla.
 */
export interface CompareState {
  /** Segurando o botão ou a tecla: mostra o sinal puro por cima de tudo. */
  hold: boolean;
  /** Tela dividida: esquerda original, direita com os ajustes. */
  split: boolean;
  /** Posição da divisória, em % da largura. */
  splitPos: number;
}

export const SPLIT_MIN = 10;
export const SPLIT_MAX = 90;

let state: CompareState = { hold: false, split: false, splitPos: 50 };
const listeners = new Set<() => void>();

function emit(next: CompareState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

export function getCompareState(): CompareState {
  return state;
}

export function isComparing(s: CompareState = state): boolean {
  return s.hold || s.split;
}

export function setCompareHold(hold: boolean): void {
  if (state.hold !== hold) emit({ ...state, hold });
}

export function setCompareSplit(split: boolean): void {
  if (state.split !== split) emit({ ...state, split });
}

export function toggleCompareSplit(): boolean {
  setCompareSplit(!state.split);
  return state.split;
}

export function setCompareSplitPos(pos: number): void {
  const clamped = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(pos)));
  if (state.splitPos !== clamped) emit({ ...state, splitPos: clamped });
}

export function subscribeCompare(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCompareState(): CompareState {
  return useSyncExternalStore(subscribeCompare, getCompareState, getCompareState);
}
