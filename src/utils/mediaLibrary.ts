/**
 * Biblioteca de mídia: reconstrói a Galeria a partir do que já está salvo em disco
 * (Vídeos\CapiView), para que prints e gravações apareçam também depois de reabrir o app.
 */
import type { GalleryItemKind, GalleryMediaItem } from '../types/studio';

export interface DiskMediaFile {
  path: string;
  dir: string;
  fileName: string;
  sizeBytes: number;
  createdMs: number;
  /** Marcadores (segundos) gravados ao lado do vídeo; some em fotos. */
  bookmarks?: number[];
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'mkv', 'webm', 'mov']);

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

function extensionOf(fileName: string): string {
  const match = /\.([a-z0-9]{2,5})$/i.exec(fileName.trim());
  return match ? match[1].toLowerCase() : '';
}

/** Tipo do item na Galeria a partir do nome; null se não for foto nem vídeo. */
export function classifyMediaFile(fileName: string): GalleryItemKind | null {
  const ext = extensionOf(fileName);
  if (IMAGE_EXTENSIONS.has(ext)) return 'screenshot';
  if (VIDEO_EXTENSIONS.has(ext)) {
    return /replay|clipe|clip/i.test(fileName) ? 'replay_clip' : 'recording';
  }
  return null;
}

export function mimeTypeForFile(fileName: string): string {
  return MIME_BY_EXTENSION[extensionOf(fileName)] ?? 'application/octet-stream';
}

/** Chave estável de um arquivo (pasta + nome), igual no Windows e no Linux e sem diferenciar maiúsculas. */
export function mediaKey(dir: string, fileName: string): string {
  const cleanDir = dir.replace(/\\/g, '/').replace(/\/+$/, '');
  return `${cleanDir}/${fileName}`.toLowerCase();
}

export function joinDiskPath(dir: string, fileName: string): string {
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return `${dir.replace(/[\\/]+$/, '')}${sep}${fileName}`;
}

function isAbsolutePath(value: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\') || value.startsWith('/');
}

/** Caminho do arquivo no disco, se o item foi salvo numa pasta absoluta; senão null. */
export function itemDiskPath(item: Pick<GalleryMediaItem, 'outputDir' | 'fileName'>): string | null {
  return isAbsolutePath(item.outputDir) ? joinDiskPath(item.outputDir, item.fileName) : null;
}

export function diskFileToGalleryItem(
  file: DiskMediaFile,
  toUrl: (path: string) => string
): GalleryMediaItem | null {
  const kind = classifyMediaFile(file.fileName);
  if (!kind) return null;
  return {
    id: `disk:${mediaKey(file.dir, file.fileName)}`,
    kind,
    fileName: file.fileName,
    outputDir: file.dir,
    mimeType: mimeTypeForFile(file.fileName),
    sizeMb: Math.max(0.01, Number((file.sizeBytes / (1024 * 1024)).toFixed(2))),
    createdAtMs: file.createdMs,
    url: toUrl(file.path),
    ...(file.bookmarks && file.bookmarks.length > 0 ? { bookmarks: file.bookmarks } : {}),
  };
}

/**
 * Junta a lista atual da Galeria com os arquivos achados na pasta: o que já está na lista
 * (salvo nesta sessão) é mantido, o que o usuário removeu da Galeria continua oculto, e o resto
 * entra. O resultado fica do mais novo para o mais antigo.
 */
export function mergeDiskMedia(
  current: GalleryMediaItem[],
  files: DiskMediaFile[],
  hiddenKeys: ReadonlySet<string>,
  toUrl: (path: string) => string
): GalleryMediaItem[] {
  const known = new Set(current.map((item) => mediaKey(item.outputDir, item.fileName)));
  const added: GalleryMediaItem[] = [];
  for (const file of files) {
    const key = mediaKey(file.dir, file.fileName);
    if (known.has(key) || hiddenKeys.has(key)) continue;
    const item = diskFileToGalleryItem(file, toUrl);
    if (item) {
      added.push(item);
      known.add(key);
    }
  }
  if (added.length === 0) return current;
  return [...current, ...added].sort((a, b) => b.createdAtMs - a.createdAtMs);
}

const HIDDEN_STORAGE_KEY = 'capiview.galleryHidden.v1';

export function loadHiddenMediaKeys(storage: Pick<Storage, 'getItem'> | null): Set<string> {
  try {
    const raw = storage?.getItem(HIDDEN_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveHiddenMediaKeys(
  storage: Pick<Storage, 'setItem'> | null,
  keys: ReadonlySet<string>
): void {
  try {
    storage?.setItem(HIDDEN_STORAGE_KEY, JSON.stringify([...keys].slice(-5000)));
  } catch {
    /* sem armazenamento: o item volta na próxima abertura */
  }
}
