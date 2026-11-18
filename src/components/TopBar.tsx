import React from 'react';
import { Circle, Square } from 'lucide-react';
import type { NavTab, RecordingFormat } from '../types/studio';
import { formatUptime } from '../utils/studioLogic';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  isRecording: boolean;
  recordingDurationSec: number;
  recordingFormat: RecordingFormat;
  onToggleRecording: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'studio', label: 'Captura USB' },
  { id: 'streamer', label: 'Modo Streamer' },
  { id: 'overlays', label: 'Sobreposições' },
  { id: 'recording', label: 'Gravação' },
  { id: 'tauri', label: 'Rust & Tauri' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  isRecording,
  recordingDurationSec,
  recordingFormat,
  onToggleRecording,
}) => {
  return (
    <header className="h-14 border-b border-white/[0.08] bg-[#0B0D10] px-6 flex items-center justify-between gap-8 shrink-0">
      <a
        href="#studio"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('studio');
        }}
        className="font-display text-lg font-bold tracking-tight text-zinc-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-sm"
      >
        PulseCast
      </a>

      <nav aria-label="Navegação principal" className="flex items-center gap-6 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                active
                  ? 'text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-rose-500"
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onToggleRecording}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0D10] ${
            isRecording
              ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/15 focus-visible:ring-zinc-400'
              : 'bg-rose-600 hover:bg-rose-500 text-white focus-visible:ring-rose-500'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="w-3.5 h-3.5 fill-current text-rose-500" aria-hidden="true" />
              <span>Parar Gravação</span>
              <span className="font-mono tabular-nums text-zinc-300">
                · {formatUptime(recordingDurationSec)}
              </span>
            </>
          ) : (
            <>
              <Circle className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Gravar {recordingFormat.toUpperCase()}</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
