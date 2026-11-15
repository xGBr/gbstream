import React, { useState } from 'react';
import {
  Headphones,
  RefreshCw,
  Speaker,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AudioInputDevice, AudioOutputDevice } from '../types/studio';

interface AudioMixerBarProps {
  hdmiGain: number;
  hdmiMuted: boolean;
  hdmiMonitor: boolean;
  audioDelayMs: number;
  audioInputs: AudioInputDevice[];
  selectedAudioInputId: string;
  audioInputStatus: string | null;
  audioOutputs: AudioOutputDevice[];
  selectedAudioOutputId: string;
  audioOutputStatus: string | null;
  isScanningOutputs: boolean;
  onChangeHdmiGain: (val: number) => void;
  onToggleHdmiMute: () => void;
  onToggleHdmiMonitor: () => void;
  onChangeAudioDelay: (ms: number) => void;
  onSelectAudioInput: (deviceId: string) => void;
  onSelectAudioOutput: (deviceId: string) => void;
  onVerifyAudioOutputs: () => void;
}

export const AudioMixerBar: React.FC<AudioMixerBarProps> = ({
  hdmiGain,
  hdmiMuted,
  hdmiMonitor,
  audioDelayMs,
  audioInputs,
  selectedAudioInputId,
  audioInputStatus,
  audioOutputs,
  selectedAudioOutputId,
  audioOutputStatus,
  isScanningOutputs,
  onChangeHdmiGain,
  onToggleHdmiMute,
  onToggleHdmiMonitor,
  onChangeAudioDelay,
  onSelectAudioInput,
  onSelectAudioOutput,
  onVerifyAudioOutputs,
}) => {
  const [testNote, setTestNote] = useState<string | null>(null);

  const handleTestOutput = async () => {
    setTestNote(null);
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        setTestNote('Web Audio indisponível.');
        return;
      }
      const ctx = new AudioCtx() as AudioContext & {
        setSinkId?: (id: string) => Promise<void>;
      };
      if (
        selectedAudioOutputId &&
        selectedAudioOutputId !== 'default' &&
        !selectedAudioOutputId.startsWith('tauri:') &&
        typeof ctx.setSinkId === 'function'
      ) {
        try {
          await ctx.setSinkId(selectedAudioOutputId);
        } catch {
          // Mantém saída padrão caso o sinkId exija permissão adicional
        }
      }

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.11);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);

      setTestNote('Tom enviado');
      window.setTimeout(() => {
        setTestNote(null);
        ctx.close().catch(() => undefined);
      }, 1500);
    } catch {
      setTestNote('Falha ao reproduzir teste.');
    }
  };

  return (
    <section
      aria-label="Mixer de Áudio Integrado"
      className="rounded-xl bg-[#12151B] border border-white/[0.08] p-3.5 grid grid-cols-1 md:grid-cols-3 gap-4 shrink-0"
    >
      {/* Canal 1: Captura HDMI USB (Nintendo Switch / HD60 S+) */}
      <div className="flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-200 truncate">
            HDMI Áudio (HD60 S+)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleHdmiMonitor}
              aria-pressed={hdmiMonitor}
              aria-label={hdmiMonitor ? 'Desativar retorno HDMI' : 'Ouvir retorno HDMI'}
              title="Monitorar áudio do console/HDMI na saída selecionada"
              className={`p-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                hdmiMonitor
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onToggleHdmiMute}
              aria-label={hdmiMuted ? 'Ativar áudio HDMI' : 'Silenciar áudio HDMI'}
              className={`p-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                hdmiMuted
                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                  : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              {hdmiMuted ? (
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <select
          aria-label="Selecionar entrada de áudio USB/HDMI"
          value={selectedAudioInputId}
          onChange={(e) => onSelectAudioInput(e.target.value)}
          className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1 text-[11px] text-zinc-200 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          {audioInputs.length === 0 ? (
            <option value="">Entrada HDMI/USB Automática</option>
          ) : (
            audioInputs.map((dev) => (
              <option key={dev.deviceId} value={dev.deviceId}>
                {dev.isElgato ? `★ ${dev.label}` : dev.label}
              </option>
            ))
          )}
        </select>

        <div className="flex items-center gap-3">
          <input
            type="range"
            aria-label="Volume HDMI HD60 S+"
            min={0}
            max={100}
            value={hdmiGain}
            onChange={(e) => onChangeHdmiGain(Number(e.target.value))}
            className="w-full accent-rose-500 cursor-pointer"
          />
          <span className="text-xs font-mono tabular-nums text-zinc-400 w-9 text-right">
            {hdmiMuted ? '0%' : `${hdmiGain}%`}
          </span>
        </div>

        {audioInputStatus && (
          <p className="text-[11px] text-zinc-500 truncate" title={audioInputStatus}>
            {audioInputStatus}
          </p>
        )}
      </div>

      {/* Canal 2: Seleção e Verificação da Saída de Áudio */}
      <div className="flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200 truncate">
            <Speaker className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
            <span>Saída de Áudio</span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleTestOutput}
              title="Reproduzir som de teste na saída selecionada"
              className="px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              {testNote ?? 'Testar'}
            </button>
            <button
              type="button"
              onClick={onVerifyAudioOutputs}
              disabled={isScanningOutputs}
              aria-label="Verificar dispositivos de saída de áudio"
              title="Verificar dispositivos de áudio disponíveis (entrada USB e saída)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3 h-3 ${isScanningOutputs ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Verificar</span>
            </button>
          </div>
        </div>

        <select
          aria-label="Selecionar dispositivo de saída de áudio"
          value={selectedAudioOutputId}
          onChange={(e) => onSelectAudioOutput(e.target.value)}
          className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          {audioOutputs.length === 0 ? (
            <option value="default">Padrão do Sistema</option>
          ) : (
            audioOutputs.map((dev) => (
              <option key={dev.deviceId} value={dev.deviceId}>
                {dev.label}
              </option>
            ))
          )}
        </select>

        <p className="text-[11px] text-zinc-500 truncate" title={audioOutputStatus ?? undefined}>
          {audioOutputStatus ??
            `${audioOutputs.length || 1} saída(s) · Clique em Verificar para listar nomes`}
        </p>
      </div>

      {/* Canal 3: Compensação de Sincronia Elgato HD60 S+ */}
      <div className="flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-200">
            Sincronia Áudio / HDMI
          </span>
          <span className="text-xs font-mono tabular-nums text-zinc-300">
            {audioDelayMs > 0 ? `+${audioDelayMs}` : audioDelayMs} ms
          </span>
        </div>

        <p className="text-[11px] text-zinc-500 leading-snug">
          Ajusta atraso UAC 48kHz para alinhar som e imagem da HD60 S+.
        </p>

        <input
          type="range"
          aria-label="Sincronia de áudio em milissegundos"
          min={-100}
          max={250}
          step={5}
          value={audioDelayMs}
          onChange={(e) => onChangeAudioDelay(Number(e.target.value))}
          className="w-full accent-rose-500 cursor-pointer"
        />
      </div>
    </section>
  );
};
