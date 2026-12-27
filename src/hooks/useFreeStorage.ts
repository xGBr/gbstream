import { useEffect, useState } from 'react';
import { getInvoke } from '../utils/tauri';

/**
 * Espaço livre (bytes) do disco da pasta de capturas, para o rodapé. Só existe no app instalado;
 * no navegador devolve null e o rodapé simplesmente não mostra o item. Lê de tempos em tempos,
 * sem consultar enquanto a janela está em segundo plano.
 */
export function useFreeStorage(dir: string, intervalMs: number): number | null {
  const [free, setFree] = useState<number | null>(null);

  useEffect(() => {
    const invoke = getInvoke();
    if (!invoke) return;
    let cancelled = false;
    const read = () => {
      if (document.hidden) return;
      invoke<number | null>('get_free_space', { dir: dir.trim() || null })
        .then((value) => {
          if (!cancelled) setFree(typeof value === 'number' ? value : null);
        })
        .catch(() => {
          if (!cancelled) setFree(null);
        });
    };
    read();
    const id = window.setInterval(read, intervalMs);
    document.addEventListener('visibilitychange', read);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', read);
    };
  }, [dir, intervalMs]);

  return free;
}
