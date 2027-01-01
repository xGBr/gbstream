import React from 'react';
import { formatUptime } from '../utils/studioLogic';
import { formatStorage } from '../utils/headerStatus';

interface StatusBarProps {
  hasSignal: boolean;
  isRecording: boolean;
  isRecordingPaused?: boolean;
  recordingDurationSec: number;
  /** Espaço livre do disco da pasta de capturas, em bytes (null = não sei). */
  freeStorageBytes: number | null;
  /** "Stereo 48 kHz". */
  audioLabel: string;
  /** Selo de versão (abre o painel de atualização). */
  versionSlot?: React.ReactNode;
}

/** Rodapé: estado da captura, espaço livre, formato do áudio e versão do app. */
export const StatusBar: React.FC<StatusBarProps> = React.memo(
  ({ hasSignal, isRecording, isRecordingPaused, recordingDurationSec, freeStorageBytes, audioLabel, versionSlot }) => {
    const status = isRecording
      ? `${isRecordingPaused ? 'Gravação pausada' : 'Gravando'} • ${formatUptime(recordingDurationSec)}`
      : hasSignal
      ? 'Capturando'
      : 'Pronto para capturar';
    const storage = freeStorageBytes === null ? '' : formatStorage(freeStorageBytes);

    return (
      <footer
        data-testid="status-bar"
        className="h-8 shrink-0 border-t border-white/[0.08] bg-[#111827] px-4 flex items-center justify-between gap-4 text-xs text-zinc-400"
      >
        <div className="flex items-center gap-4 min-w-0">
          <span data-testid="status-bar-state" className="inline-flex items-center gap-2 min-w-0 truncate">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${
                isRecording ? 'bg-rose-500 animate-pulse' : 'bg-emerald-400'
              }`}
            />
            <span className="truncate text-zinc-300">{status}</span>
          </span>
          {storage && (
            <>
              <span aria-hidden="true" className="h-3.5 w-px bg-white/[0.12]" />
              <span data-testid="status-bar-storage" className="whitespace-nowrap">
                Armazenamento disponível: {storage}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <span data-testid="status-bar-audio" className="whitespace-nowrap">
            Áudio: {audioLabel}
          </span>
          {versionSlot}
        </div>
      </footer>
    );
  }
);
StatusBar.displayName = 'StatusBar';
