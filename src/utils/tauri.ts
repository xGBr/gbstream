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
