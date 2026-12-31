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
let pinnedBoxes: TranslationBox[] = [];
let pinnedUntil = 0;
let status: TranslationStatus = { kind: 'off' };
const statusListeners = new Set<() => void>();

export function publishTranslationBoxes(next: TranslationBox[]): void {
  boxes = next;
}

/** Caixas que o canvas desenha: a leitura fixada por "Traduzir tela agora" tem prioridade enquanto vale. */
export function getTranslationBoxes(): TranslationBox[] {
  if (pinnedUntil > 0) {
    if (performance.now() < pinnedUntil) return pinnedBoxes;
    pinnedBoxes = [];
    pinnedUntil = 0;
  }
  return boxes;
}

/** Mantém uma leitura na tela por um tempo, mesmo com a tradução contínua desligada. */
export function pinTranslationBoxes(next: TranslationBox[], durationMs: number): void {
  pinnedBoxes = next;
  pinnedUntil = performance.now() + durationMs;
}

export function clearPinnedTranslation(): boolean {
  const wasPinned = pinnedUntil > 0 && performance.now() < pinnedUntil;
  pinnedBoxes = [];
  pinnedUntil = 0;
  return wasPinned;
}

export function isTranslationPinned(): boolean {
  return pinnedUntil > 0 && performance.now() < pinnedUntil;
}

/* "Traduzir tela agora": o atalho avisa o laço de leitura, que roda uma leitura única */
const translateNowListeners = new Set<() => void>();

export function requestTranslateNow(): void {
  translateNowListeners.forEach((listener) => listener());
}

export function onTranslateNowRequest(listener: () => void): () => void {
  translateNowListeners.add(listener);
  return () => {
    translateNowListeners.delete(listener);
  };
}

/* Histórico dos textos já traduzidos (os mais recentes primeiro) */
export interface TranslationHistoryEntry {
  id: number;
  source: string;
  text: string;
  at: number;
}

export const TRANSLATION_HISTORY_MAX = 60;
const RECENT_DEDUPE_WINDOW = 6;
let history: TranslationHistoryEntry[] = [];
let historySeq = 0;
const historyListeners = new Set<() => void>();

function normalizeHistoryText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Guarda no histórico o que acabou de ser traduzido, sem repetir o que já está entre os últimos itens. */
export function pushTranslationHistory(items: Array<{ source?: string; text: string }>): void {
  let changed = false;
  for (const item of items) {
    const source = item.source?.trim();
    const text = item.text.trim();
    if (!source || !text) continue;
    const key = normalizeHistoryText(source);
    // Texto que o tradutor devolveu igual (nome próprio, número) não ajuda a corrigir nada
    if (key === normalizeHistoryText(text)) continue;
    if (history.slice(0, RECENT_DEDUPE_WINDOW).some((h) => normalizeHistoryText(h.source) === key)) continue;
    history = [{ id: ++historySeq, source, text, at: Date.now() }, ...history].slice(0, TRANSLATION_HISTORY_MAX);
    changed = true;
  }
  if (changed) historyListeners.forEach((listener) => listener());
}

export function clearTranslationHistory(): void {
  if (history.length === 0) return;
  history = [];
  historyListeners.forEach((listener) => listener());
}

export function getTranslationHistory(): TranslationHistoryEntry[] {
  return history;
}

function subscribeTranslationHistory(listener: () => void): () => void {
  historyListeners.add(listener);
  return () => {
    historyListeners.delete(listener);
  };
}

export function useTranslationHistory(): TranslationHistoryEntry[] {
  return useSyncExternalStore(subscribeTranslationHistory, getTranslationHistory, getTranslationHistory);
}

/* Modo de desenhar as áreas fixas sobre o preview */
let regionEditing = false;
const regionEditingListeners = new Set<() => void>();

export function setRegionEditing(next: boolean): void {
  if (regionEditing === next) return;
  regionEditing = next;
  regionEditingListeners.forEach((listener) => listener());
}

function subscribeRegionEditing(listener: () => void): () => void {
  regionEditingListeners.add(listener);
  return () => {
    regionEditingListeners.delete(listener);
  };
}

export function useRegionEditing(): boolean {
  return useSyncExternalStore(subscribeRegionEditing, () => regionEditing, () => regionEditing);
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
