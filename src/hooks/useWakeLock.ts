import { useEffect } from 'react';

/**
 * Mantém a tela ligada enquanto `active` (Wake Lock do navegador). Quem joga no controle não mexe
 * em mouse nem teclado, e o Windows apagaria o monitor mesmo com a placa entregando imagem.
 * O sistema solta o bloqueio quando a janela fica oculta; ao voltar, ele é pedido de novo.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const request = async () => {
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          void lock.release().catch(() => undefined);
          return;
        }
        sentinel = lock;
        lock.addEventListener('release', () => {
          if (sentinel === lock) sentinel = null;
        });
      } catch {
        // Sem permissão ou sem suporte: a tela apaga como de costume
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !sentinel) void request();
    };

    void request();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release().catch(() => undefined);
      sentinel = null;
    };
  }, [active]);
}
