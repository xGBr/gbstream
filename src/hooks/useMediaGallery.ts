import { useCallback, useEffect, useRef, useState } from 'react';
import type { GalleryMediaItem } from '../types/studio';
import {
  canSaveToDisk,
  deleteMediaFiles,
  fileToAssetUrl,
  listMediaFiles,
  readMediaImage,
  renameMediaFile,
  saveMediaBlob,
} from '../utils/mediaSave';
import { convertedFileName, convertFormatInfo, convertImageBlob, type ConvertFormat } from '../utils/imageConvert';
import {
  itemDiskPath,
  joinDiskPath,
  loadHiddenMediaKeys,
  mediaKey,
  mergeDiskMedia,
  saveHiddenMediaKeys,
} from '../utils/mediaLibrary';

/**
 * Galeria de gravações e screenshots: itens desta sessão + o que já está salvo na pasta de capturas.
 * `outputDir` deve ser o caminho já assentado (sem estar sendo digitado), `onError` mostra erros ao usuário.
 */
export function useMediaGallery(outputDir: string, onError: (message: string) => void) {
  const [galleryItems, setGalleryItems] = useState<GalleryMediaItem[]>([]);

  const handleAddGalleryItem = useCallback((item: GalleryMediaItem) => {
    setGalleryItems((prev) => [item, ...prev]);
  }, []);

  // Galeria persistente: ao abrir (e ao trocar a pasta de capturas), traz o que já está salvo no disco.
  const hiddenGalleryKeysRef = useRef<Set<string> | null>(null);
  const getHiddenGalleryKeys = useCallback(() => {
    if (!hiddenGalleryKeysRef.current) {
      hiddenGalleryKeysRef.current = loadHiddenMediaKeys(
        typeof localStorage !== 'undefined' ? localStorage : null
      );
    }
    return hiddenGalleryKeysRef.current;
  }, []);

  useEffect(() => {
    if (!canSaveToDisk()) return;
    let cancelled = false;
    void listMediaFiles(outputDir).then((files) => {
      if (cancelled || !files) return;
      setGalleryItems((prev) =>
        mergeDiskMedia(prev, files, getHiddenGalleryKeys(), fileToAssetUrl)
      );
    });
    return () => {
      cancelled = true;
    };
  }, [outputDir, getHiddenGalleryKeys]);

  const handleRenameGalleryItem = useCallback(
    (id: string, nextFileName: string) => {
      const target = galleryItems.find((item) => item.id === id);
      const diskPath = target ? itemDiskPath(target) : null;
      const applyName = (fileName: string) =>
        setGalleryItems((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  fileName,
                  // Arquivo no disco (da pasta ou capturado nesta sessão): o endereço acompanha o novo nome.
                  // Só fica como está o que existe apenas em memória (blob:/data:).
                  url:
                    !diskPath || item.url.startsWith('blob:') || item.url.startsWith('data:')
                      ? item.url
                      : fileToAssetUrl(joinDiskPath(item.outputDir, fileName)),
                }
              : item
          )
        );
      if (!target || !diskPath || !canSaveToDisk()) {
        applyName(nextFileName);
        return;
      }
      // Arquivo no disco: renomeia o arquivo de verdade, para o nome valer também na próxima abertura.
      renameMediaFile(target.outputDir, target.fileName, nextFileName)
        .then(applyName)
        .catch((error: unknown) => {
          onError(
            `Não foi possível renomear o arquivo: ${error instanceof Error ? error.message : String(error)}`
          );
        });
    },
    [galleryItems, onError]
  );

  const handleUpdateGalleryTrim = useCallback(
    (id: string, trimStartSec: number, trimEndSec: number) => {
      setGalleryItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, trimStartSec, trimEndSec } : item))
      );
    },
    []
  );

  /** Tira da Galeria (um ou vários). Os arquivos continuam na pasta e ficam ocultos nas próximas aberturas. */
  const handleDeleteGalleryItems = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      setGalleryItems((prev) => {
        for (const target of prev) {
          if (!idSet.has(target.id)) continue;
          if (itemDiskPath(target)) {
            const hidden = getHiddenGalleryKeys();
            hidden.add(mediaKey(target.outputDir, target.fileName));
            saveHiddenMediaKeys(typeof localStorage !== 'undefined' ? localStorage : null, hidden);
          }
          if (target.url.startsWith('blob:') && target.kind !== 'recording') {
            URL.revokeObjectURL(target.url);
          }
        }
        return prev.filter((item) => !idSet.has(item.id));
      });
    },
    [getHiddenGalleryKeys]
  );

  const handleDeleteGalleryItem = useCallback(
    (id: string) => handleDeleteGalleryItems([id]),
    [handleDeleteGalleryItems]
  );

  /**
   * Apaga os arquivos da pasta de verdade (sem lixeira) e tira da Galeria o que foi apagado.
   * Itens que só existem em memória apenas saem da lista. Devolve quantos saíram e quantos falharam.
   */
  const handleDeleteItemsFromDisk = useCallback(
    async (ids: string[]): Promise<{ deleted: number; failed: number }> => {
      const idSet = new Set(ids);
      const targets = galleryItems.filter((item) => idSet.has(item.id));
      const removedIds = new Set<string>(
        targets.filter((item) => !itemDiskPath(item)).map((item) => item.id)
      );
      const namesByDir = new Map<string, GalleryMediaItem[]>();
      for (const item of targets) {
        if (!itemDiskPath(item)) continue;
        namesByDir.set(item.outputDir, [...(namesByDir.get(item.outputDir) ?? []), item]);
      }
      const errors: string[] = [];
      for (const [dir, items] of namesByDir) {
        try {
          const report = await deleteMediaFiles(
            dir,
            items.map((item) => item.fileName)
          );
          const deletedNames = new Set(report.deleted.map((name) => name.toLowerCase()));
          for (const item of items) {
            if (deletedNames.has(item.fileName.toLowerCase())) removedIds.add(item.id);
          }
          errors.push(...report.failed.map((f) => `${f.fileName}: ${f.error}`));
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
        }
      }
      if (removedIds.size > 0) {
        setGalleryItems((prev) => {
          for (const item of prev) {
            if (removedIds.has(item.id) && item.url.startsWith('blob:') && item.kind !== 'recording') {
              URL.revokeObjectURL(item.url);
            }
          }
          return prev.filter((item) => !removedIds.has(item.id));
        });
      }
      if (errors.length > 0) {
        onError(`Não foi possível apagar tudo. ${errors.slice(0, 2).join(' · ')}`);
      }
      return { deleted: removedIds.size, failed: targets.length - removedIds.size };
    },
    [galleryItems, onError]
  );

  /** Converte uma foto para JPG ou WebP e guarda como um arquivo novo, mantendo o original. */
  const handleConvertImage = useCallback(
    async (id: string, format: ConvertFormat): Promise<GalleryMediaItem> => {
      const item = galleryItems.find((g) => g.id === id);
      if (!item || item.kind !== 'screenshot') throw new Error('Só fotos podem ser convertidas.');
      let source: Blob | null = null;
      if (itemDiskPath(item)) {
        const bytes = await readMediaImage(item.outputDir, item.fileName);
        if (bytes) source = new Blob([bytes], { type: item.mimeType });
      }
      if (!source) {
        const response = await fetch(item.url);
        if (!response.ok) throw new Error('Não foi possível abrir a foto.');
        source = await response.blob();
      }
      const blob = await convertImageBlob(source, format);
      let fileName = convertedFileName(item.fileName, format);
      let outputDir = item.outputDir;
      let url: string | null = null;
      if (canSaveToDisk() && itemDiskPath(item)) {
        const saved = await saveMediaBlob(fileName, blob, item.outputDir);
        if (saved) {
          fileName = saved.fileName;
          outputDir = saved.dir;
          url = fileToAssetUrl(joinDiskPath(saved.dir, saved.fileName));
        }
      }
      const converted: GalleryMediaItem = {
        id: `conv-${Date.now()}`,
        kind: 'screenshot',
        fileName,
        outputDir,
        mimeType: convertFormatInfo(format).mime,
        sizeMb: Math.max(0.01, Number((blob.size / (1024 * 1024)).toFixed(2))),
        width: item.width,
        height: item.height,
        createdAtMs: Date.now(),
        url: url ?? URL.createObjectURL(blob),
      };
      setGalleryItems((prev) => [converted, ...prev]);
      return converted;
    },
    [galleryItems]
  );

  return {
    galleryItems,
    setGalleryItems,
    handleAddGalleryItem,
    handleRenameGalleryItem,
    handleUpdateGalleryTrim,
    handleDeleteGalleryItem,
    handleDeleteGalleryItems,
    handleDeleteItemsFromDisk,
    handleConvertImage,
  };
}
