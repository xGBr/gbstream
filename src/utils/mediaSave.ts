/**
 * Salva capturas (fotos, gravações, clipes) em Vídeos\CapiView pelo app instalado.
 * Fora do Tauri (navegador/dev) as funções devolvem null e quem chama usa o download do navegador.
 */

type TauriInvoke = <T>(
  cmd: string,
  args?: unknown,
  options?: { headers?: Record<string, string> }
) => Promise<T>;

function getInvoke(): TauriInvoke | null {
  return (
    (window as unknown as { __TAURI_INTERNALS__?: { invoke?: TauriInvoke } }).__TAURI_INTERNALS__
      ?.invoke ?? null
  );
}

/** Pasta antiga que vinha escrita fixa no app; hoje significa "automática". */
const LEGACY_DEFAULT_DIR = 'C:\\Users\\Gabriel\\Videos\\CapiView';

function isAbsolutePath(value: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\') || value.startsWith('/');
}

/**
 * Devolve a pasta personalizada válida ou undefined (= usar Vídeos\CapiView automática).
 * Vazio, a pasta fixa antiga e nomes soltos (como os do seletor do navegador) viram automática.
 */
export function normalizeOutputDir(value: string | null | undefined): string | undefined {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return undefined;
  if (trimmed.toLowerCase() === LEGACY_DEFAULT_DIR.toLowerCase()) return undefined;
  return isAbsolutePath(trimmed) ? trimmed : undefined;
}

export const MEDIA_CHUNK_BYTES = 8 * 1024 * 1024;

export interface MediaDirInfo {
  path: string;
  isDefault: boolean;
}

export interface SavedMedia {
  path: string;
  fileName: string;
  /** Pasta onde o arquivo ficou. */
  dir: string;
}

export function canSaveToDisk(): boolean {
  return getInvoke() !== null;
}

/** Pasta onde as capturas são salvas (criada se faltar). null fora do app instalado ou em erro. */
export async function resolveMediaDir(customDir?: string): Promise<MediaDirInfo | null> {
  const invoke = getInvoke();
  if (!invoke) return null;
  try {
    return await invoke<MediaDirInfo>('get_media_dir', { dir: normalizeOutputDir(customDir) ?? null });
  } catch {
    return null;
  }
}

function parentDir(path: string): string {
  const i = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
  return i > 0 ? path.slice(0, i) : path;
}

/**
 * Grava o arquivo em partes (não carrega uma gravação grande inteira na memória do app).
 * Devolve null fora do app instalado; lança erro se o disco falhar (o arquivo parcial é apagado).
 */
export async function saveMediaBlob(
  fileName: string,
  blob: Blob,
  customDir?: string
): Promise<SavedMedia | null> {
  const invoke = getInvoke();
  if (!invoke) return null;
  const handle = await invoke<{ token: number; path: string; fileName: string }>('save_media_begin', {
    fileName,
    dir: normalizeOutputDir(customDir) ?? null,
  });
  try {
    for (let offset = 0; offset < blob.size; offset += MEDIA_CHUNK_BYTES) {
      const part = new Uint8Array(await blob.slice(offset, offset + MEDIA_CHUNK_BYTES).arrayBuffer());
      await invoke('save_media_chunk', part, { headers: { 'x-token': String(handle.token) } });
    }
    await invoke('save_media_finish', { token: handle.token, discard: false });
  } catch (error) {
    try {
      await invoke('save_media_finish', { token: handle.token, discard: true });
    } catch {
      // o erro original é mais útil
    }
    throw error;
  }
  return { path: handle.path, fileName: handle.fileName, dir: parentDir(handle.path) };
}

/** Texto curto para avisos: "Vídeos\CapiView" em vez do caminho completo, quando for a pasta padrão. */
export function describeSavedFolder(dir: string): string {
  return /[\\/]Videos[\\/]CapiView$/i.test(dir) || /[\\/]V[íi]deos[\\/]CapiView$/i.test(dir)
    ? 'Vídeos\\CapiView'
    : dir;
}
