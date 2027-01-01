/**
 * Salva capturas (fotos, gravações, clipes) em Vídeos\CapiView pelo app instalado.
 * Fora do Tauri (navegador/dev) as funções devolvem null e quem chama usa o download do navegador.
 */

import type { DiskMediaFile } from './mediaLibrary';
import { getInvoke, getTauriInternals, type TauriInvoke } from './tauri';

export type { TauriInvoke };
export { getInvoke };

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

/** Endereço que o app usa para mostrar um arquivo do disco (protocolo asset do Tauri). */
export function fileToAssetUrl(path: string): string {
  const internals = getTauriInternals();
  if (internals?.convertFileSrc) return internals.convertFileSrc(path, 'asset');
  const isWindows = /Windows/i.test(navigator.userAgent);
  const encoded = encodeURIComponent(path);
  return isWindows ? `http://asset.localhost/${encoded}` : `asset://localhost/${encoded}`;
}

/** Fotos e vídeos já salvos na pasta de capturas. null fora do app instalado ou em erro. */
export async function listMediaFiles(customDir?: string): Promise<DiskMediaFile[] | null> {
  const invoke = getInvoke();
  if (!invoke) return null;
  try {
    return await invoke<DiskMediaFile[]>('list_media', { dir: normalizeOutputDir(customDir) ?? null });
  } catch {
    return null;
  }
}

/** Renomeia o arquivo na pasta (sem sobrescrever). Devolve o nome final; lança com a causa se falhar. */
export async function renameMediaFile(
  dir: string,
  oldName: string,
  newName: string
): Promise<string> {
  const invoke = getInvoke();
  if (!invoke) throw new Error('Renomear arquivos só funciona no app instalado.');
  return invoke<string>('rename_media', { dir, oldName, newName });
}

export interface DeleteMediaReport {
  deleted: string[];
  failed: Array<{ fileName: string; error: string }>;
}

/** Apaga de verdade (sem lixeira) os arquivos da pasta. Lança com a causa se o app não puder fazer isso. */
export async function deleteMediaFiles(dir: string, fileNames: string[]): Promise<DeleteMediaReport> {
  const invoke = getInvoke();
  if (!invoke) throw new Error('Apagar arquivos só funciona no app instalado.');
  return invoke<DeleteMediaReport>('delete_media', { dir, fileNames });
}

/** Guarda os marcadores do vídeo ao lado dele. Falhar não é grave: o vídeo já está salvo. */
export async function saveMediaBookmarks(
  dir: string,
  fileName: string,
  marks: number[]
): Promise<boolean> {
  const invoke = getInvoke();
  if (!invoke) return false;
  try {
    await invoke('save_media_bookmarks', { dir, fileName, marks });
    return true;
  } catch {
    return false;
  }
}

/** Bytes de uma foto da pasta de capturas (para converter); null se o app não os entregar. */
export async function readMediaImage(dir: string, fileName: string): Promise<ArrayBuffer | null> {
  const invoke = getInvoke();
  if (!invoke) return null;
  try {
    const result: unknown = await invoke('read_media_image', { dir, fileName });
    return result instanceof ArrayBuffer ? result : null;
  } catch {
    return null;
  }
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
