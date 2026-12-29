import { useCallback, useEffect, useRef, useState } from 'react';
import type { GalleryMediaItem } from '../types/studio';
import { canSaveToDisk, fileToAssetUrl, listMediaFiles, renameMediaFile } from '../utils/mediaSave';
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

  const handleDeleteGalleryItem = useCallback(
    (id: string) => {
      setGalleryItems((prev) => {
        const target = prev.find((item) => item.id === id);
        if (target && itemDiskPath(target)) {
          // Só tira da Galeria: o arquivo continua na pasta, e fica oculto nas próximas aberturas.
          const hidden = getHiddenGalleryKeys();
          hidden.add(mediaKey(target.outputDir, target.fileName));
          saveHiddenMediaKeys(typeof localStorage !== 'undefined' ? localStorage : null, hidden);
        }
        if (target && target.url.startsWith('blob:') && target.kind !== 'recording') {
          URL.revokeObjectURL(target.url);
        }
        return prev.filter((item) => item.id !== id);
      });
    },
    [getHiddenGalleryKeys]
  );

  return {
    galleryItems,
    setGalleryItems,
    handleAddGalleryItem,
    handleRenameGalleryItem,
    handleUpdateGalleryTrim,
    handleDeleteGalleryItem,
  };
}
