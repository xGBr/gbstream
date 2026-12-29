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
}

/** Atalhos de teclado da janela do app. Campos de texto e a captura de novos atalhos não disparam nada. */
export function useHotkeys({ bindings, disabled, onAction, onHelp }: UseHotkeysOptions): void {
  // Sempre a versão mais recente, sem reassinar o listener a cada render
  const latest = useRef({ bindings, disabled, onAction, onHelp });
  latest.current = { bindings, disabled, onAction, onHelp };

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
      onAction(matched);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
