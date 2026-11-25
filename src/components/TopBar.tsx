import React from 'react';
import { Circle, Square } from 'lucide-react';
import type { NavTab, RecordingFormat } from '../types/studio';
import { formatUptime } from '../utils/studioLogic';
import { MacawFlightHeader } from './MacawFlightHeader';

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
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'studio', label: 'Captura USB' },
  { id: 'streamer', label: 'Modo Streamer' },
  { id: 'audio', label: 'Configurações de Som' },
  { id: 'overlays', label: 'Sobreposições' },
  { id: 'recording', label: 'Gravação' },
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
}) => {
  return (
    <header className="relative overflow-hidden h-14 border-b border-white/[0.08] bg-[#090C11] px-6 flex items-center justify-between gap-8 shrink-0">
      {isStandby && <MacawFlightHeader />}

      <a
        href="#studio"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('studio');
        }}
        className="relative z-10 inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-zinc-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-md"
      >
        <span className="w-8 h-8 rounded-lg overflow-hidden bg-black border border-white/[0.1] flex items-start justify-center shrink-0">
          <img
            src="/assets/aistudio/image_a7a461b4.png"
            alt="Emblema Arara ARACAST"
            referrerPolicy="no-referrer"
            className="w-full h-[120%] max-w-none object-cover object-top"
          />
        </span>
        <span className="tracking-wide">
          ARA<span className="text-sky-400">CAST</span>
        </span>
      </a>

      <nav aria-label="Navegação principal" className="relative z-10 flex items-center gap-6 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                active
                  ? 'text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-sky-400 via-emerald-400 to-amber-400"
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
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
            <span>
              AO VIVO ({livePlatformCount}) · {formatUptime(streamDurationSec)}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleRecording}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#090C11] ${
            isRecording
              ? 'bg-rose-600/20 hover:bg-rose-600/30 text-rose-100 border border-rose-500/45 focus-visible:ring-rose-400'
              : 'bg-sky-400 hover:bg-sky-300 text-slate-950 focus-visible:ring-sky-400'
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
              <Circle className="w-3 h-3 fill-rose-600 text-rose-600" aria-hidden="true" />
              <span>Gravar {recordingFormat.toUpperCase()}</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
