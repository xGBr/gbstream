import { useEffect, useRef } from 'react';
import type { HotkeyActionId, HotkeyBindings } from '../types/studio';
import { matchHotkeyEvent } from '../utils/studioLogic';

interface UseHotkeysOptions {
  bindings: HotkeyBindings;
  /** Com um diálogo aberto, os atalhos ficam parados. */
  disabled: boolean;
  /** Recebe a ação do atalho que foi apertado. */
  onAction: (action: HotkeyActionId) => void;
  /** F1 ou ? abrem o guia de atalhos. */
  onHelp: () => void;
  /** Soltou a tecla de um atalho de "segurar" (ver o original). */
  onRelease?: (action: HotkeyActionId) => void;
}

/** Atalhos que valem só enquanto a tecla está apertada. */
const HOLD_ACTIONS: readonly HotkeyActionId[] = ['compareOriginal'];

/** A tecla solta faz parte do atalho (a principal ou um dos modificadores)? */
export function releasesBinding(binding: string, key: string): boolean {
  const parts = binding.split('+').map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (parts.length === 0) return false;
  const k = key.toLowerCase();
  const modifierKeys: Record<string, string> = { alt: 'alt', ctrl: 'control', control: 'control', shift: 'shift', meta: 'meta' };
  if (parts.some((p) => modifierKeys[p] === k)) return true;
  return parts[parts.length - 1] === k;
}

/** Atalhos de teclado da janela do app. Campos de texto e a captura de novos atalhos não disparam nada. */
export function useHotkeys({ bindings, disabled, onAction, onHelp, onRelease }: UseHotkeysOptions): void {
  // Sempre a versão mais recente, sem reassinar o listener a cada render
  const latest = useRef({ bindings, disabled, onAction, onHelp, onRelease });
  latest.current = { bindings, disabled, onAction, onHelp, onRelease };
  const held = useRef<HotkeyActionId | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const { bindings, disabled, onAction, onHelp } = latest.current;
      if (e.repeat || disabled) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[data-hotkey-capture="true"]'))
      ) {
        return;
      }

      // Guia de Atalhos (F1 ou Shift+?)
      if (!e.ctrlKey && !e.altKey && !e.metaKey && ((e.key === 'F1' && !e.shiftKey) || e.key === '?')) {
        e.preventDefault();
        onHelp();
        return;
      }

      const actions = Object.keys(bindings) as HotkeyActionId[];
      const matched = actions.find((actionId) => matchHotkeyEvent(bindings[actionId], e));
      if (!matched) return;
      e.preventDefault();
      if (HOLD_ACTIONS.includes(matched)) held.current = matched;
      onAction(matched);
    };
    const release = () => {
      const action = held.current;
      if (!action) return;
      held.current = null;
      latest.current.onRelease?.(action);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const action = held.current;
      if (action && releasesBinding(latest.current.bindings[action] ?? '', e.key)) release();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    // Se a janela perde o foco com a tecla apertada, o keyup nunca chega: solta sozinho
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', release);
    };
  }, []);
}
