import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from './PageHeader';
import {
  Camera,
  Check,
  Copy,
  Download,
  Film,
  FolderOpen,
  History,
  ImageIcon,
  ListChecks,
  Pencil,
  Play,
  Scissors,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { GalleryItemKind, GalleryMediaItem } from '../types/studio';
import { clampTrimRange, formatUptime, renameGalleryFileName } from '../utils/studioLogic';
import {
  canSaveToDisk,
  describeSavedFolder,
  fileToAssetUrl,
  resolveMediaDir,
  saveMediaBlob,
} from '../utils/mediaSave';
import { joinDiskPath } from '../utils/mediaLibrary';
import { GalleryBookmarks } from './GalleryBookmarks';
import { canConvertTo, convertFormatInfo, type ConvertFormat } from '../utils/imageConvert';
import { getInvoke } from '../utils/tauri';

interface MediaGalleryViewProps {
  items: GalleryMediaItem[];
  outputDir: string;
  onRenameItem: (id: string, nextFileName: string) => void;
  onUpdateTrim: (id: string, trimStartSec: number, trimEndSec: number) => void;
  onAddTrimmedClip: (item: GalleryMediaItem) => void;
  onDeleteItem: (id: string) => void;
  onDeleteItems: (ids: string[]) => void;
  onDeleteFromDisk: (ids: string[]) => Promise<{ deleted: number; failed: number }>;
  onConvertImage: (id: string, format: ConvertFormat) => Promise<GalleryMediaItem>;
  onOpenStudio: () => void;
}

/** Quantos cards a lista mostra por vez: com centenas de arquivos, o resto entra em "Mostrar mais". */
const PAGE_SIZE = 60;

/** Filtros de tamanho: útil para achar as gravações que mais ocupam espaço. */
const SIZE_FILTERS: Array<{ minMb: number; label: string }> = [
  { minMb: 0, label: 'Qualquer tamanho' },
  { minMb: 50, label: 'Mais de 50 MB' },
  { minMb: 200, label: 'Mais de 200 MB' },
  { minMb: 1000, label: 'Mais de 1 GB' },
];

/**
 * Miniatura de vídeo carregada só enquanto o card está na tela (ou perto dela): cada <video> abre
 * um decodificador, e dezenas deles ao mesmo tempo estouram o limite do navegador.
 */
const LazyVideoThumb: React.FC<{ src: string }> = ({ src }) => {
  const holderRef = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const holder = holderRef.current;
    if (!holder || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), {
      rootMargin: '200px',
    });
    observer.observe(holder);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={holderRef} className="w-full h-full">
      {near && (
        <video src={src} muted playsInline preload="metadata" className="w-full h-full object-cover" />
      )}
    </div>
  );
};

const KIND_LABELS: Record<'all' | GalleryItemKind, string> = {
  all: 'Todos',
  replay_clip: 'Clipes antigos',
  recording: 'Gravações',
  screenshot: 'Screenshots',
};

