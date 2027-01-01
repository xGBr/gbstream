import React from 'react';
import { Bookmark, Pause, Play } from 'lucide-react';

interface RecordingControlsProps {
  isPaused: boolean;
  bookmarkCount: number;
  onTogglePause: () => void;
  onAddBookmark: () => void;
  pauseHotkey?: string;
  bookmarkHotkey?: string;
  /** Tamanho compacto para a barra do Estúdio. */
  compact?: boolean;
  idPrefix: string;
}

/** Pausar/retomar e marcar momento: só aparecem enquanto a gravação está em andamento. */
export const RecordingControls: React.FC<RecordingControlsProps> = ({
  isPaused,
  bookmarkCount,
  onTogglePause,
  onAddBookmark,
  pauseHotkey,
  bookmarkHotkey,
  compact = false,
  idPrefix,
}) => {
  const size = compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs';
  const base = `inline-flex items-center gap-1.5 rounded-lg border font-semibold transition-colors cursor-pointer ${size}`;
  return (
    <>
      <button
        type="button"
        data-testid={`${idPrefix}-pause-btn`}
        aria-pressed={isPaused}
        onClick={onTogglePause}
        title={`${isPaused ? 'Retomar' : 'Pausar'} a gravação${pauseHotkey ? ` (${pauseHotkey})` : ''}`}
        className={`${base} ${
          isPaused
            ? 'bg-amber-500/20 border-amber-400/60 text-amber-100 hover:bg-amber-500/30'
            : 'bg-[#0c1220] border-white/[0.12] text-zinc-200 hover:bg-[#1a2334]'
        }`}
      >
        {isPaused ? (
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <Pause className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span>{isPaused ? 'Retomar' : 'Pausar'}</span>
      </button>
      <button
        type="button"
        data-testid={`${idPrefix}-bookmark-btn`}
        onClick={onAddBookmark}
        title={`Marcar este momento${bookmarkHotkey ? ` (${bookmarkHotkey})` : ''}`}
        className={`${base} bg-[#0c1220] border-white/[0.12] text-zinc-200 hover:bg-[#1a2334]`}
      >
        <Bookmark className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
        <span>Marcar</span>
        {bookmarkCount > 0 && (
          <span data-testid={`${idPrefix}-bookmark-count`} className="font-mono tabular-nums text-amber-200">
            {bookmarkCount}
          </span>
        )}
      </button>
    </>
  );
};
