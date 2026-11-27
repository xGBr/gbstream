import React from 'react';
import { Circle, Square } from 'lucide-react';
import type { NavTab, RecordingFormat } from '../types/studio';
import { formatUptime } from '../utils/studioLogic';
import { CapybaraStandbyHeader } from './CapybaraStandbyHeader';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  isRecording: boolean;
  recordingDurationSec: number;
  recordingFormat: RecordingFormat;
  onToggleRecording: () => void;
  isStreamingLive?: boolean;
  streamDurationSec?: number;
  livePlatformCount?: number;
  isStandby?: boolean;
  galleryCount?: number;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'studio', label: 'Captura USB' },
  { id: 'streamer', label: 'Modo Streamer' },
  { id: 'audio', label: 'Configurações de Som' },
  { id: 'overlays', label: 'Sobreposições' },
  { id: 'recording', label: 'Gravação' },
  { id: 'gallery', label: 'Galeria' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  isRecording,
  recordingDurationSec,
  recordingFormat,
  onToggleRecording,
  isStreamingLive = false,
  streamDurationSec = 0,
  livePlatformCount = 0,
  isStandby = false,
  galleryCount = 0,
}) => {
  return (
    <header className="relative overflow-hidden h-14 border-b border-white/[0.08] bg-[#070A0F] px-6 flex items-center justify-between gap-8 shrink-0">
      {isStandby && <CapybaraStandbyHeader />}

      <a
        href="#studio"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('studio');
        }}
        className="relative z-10 inline-flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-zinc-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-md"
      >
        <span className="w-9 h-9 rounded-lg overflow-hidden bg-[#04060A] border border-amber-400/30 flex items-center justify-center shrink-0">
          <img
            src="/assets/aistudio/image_3f451ef9.png"
            alt="Mascote Capivara CapiView"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top origin-top scale-[1.88] -translate-y-[7%]"
          />
        </span>
        <span className="tracking-wide uppercase">
          <span className="text-zinc-50">CAPI</span>
          <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 bg-clip-text text-transparent">
            VIEW
          </span>
        </span>
      </a>

      <nav aria-label="Navegação principal" className="relative z-10 flex items-center gap-6 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
              <button
                key={item.id}
                type="button"
                data-testid={`nav-tab-${item.id}`}
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 inline-flex items-center gap-1.5 ${
                  active
                    ? 'text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'gallery' && galleryCount > 0 && (
                  <span
                    data-testid="topbar-gallery-count"
                    className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/35 text-[10px] font-mono tabular-nums text-amber-200 leading-none"
                  >
                    {galleryCount}
                  </span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-emerald-400 via-amber-400 to-orange-500"
                  />
                )}
              </button>
          );
        })}
      </nav>

      <div className="relative z-10 flex items-center gap-2.5 shrink-0">
        {isStreamingLive && (
          <button
            type="button"
            data-testid="topbar-live-badge"
            onClick={() => onSelectTab('streamer')}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
            <span>
              AO VIVO ({livePlatformCount}) · {formatUptime(streamDurationSec)}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleRecording}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070A0F] ${
            isRecording
              ? 'bg-rose-600/20 hover:bg-rose-600/30 text-rose-100 border border-rose-500/45 focus-visible:ring-rose-400'
              : 'bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 focus-visible:ring-amber-400'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="w-3.5 h-3.5 fill-current text-rose-500" aria-hidden="true" />
              <span>Parar Gravação</span>
              <span className="font-mono tabular-nums text-rose-200">
                · {formatUptime(recordingDurationSec)}
              </span>
            </>
          ) : (
            <>
              <Circle className="w-3 h-3 fill-red-600 text-red-600" aria-hidden="true" />
              <span>Gravar {recordingFormat.toUpperCase()}</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
