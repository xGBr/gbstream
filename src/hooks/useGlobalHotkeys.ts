import { useEffect, useRef } from 'react';
import type { HotkeyActionId, HotkeyBindings } from '../types/studio';
import { getInvoke, listenTauriEvent } from '../utils/tauri';
import { buildGlobalHotkeyEntries } from '../utils/systemOptions';

interface UseGlobalHotkeysOptions {
  enabled: boolean;
  bindings: HotkeyBindings;
  onAction: (action: HotkeyActionId) => void;
  /** Texto para o usuário quando alguma tecla não pôde ser registrada (null = tudo certo). */
  onStatus: (message: string | null) => void;
}

/**
 * Atalhos que funcionam com qualquer programa em foco (jogo, navegador...). O Rust registra as teclas
 * no sistema e avisa o app pelo evento `capiview-hotkey`. Só existe no app instalado.
 */
export function useGlobalHotkeys({ enabled, bindings, onAction, onStatus }: UseGlobalHotkeysOptions): void {
  const latest = useRef({ onAction, onStatus });
  // Só pede ao Rust para limpar os atalhos se algum chegou a ser registrado
  const registered = useRef(false);
  latest.current = { onAction, onStatus };
  // Só refaz o registro quando as teclas mudam de fato
  const entries = enabled ? buildGlobalHotkeyEntries(bindings) : [];
  const signature = entries.map((e) => `${e.id}=${e.accelerator}`).join('|');

  useEffect(() => {
    const invoke = getInvoke();
    if (!invoke) return;
    if (!enabled && !registered.current) return;
    let unlisten: (() => void) | null = null;
    let cancelled = false;

    void (async () => {
      if (enabled) {
        unlisten = await listenTauriEvent<HotkeyActionId>('capiview-hotkey', (id) => {
          latest.current.onAction(id);
        }).catch(() => null);
        if (cancelled) {
          unlisten?.();
          return;
        }
      }
      try {
        const result = await invoke<string[] | null>('set_global_hotkeys', { entries: enabled ? entries : [] });
        registered.current = enabled;
        if (cancelled) return;
        const failed = Array.isArray(result) ? result : [];
        latest.current.onStatus(
          failed.length > 0
            ? `Não foi possível reservar no sistema: ${failed.join(', ')}. Outro programa já usa essas teclas.`
            : null
        );
      } catch {
        if (!cancelled) latest.current.onStatus('Atalhos globais indisponíveis neste ambiente.');
      }
    })();

    return () => {
      cancelled = true;
      unlisten?.();
    };
    // `entries` é derivado de `signature`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, signature]);
}
