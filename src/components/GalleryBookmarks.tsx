import React from 'react';
import { Bookmark } from 'lucide-react';
import { formatBookmarkTime } from '../utils/recordingClock';

interface GalleryBookmarksProps {
  bookmarks: number[];
  durationSec: number;
  onSeek: (seconds: number) => void;
  onSetStart: () => void;
  onSetEnd: () => void;
}

/** Marcadores feitos durante a gravação: uma faixa com os pontos e botões que levam o vídeo até cada um. */
export const GalleryBookmarks: React.FC<GalleryBookmarksProps> = ({
  bookmarks,
  durationSec,
  onSeek,
  onSetStart,
  onSetEnd,
}) => {
  if (bookmarks.length === 0) return null;
  const span = Math.max(1, durationSec);
  return (
    <div data-testid="gallery-bookmarks" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
          <Bookmark className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
          Marcadores ({bookmarks.length})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <button
            type="button"
            data-testid="gallery-bookmark-set-start"
            onClick={onSetStart}
            className="px-2 py-1 rounded-md bg-[#151d2c] border border-white/[0.1] text-[11px] text-zinc-200 hover:bg-[#1a2334] cursor-pointer"
          >
            Início aqui
          </button>
          <button
            type="button"
            data-testid="gallery-bookmark-set-end"
            onClick={onSetEnd}
            className="px-2 py-1 rounded-md bg-[#151d2c] border border-white/[0.1] text-[11px] text-zinc-200 hover:bg-[#1a2334] cursor-pointer"
          >
            Fim aqui
          </button>
        </span>
      </div>
      <div aria-hidden="true" className="relative h-1.5 rounded-full bg-white/[0.08]">
        {bookmarks.map((mark) => (
          <span
            key={mark}
            className="absolute top-1/2 w-1.5 h-3 -translate-y-1/2 -translate-x-1/2 rounded-sm bg-amber-300"
            style={{ left: `${Math.min(100, (mark / span) * 100)}%` }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {bookmarks.map((mark) => (
          <button
            key={mark}
            type="button"
            data-testid="gallery-bookmark-chip"
            data-seconds={mark}
            onClick={() => onSeek(mark)}
            title={`Ir para ${formatBookmarkTime(mark)}`}
            className="px-2 py-1 rounded-md bg-amber-500/10 border border-amber-400/35 text-[11px] font-mono tabular-nums text-amber-100 hover:bg-amber-500/20 cursor-pointer"
          >
            {formatBookmarkTime(mark)}
          </button>
        ))}
      </div>
    </div>
  );
};
