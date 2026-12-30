import { useEffect, useRef } from 'react';
import { getInvoke } from '../utils/tauri';

/**
 * Janela do app: sempre no topo e mini-player. O mini-player encolhe a janela (sem borda) e fica
 * por cima; ao sair, volta ao tamanho e à posição de antes. No navegador não faz nada.
 */
export function useWindowMode(alwaysOnTop: boolean, compact: boolean): void {
  useEffect(() => {
    void getInvoke()?.('set_always_on_top', { value: alwaysOnTop || compact })?.catch(() => undefined);
  }, [alwaysOnTop, compact]);

  const wasCompact = useRef(false);
  useEffect(() => {
    if (!compact && !wasCompact.current) return;
    wasCompact.current = compact;
    void getInvoke()?.('set_compact_window', { enabled: compact })?.catch(() => undefined);
  }, [compact]);
}
