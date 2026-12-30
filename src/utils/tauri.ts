/**
 * Único ponto de acesso à ponte do Tauri (`window.__TAURI_INTERNALS__`).
 * No navegador/dev (sem app instalado) tudo devolve null e quem chama usa o plano B.
 */

export type TauriInvoke = <T>(
  cmd: string,
  args?: unknown,
  options?: { headers?: Record<string, string> }
) => Promise<T>;

interface TauriInternals {
  invoke?: TauriInvoke;
  convertFileSrc?: (path: string, protocol?: string) => string;
  transformCallback?: (callback: (event: never) => void, once?: boolean) => number;
}

export function getTauriInternals(): TauriInternals | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__ ?? null;
}

export function getInvoke(): TauriInvoke | null {
  return getTauriInternals()?.invoke ?? null;
}

export function isTauriApp(): boolean {
  return getInvoke() !== null;
}

/**
 * Escuta um evento emitido pelo Rust (sem depender do pacote @tauri-apps/api).
 * Devolve a função que para de escutar, ou null fora do app instalado.
 */
export async function listenTauriEvent<T>(
  event: string,
  handler: (payload: T) => void
): Promise<(() => void) | null> {
  const internals = getTauriInternals();
  if (!internals?.invoke || !internals.transformCallback) return null;
  const invoke = internals.invoke;
  const eventId = await invoke<number>('plugin:event|listen', {
    event,
    target: { kind: 'Any' },
    handler: internals.transformCallback(((e: { payload: T }) => handler(e.payload)) as (event: never) => void),
  });
  return () => {
    void invoke('plugin:event|unlisten', { event, eventId }).catch(() => undefined);
  };
}