export const MediaGalleryView: React.FC<MediaGalleryViewProps> = ({
  items,
  outputDir,
  onRenameItem,
  onUpdateTrim,
  onAddTrimmedClip,
  onDeleteItem,
  onDeleteItems,
  onDeleteFromDisk,
  onConvertImage,
  onOpenStudio,
}) => {
  const [filterKind, setFilterKind] = useState<'all' | GalleryItemKind>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [videoDurationSec, setVideoDurationSec] = useState<number>(0);
  const [isExportingTrim, setIsExportingTrim] = useState(false);
  const [galleryToast, setGalleryToast] = useState<string | null>(null);
  const [minSizeMb, setMinSizeMb] = useState(0);
  const [selectionMode, setSelectionMode] = useState(false);
  const [checkedIds, setCheckedIds] = useState<ReadonlySet<string>>(new Set());
  // Apagar do disco sempre passa por uma confirmação na própria tela
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const showNotice = (msg: string) => {
    setGalleryToast(msg);
    window.setTimeout(() => {
      setGalleryToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterKind !== 'all' && item.kind !== filterKind) return false;
      if (q && !item.fileName.toLowerCase().includes(q)) return false;
      if (minSizeMb > 0 && item.sizeMb < minSizeMb) return false;
      return true;
    });
  }, [items, filterKind, searchQuery, minSizeMb]);

  // Só conta como marcado o que ainda está na Galeria
  const checkedItems = useMemo(
    () => items.filter((item) => checkedIds.has(item.id)),
    [items, checkedIds]
  );
  const checkedSizeMb = checkedItems.reduce((sum, item) => sum + item.sizeMb, 0);
  const toggleChecked = (id: string) =>
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const exitSelection = () => {
    setSelectionMode(false);
    setCheckedIds(new Set());
    setPendingDeleteIds(null);
  };
  const confirmDeleteFromDisk = async () => {
    if (!pendingDeleteIds || isBusy) return;
    setIsBusy(true);
    try {
      const result = await onDeleteFromDisk(pendingDeleteIds);
      setCheckedIds(new Set());
      setPendingDeleteIds(null);
      if (result.deleted > 0) {
        showNotice(
          result.deleted === 1 ? '1 arquivo apagado do disco.' : `${result.deleted} arquivos apagados do disco.`
        );
      }
    } finally {
      setIsBusy(false);
    }
  };
  const handleConvert = async (item: GalleryMediaItem, format: ConvertFormat) => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      const converted = await onConvertImage(item.id, format);
      setSelectedId(converted.id);
      showNotice(`Salvo como ${converted.fileName}`);
    } catch (error) {
      showNotice(
        `Não foi possível converter: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setIsBusy(false);
    }
  };

  const kindCounts = useMemo(() => {
    const counts: Record<'all' | GalleryItemKind, number> = {
      all: items.length,
      screenshot: 0,
      recording: 0,
      replay_clip: 0,
    };
    for (const item of items) counts[item.kind] += 1;
    return counts;
  }, [items]);

  // A lista cresce de PAGE_SIZE em PAGE_SIZE; mudar filtro ou busca volta ao começo
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filterKind, searchQuery]);
  const visibleItems = useMemo(() => filteredItems.slice(0, visibleCount), [filteredItems, visibleCount]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? filteredItems[0] ?? null,
    [items, filteredItems, selectedId]
  );

  useEffect(() => {
    if (selectedItem && selectedItem.id !== selectedId) {
      setSelectedId(selectedItem.id);
    }
  }, [selectedItem, selectedId]);

  useEffect(() => {
    setVideoDurationSec(selectedItem?.durationSec ?? 0);
  }, [selectedItem?.id, selectedItem?.durationSec]);

  const activeDuration = Math.max(
    1,
    videoDurationSec || selectedItem?.durationSec || 10
  );
  const trimBounds = clampTrimRange(
    selectedItem?.trimStartSec ?? 0,
    selectedItem?.trimEndSec ?? activeDuration,
    activeDuration
  );

  // Mantém a reprodução dentro do intervalo aparado (Start..End)
  const handleVideoTimeUpdate = () => {
    const vid = previewVideoRef.current;
    if (!vid || !selectedItem || selectedItem.kind === 'screenshot') return;
    if (vid.currentTime < trimBounds.startSec) {
      vid.currentTime = trimBounds.startSec;
    } else if (vid.currentTime >= trimBounds.endSec) {
      vid.currentTime = trimBounds.startSec;
      vid.pause();
    }
  };

  const handlePlayTrimPreview = () => {
    const vid = previewVideoRef.current;
    if (!vid) return;
    vid.currentTime = trimBounds.startSec;
    vid.play().catch(() => undefined);
  };

  const handleExportTrimmedClip = async () => {
    if (!selectedItem || selectedItem.kind === 'screenshot' || isExportingTrim) return;
    const vid = previewVideoRef.current;
    if (!vid || typeof MediaRecorder === 'undefined') {
      showNotice('Aparamento exportável indisponível neste navegador.');
      return;
    }

    const captureFn = (
      vid as HTMLVideoElement & {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      }
    ).captureStream;

    if (typeof captureFn !== 'function') {
      showNotice('Seu navegador não suporta reexportação direta de trecho.');
      return;
    }

    setIsExportingTrim(true);
    showNotice(
      `Exportando trecho (${trimBounds.startSec}s → ${trimBounds.endSec}s)...`
    );

    try {
      const stream = captureFn.call(vid);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      await new Promise<void>((resolve) => {
        const finish = () => {
          vid.removeEventListener('timeupdate', onTick);
          vid.removeEventListener('ended', onEnd);
          vid.pause();
          if (recorder.state !== 'inactive') {
            recorder.stop();
          } else {
            resolve();
          }
        };
        const onTick = () => {
          if (vid.currentTime >= trimBounds.endSec) {
            finish();
          }
        };
        const onEnd = () => finish();

        recorder.onstop = () => resolve();
        vid.currentTime = trimBounds.startSec;
        vid.addEventListener('timeupdate', onTick);
        vid.addEventListener('ended', onEnd);
        recorder.start(250);
        vid.play().catch(() => finish());
      });

      const trimmedBlob = new Blob(chunks, { type: mime });
      if (trimmedBlob.size === 0) {
        showNotice('Não foi possível capturar quadros do trecho selecionado.');
        return;
      }

      const baseNoExt = selectedItem.fileName.replace(/\.[a-z0-9]{2,5}$/i, '');
      const nextName = `${baseNoExt}_trim_${Math.round(trimBounds.startSec)}s-${Math.round(trimBounds.endSec)}s.webm`;

      let savedName = nextName;
      let savedDir = selectedItem.outputDir;
      let savedOnDisk = false;
      let trimmedUrl = '';
      if (canSaveToDisk()) {
        // App instalado: grava na mesma pasta Vídeos\CapiView (ou na pasta personalizada)
        const saved = await saveMediaBlob(nextName, trimmedBlob, selectedItem.outputDir);
        if (saved) {
          savedName = saved.fileName;
          savedDir = saved.dir;
          savedOnDisk = true;
        }
      }
      // Cópia em memória só quando o arquivo não foi para o disco (navegador ou plano B)
      if (!savedOnDisk) trimmedUrl = URL.createObjectURL(trimmedBlob);

      onAddTrimmedClip({
        id: `trim-${Date.now()}`,
        kind: 'replay_clip',
        fileName: savedName,
        outputDir: savedDir,
        mimeType: mime,
        sizeMb: Number((trimmedBlob.size / (1024 * 1024)).toFixed(2)),
        durationSec: Math.max(1, Math.round(trimBounds.clippedDurationSec)),
        createdAtMs: Date.now(),
        // Salvo no disco: a Galeria usa o arquivo e a cópia em memória é solta
        url: savedOnDisk ? fileToAssetUrl(joinDiskPath(savedDir, savedName)) : trimmedUrl,
      });

      if (!savedOnDisk) {
        const a = document.createElement('a');
        a.href = trimmedUrl;
        a.download = nextName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      showNotice(
        savedOnDisk
          ? `Clipe aparado salvo em ${describeSavedFolder(savedDir)}: ${savedName}`
          : `Clipe aparado salvo: ${nextName}`
      );
    } catch {
      showNotice('Falha ao exportar trecho aparado.');
    } finally {
      setIsExportingTrim(false);
    }
  };

  const handleOpenOrCopyFolder = async (folderPath: string) => {
    const tauriInvoke = getInvoke();

    if (tauriInvoke) {
      try {
        // Pasta vazia ou antiga = automática (Vídeos\CapiView); resolve e cria se faltar
        const info = await resolveMediaDir(folderPath);
        await tauriInvoke('open_output_folder', { path: info?.path ?? folderPath });
        showNotice('Pasta aberta no explorador do sistema.');
        return;
      } catch {
        // Fallback para copiar caminho
      }
    }

    try {
      await navigator.clipboard.writeText(folderPath);
      showNotice(`Caminho copiado: ${folderPath}`);
    } catch {
      showNotice(`Pasta configurada: ${folderPath}`);
    }
  };

  const startRename = (item: GalleryMediaItem) => {
    setEditingNameId(item.id);
    setDraftName(item.fileName);
  };

  const commitRename = (item: GalleryMediaItem) => {
    const next = renameGalleryFileName(item.fileName, draftName);
    onRenameItem(item.id, next);
    setEditingNameId(null);
    showNotice(`Renomeado para ${next}`);
  };

  return (
    <>
      <PageHeader
        title="Galeria de Gravações & Screenshots"
        subtitle="Reveja gravações e screenshots, renomeie arquivos e apare início/fim antes de exportar."
        actions={<>
          <button
            type="button"
            data-testid="gallery-open-folder-btn"
            onClick={() => handleOpenOrCopyFolder(outputDir)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0c1220] border border-white/[0.1] text-xs font-medium text-zinc-200 hover:text-white hover:bg-[#1a2334] transition-colors cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>Abrir / Copiar Pasta</span>
          </button>
        </>}
      />
      <div
        data-testid="media-gallery-view"
        className="w-full max-w-6xl mx-auto px-6 py-6 flex flex-col gap-6"
      >

      {galleryToast && (
        <div
          role="status"
          data-testid="gallery-toast"
          className="rounded-lg bg-emerald-500/12 border border-emerald-500/35 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2"
        >
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{galleryToast}</span>
        </div>
      )}

      {/* Filtros + Busca */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filtrar mídia por tipo">
          {(['all', 'replay_clip', 'recording', 'screenshot'] as const).map((kind) => {
            const active = filterKind === kind;
            const count = kindCounts[kind];
            // O replay foi removido do app: o filtro só aparece se ainda houver clipes antigos na pasta
            if (kind === 'replay_clip' && count === 0 && !active) return null;
            return (
              <button
                key={kind}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`gallery-filter-${kind}`}
                onClick={() => setFilterKind(kind)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                    : 'bg-[#151d2c] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {KIND_LABELS[kind]}{' '}
                <span className="font-mono text-[11px] opacity-75">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
        <select
          data-testid="gallery-size-filter"
          aria-label="Filtrar por tamanho"
          value={minSizeMb}
          onChange={(e) => setMinSizeMb(Number(e.target.value))}
          className="bg-[#151d2c] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          {SIZE_FILTERS.map((f) => (
            <option key={f.minMb} value={f.minMb}>
              {f.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-testid="gallery-select-mode-btn"
          aria-pressed={selectionMode}
          onClick={() => (selectionMode ? exitSelection() : setSelectionMode(true))}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
            selectionMode
              ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
              : 'bg-[#151d2c] border-white/[0.08] text-zinc-300 hover:text-white'
          }`}
        >
          <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{selectionMode ? 'Concluir seleção' : 'Selecionar'}</span>
        </button>
        <label className="relative flex items-center min-w-[220px]">
          <Search
            className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar arquivo..."
            aria-label="Buscar na galeria"
            className="w-full bg-[#151d2c] border border-white/[0.08] rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          />
        </label>
        </div>
      </div>

      {/* Barra da seleção em lote */}
      {selectionMode && (
        <div
          data-testid="gallery-batch-bar"
          className="rounded-lg bg-[#151d2c] border border-sky-400/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
            <span data-testid="gallery-batch-count" className="font-semibold text-zinc-100">
              {checkedItems.length} marcado(s) · {checkedSizeMb.toFixed(1)} MB
            </span>
            <button
              type="button"
              data-testid="gallery-select-all-btn"
              onClick={() => setCheckedIds(new Set(filteredItems.map((item) => item.id)))}
              className="px-2 py-1 rounded-md bg-[#0c1220] border border-white/[0.1] hover:bg-[#1a2334] cursor-pointer"
            >
              Marcar todos ({filteredItems.length})
            </button>
            <button
              type="button"
              onClick={() => setCheckedIds(new Set())}
              className="px-2 py-1 rounded-md bg-[#0c1220] border border-white/[0.1] hover:bg-[#1a2334] cursor-pointer"
            >
              Limpar
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="gallery-batch-remove-btn"
              disabled={checkedItems.length === 0}
              title="Tira da Galeria. Os arquivos continuam na pasta."
              onClick={() => {
                onDeleteItems(checkedItems.map((item) => item.id));
                setCheckedIds(new Set());
              }}
              className="px-3 py-1.5 rounded-lg bg-[#0c1220] border border-white/[0.12] text-xs font-medium text-zinc-200 hover:bg-[#1a2334] disabled:opacity-40 cursor-pointer"
            >
              Tirar da Galeria
            </button>
            <button
              type="button"
              data-testid="gallery-batch-delete-btn"
              disabled={checkedItems.length === 0}
              onClick={() => setPendingDeleteIds(checkedItems.map((item) => item.id))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Apagar do disco</span>
            </button>
          </div>
        </div>
      )}

      {/* Confirmação: apagar do disco não vai para a lixeira */}
      {pendingDeleteIds && (
        <div
          role="alertdialog"
          aria-label="Confirmar exclusão"
          data-testid="gallery-delete-confirm"
          className="rounded-lg bg-rose-500/10 border border-rose-500/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-xs text-rose-100 leading-relaxed">
            Apagar{' '}
            <strong>
              {pendingDeleteIds.length === 1 ? '1 arquivo' : `${pendingDeleteIds.length} arquivos`}
            </strong>{' '}
            do disco? Eles não vão para a lixeira e não dá para desfazer.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="gallery-delete-cancel-btn"
              onClick={() => setPendingDeleteIds(null)}
              className="px-3 py-1.5 rounded-lg bg-[#0c1220] border border-white/[0.12] text-xs text-zinc-200 hover:bg-[#1a2334] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              data-testid="gallery-delete-confirm-btn"
              disabled={isBusy}
              onClick={() => void confirmDeleteFromDisk()}
              className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
            >
              {isBusy ? 'Apagando...' : 'Apagar'}
            </button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-xl bg-[#151d2c] border border-white/[0.08] p-10 text-center flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-sky-500/10 border border-sky-400/25 flex items-center justify-center">
            <Film className="w-6 h-6 text-sky-400" aria-hidden="true" />
          </div>
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Sua galeria ainda está vazia
          </h2>
          <p className="text-xs text-zinc-400 max-w-md leading-relaxed">
            Tire um <strong className="text-zinc-200">Screenshot</strong> (atalho Alt+S) ou finalize uma{' '}
            <strong className="text-zinc-200">Gravação</strong> na Captura USB para visualizar, renomear e aparar aqui.
          </p>
          <button
            type="button"
            onClick={onOpenStudio}
            className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-bold cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ir para Captura USB</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Lista de Cards à Esquerda */}
          <div className="lg:col-span-5 flex flex-col gap-2.5 max-h-[620px] overflow-y-auto pr-1">
            {visibleItems.map((item) => {
              const isSelected = selectedItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`gallery-item-${item.id}`}
                  onClick={() => (selectionMode ? toggleChecked(item.id) : setSelectedId(item.id))}
                  aria-pressed={selectionMode ? checkedIds.has(item.id) : undefined}
                  className={`w-full text-left rounded-xl p-2.5 border transition-colors flex items-center gap-3 cursor-pointer ${
                    isSelected
                      ? 'bg-sky-500/10 border-sky-400/50'
                      : 'bg-[#151d2c] border-white/[0.08] hover:border-white/20'
                  }`}
                >
                  {selectionMode && (
                    <span
                      data-testid={`gallery-check-${item.id}`}
                      aria-hidden="true"
                      className={`w-4 h-4 shrink-0 rounded border flex items-center justify-center ${
                        checkedIds.has(item.id)
                          ? 'bg-sky-400 border-sky-300 text-slate-950'
                          : 'bg-[#0c1220] border-white/30'
                      }`}
                    >
                      {checkedIds.has(item.id) && <Check className="w-3 h-3" />}
                    </span>
                  )}
                  <div className="w-24 h-14 rounded-lg bg-black overflow-hidden shrink-0 border border-white/[0.08] flex items-center justify-center relative">
                    {item.kind === 'screenshot' ? (
                      <img
                        src={item.url}
                        alt={item.fileName}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <LazyVideoThumb src={item.url} />
                    )}
                    <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[9px] font-mono text-zinc-200">
                      {item.kind === 'screenshot'
                        ? 'PNG'
                        : item.durationSec
                        ? formatUptime(item.durationSec).slice(3)
                        : 'VID'}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-mono font-medium text-zinc-100 truncate">
                      {item.fileName}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 mt-1">
                      {item.kind === 'screenshot' ? (
                        <Camera className="w-3 h-3 text-sky-400" aria-hidden="true" />
                      ) : item.kind === 'replay_clip' ? (
                        <History className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Film className="w-3 h-3 text-sky-400" aria-hidden="true" />
                      )}
                      <span>{KIND_LABELS[item.kind]}</span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span className="font-mono">{item.sizeMb.toFixed(2)} MB</span>
                      {item.bookmarks && item.bookmarks.length > 0 && (
                        <>
                          <span aria-hidden="true" className="text-zinc-600">·</span>
                          <span className="font-mono text-amber-300">🔖{item.bookmarks.length}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
            {filteredItems.length > visibleItems.length && (
              <button
                type="button"
                data-testid="gallery-show-more"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                className="w-full rounded-xl bg-[#151d2c] border border-white/[0.08] hover:border-white/20 p-3 text-xs text-zinc-300 cursor-pointer"
              >
                Mostrar mais ({filteredItems.length - visibleItems.length} restantes)
              </button>
            )}
            {filteredItems.length === 0 && (
              <div className="rounded-xl bg-[#151d2c] border border-white/[0.08] p-6 text-center text-xs text-zinc-400">
                Nenhum arquivo corresponde ao filtro atual.
              </div>
            )}
          </div>

          {/* Visualizador, Renomeação e Aparador (Trim) à Direita */}
          {selectedItem && (
            <section
              aria-label="Visualizador e editor do arquivo selecionado"
              data-testid="gallery-inspector-panel"
              className="lg:col-span-7 rounded-xl bg-[#151d2c] border border-white/[0.08] p-5 flex flex-col gap-4"
            >
              <div className="aspect-video rounded-lg bg-black border border-white/[0.08] overflow-hidden flex items-center justify-center">
                {selectedItem.kind === 'screenshot' ? (
                  <img
                    src={selectedItem.url}
                    alt={selectedItem.fileName}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <video
                    ref={previewVideoRef}
                    key={selectedItem.id}
                    src={selectedItem.url}
                    controls
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) {
                        setVideoDurationSec(d);
                      }
                    }}
                    onTimeUpdate={handleVideoTimeUpdate}
                    className="w-full h-full object-contain"
                  />
                )}
              </div>

              {/* Nome do arquivo + Renomear */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {editingNameId === selectedItem.id ? (
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <input
                      type="text"
                      data-testid="gallery-rename-input"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(selectedItem);
                        if (e.key === 'Escape') setEditingNameId(null);
                      }}
                      className="flex-1 min-w-0 bg-[#0c1220] border border-sky-400/50 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 focus-visible:outline-none"
                    />
                    <button
                      type="button"
                      data-testid="gallery-rename-save-btn"
                      onClick={() => commitRename(selectedItem)}
                      className="p-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 cursor-pointer"
                      aria-label="Salvar novo nome"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingNameId(null)}
                      className="p-1.5 rounded-lg bg-[#1a2334] text-zinc-400 hover:text-zinc-100 cursor-pointer"
                      aria-label="Cancelar renomeação"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="min-w-0 flex items-center gap-2">
                    <h2
                      data-testid="gallery-selected-filename"
                      className="font-mono text-sm font-semibold text-zinc-100 truncate"
                    >
                      {selectedItem.fileName}
                    </h2>
                    <button
                      type="button"
                      data-testid="gallery-rename-btn"
                      onClick={() => startRename(selectedItem)}
                      title="Renomear arquivo"
                      className="p-1 rounded text-zinc-400 hover:text-sky-300 hover:bg-white/[0.06] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                <span className="text-[11px] font-mono text-zinc-400">
                  {selectedItem.width && selectedItem.height
                    ? `${selectedItem.width}×${selectedItem.height} · `
                    : ''}
                  {selectedItem.sizeMb.toFixed(2)} MB
                </span>
              </div>

              {/* Aparador de Início e Fim (apenas para vídeos/clipes) */}
              {selectedItem.kind !== 'screenshot' && (
                <div
                  data-testid="gallery-trim-section"
                  className="rounded-lg bg-[#0c1220] border border-white/[0.08] p-3.5 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                      <Scissors className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                      Aparar Clipe (Início e Fim)
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-sky-300">
                      {trimBounds.startSec.toFixed(1)}s → {trimBounds.endSec.toFixed(1)}s ({trimBounds.clippedDurationSec.toFixed(1)}s)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-zinc-400">
                        Início ({trimBounds.startSec.toFixed(1)}s)
                      </span>
                      <input
                        type="range"
                        aria-label="Tempo inicial do corte"
                        min={0}
                        max={Math.max(0.5, activeDuration - 0.5)}
                        step={0.5}
                        value={trimBounds.startSec}
                        onChange={(e) => {
                          const next = clampTrimRange(
                            Number(e.target.value),
                            trimBounds.endSec,
                            activeDuration
                          );
                          onUpdateTrim(selectedItem.id, next.startSec, next.endSec);
                        }}
                        className="w-full accent-sky-400 cursor-pointer"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-zinc-400">
                        Fim ({trimBounds.endSec.toFixed(1)}s)
                      </span>
                      <input
                        type="range"
                        aria-label="Tempo final do corte"
                        min={0.5}
                        max={activeDuration}
                        step={0.5}
                        value={trimBounds.endSec}
                        onChange={(e) => {
                          const next = clampTrimRange(
                            trimBounds.startSec,
                            Number(e.target.value),
                            activeDuration
                          );
                          onUpdateTrim(selectedItem.id, next.startSec, next.endSec);
                        }}
                        className="w-full accent-sky-400 cursor-pointer"
                      />
                    </label>
                  </div>

                  <GalleryBookmarks
                    bookmarks={selectedItem.bookmarks ?? []}
                    durationSec={activeDuration}
                    onSeek={(seconds) => {
                      const vid = previewVideoRef.current;
                      if (!vid) return;
                      vid.currentTime = seconds;
                      void vid.play().catch(() => undefined);
                    }}
                    onSetStart={() => {
                      const now = previewVideoRef.current?.currentTime ?? 0;
                      const next = clampTrimRange(now, trimBounds.endSec, activeDuration);
                      onUpdateTrim(selectedItem.id, next.startSec, next.endSec);
                    }}
                    onSetEnd={() => {
                      const now = previewVideoRef.current?.currentTime ?? activeDuration;
                      const next = clampTrimRange(trimBounds.startSec, now, activeDuration);
                      onUpdateTrim(selectedItem.id, next.startSec, next.endSec);
                    }}
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePlayTrimPreview}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0c1220] border border-white/[0.1] text-xs font-medium text-zinc-200 hover:bg-[#1a2334] cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      <span>Testar Trecho</span>
                    </button>

                    <button
                      type="button"
                      data-testid="gallery-export-trim-btn"
                      disabled={isExportingTrim}
                      onClick={handleExportTrimmedClip}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/45 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isExportingTrim ? 'Exportando...' : 'Exportar Trecho Aparado'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Ações finais */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-500 min-w-0">
                  <span className="truncate">{selectedItem.outputDir}</span>
                  <button
                    type="button"
                    onClick={() => handleOpenOrCopyFolder(selectedItem.outputDir)}
                    title="Copiar caminho da pasta"
                    className="p-1 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedItem.kind === 'screenshot' &&
                    (['jpg', 'webp'] as const).map(
                      (format) =>
                        canConvertTo(selectedItem.fileName, format) && (
                          <button
                            key={format}
                            type="button"
                            data-testid={`gallery-convert-${format}-btn`}
                            disabled={isBusy}
                            title={`Cria uma cópia em ${convertFormatInfo(format).label}, menor que o PNG. O original fica.`}
                            onClick={() => void handleConvert(selectedItem, format)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0c1220] border border-white/[0.12] text-xs font-medium text-zinc-200 hover:bg-[#1a2334] disabled:opacity-50 cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                            <span>Salvar como {convertFormatInfo(format).label}</span>
                          </button>
                        )
                    )}
                  <a
                    href={selectedItem.url}
                    download={selectedItem.fileName}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Baixar</span>
                  </a>

                  <button
                    type="button"
                    data-testid="gallery-delete-btn"
                    title="Tira da Galeria. O arquivo continua na pasta."
                    onClick={() => onDeleteItem(selectedItem.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remover</span>
                  </button>
                  <button
                    type="button"
                    data-testid="gallery-delete-disk-btn"
                    title="Apaga o arquivo da pasta. Não vai para a lixeira."
                    onClick={() => setPendingDeleteIds([selectedItem.id])}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/50 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Apagar do disco</span>
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
    </>
  );
};
