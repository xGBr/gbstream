import React, { useEffect, useState } from 'react';
import {
  Headphones,
  HelpCircle,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Share2,
  Sliders,
  Speaker,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AudioInputDevice,
  AudioOutputDevice,
  MicInputConfig,
  ShareAudioConfig,
  ShareAudioMode,
} from '../types/studio';

interface AudioSettingsViewProps {
  hdmiGain: number;
  hdmiMuted: boolean;
  hdmiMonitor: boolean;
  audioDelayMs: number;
  audioInputs: AudioInputDevice[];
  selectedAudioInputId: string;
  audioInputStatus: string | null;
  micConfig: MicInputConfig;
  micStatus: string | null;
  audioOutputs: AudioOutputDevice[];
  selectedAudioOutputId: string;
  audioOutputStatus: string | null;
  isScanningOutputs: boolean;
  shareConfig: ShareAudioConfig;
  onChangeHdmiGain: (val: number) => void;
  onToggleHdmiMute: () => void;
  onToggleHdmiMonitor: () => void;
  onChangeAudioDelay: (ms: number) => void;
  onSelectAudioInput: (deviceId: string) => void;
  onUpdateMicConfig: (patch: Partial<MicInputConfig>) => void;
  onSelectAudioOutput: (deviceId: string) => void;
  onVerifyAudioOutputs: () => void;
  onToggleShareEnabled: () => void;
  onChangeShareMode: (mode: ShareAudioMode) => void;
  onSelectShareOutput: (deviceId: string) => void;
  onChangeShareGain: (val: number) => void;
  onResetCaptureAudio: () => void;
  onResetMicConfig: () => void;
  onResetPrimaryOutput: () => void;
  onResetShareOutput: () => void;
  onResetAllAudio: () => void;
}

export const AudioSettingsView: React.FC<AudioSettingsViewProps> = ({
  hdmiGain,
  hdmiMuted,
  hdmiMonitor,
  audioDelayMs,
  audioInputs,
  selectedAudioInputId,
  audioInputStatus,
  micConfig,
  micStatus,
  audioOutputs,
  selectedAudioOutputId,
  audioOutputStatus,
  isScanningOutputs,
  shareConfig,
  onChangeHdmiGain,
  onToggleHdmiMute,
  onToggleHdmiMonitor,
  onChangeAudioDelay,
  onSelectAudioInput,
  onUpdateMicConfig,
  onSelectAudioOutput,
  onVerifyAudioOutputs,
  onToggleShareEnabled,
  onChangeShareMode,
  onSelectShareOutput,
  onChangeShareGain,
  onResetCaptureAudio,
  onResetMicConfig,
  onResetPrimaryOutput,
  onResetShareOutput,
  onResetAllAudio,
}) => {
  const [testNote, setTestNote] = useState<string | null>(null);
  const [shareTestNote, setShareTestNote] = useState<string | null>(null);
  const [showTsGuide, setShowTsGuide] = useState(false);

  useEffect(() => {
    if (!showTsGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowTsGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showTsGuide]);

  const playTestToneToOutput = async (
    targetSinkId: string,
    setFeedback: (msg: string | null) => void
  ) => {
    setFeedback(null);
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        setFeedback('Web Audio indisponível.');
        return;
      }
      const ctx = new AudioCtx() as AudioContext & {
        setSinkId?: (id: string) => Promise<void>;
      };
      if (
        targetSinkId &&
        targetSinkId !== 'default' &&
        !targetSinkId.startsWith('tauri:') &&
        typeof ctx.setSinkId === 'function'
      ) {
        try {
          await ctx.setSinkId(targetSinkId);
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

      setFeedback('Tom enviado');
      window.setTimeout(() => {
        setFeedback(null);
        ctx.close().catch(() => undefined);
      }, 1500);
    } catch {
      setFeedback('Falha no teste.');
    }
  };

  const hasVirtualCable = audioOutputs.some((d) => d.isVirtualCable);
  const sameOutputSelected =
    shareConfig.enabled &&
    Boolean(shareConfig.outputId) &&
    shareConfig.outputId === selectedAudioOutputId;
  const activeShareLabel =
    audioOutputs.find((d) => d.deviceId === shareConfig.outputId)?.label ??
    'Padrão do Sistema';

  return (
    <>
      <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-100">
              Configurações de Som
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              Gerencie a entrada de áudio da placa de captura, seu microfone, a saída do fone e o canal secundário para Stream ou TeamSpeak.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="reset-all-audio-btn"
              onClick={onResetAllAudio}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Redefinir Tudo</span>
            </button>

            <button
              type="button"
              data-testid="verify-audio-devices-btn"
              onClick={onVerifyAudioOutputs}
              disabled={isScanningOutputs}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs font-semibold text-zinc-100 hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isScanningOutputs ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isScanningOutputs ? 'Verificando...' : 'Verificar Dispositivos'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Card 1: Entrada de Som da Placa de Captura */}
          <section
            aria-label="Entrada de Som da Placa de Captura"
            className="rounded-xl bg-[#12151B] border border-white/[0.08] p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-rose-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Entrada de Som (Placa de Captura)
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleHdmiMonitor}
                  aria-pressed={hdmiMonitor}
                  aria-label={hdmiMonitor ? 'Desativar retorno nos fones' : 'Ouvir retorno nos fones'}
                  title="Monitorar áudio da placa na Saída Principal (seu fone)"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                    hdmiMonitor
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{hdmiMonitor ? 'Retorno Ativo' : 'Sem Retorno'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleHdmiMute}
                  aria-label={hdmiMuted ? 'Ativar áudio da captura' : 'Silenciar áudio da captura'}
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
                <button
                  type="button"
                  data-testid="reset-capture-audio-btn"
                  onClick={onResetCaptureAudio}
                  title="Redefinir entrada, volume (90%) e retorno da placa"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Redefinir</span>
                </button>
              </div>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-zinc-400">Dispositivo de Entrada HDMI / USB</span>
              <select
                aria-label="Selecionar entrada de áudio da placa de captura"
                data-testid="capture-audio-input-select"
                value={selectedAudioInputId}
                onChange={(e) => onSelectAudioInput(e.target.value)}
                className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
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
            </label>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Volume da Captura</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {hdmiMuted ? '0%' : `${hdmiGain}%`}
                </span>
              </div>
              <input
                type="range"
                aria-label="Volume de entrada da placa de captura"
                min={0}
                max={100}
                value={hdmiGain}
                onChange={(e) => onChangeHdmiGain(Number(e.target.value))}
                className="w-full accent-rose-500 cursor-pointer"
              />
            </div>

            <p className="text-[11px] text-zinc-500">
              {audioInputStatus ?? 'Captura digital UAC 48 kHz sem filtros de voz.'}
            </p>
          </section>

          {/* Card 2: Entrada de Microfone */}
          <section
            aria-label="Entrada de Microfone"
            data-testid="mic-settings-card"
            className="rounded-xl bg-[#12151B] border border-white/[0.08] p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {micConfig.enabled && !micConfig.muted ? (
                  <Mic className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <MicOff className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                )}
                <h2 className="text-sm font-semibold text-zinc-100">
                  Entrada de Microfone
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="toggle-mic-enabled"
                  aria-pressed={micConfig.enabled}
                  onClick={() => onUpdateMicConfig({ enabled: !micConfig.enabled })}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                    micConfig.enabled
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
                  }`}
                >
                  {micConfig.enabled ? 'Microfone Ativo' : 'Ativar Microfone'}
                </button>
                <button
                  type="button"
                  disabled={!micConfig.enabled}
                  onClick={() => onUpdateMicConfig({ muted: !micConfig.muted })}
                  aria-label={micConfig.muted ? 'Ativar voz do microfone' : 'Mutar microfone'}
                  className={`p-1.5 rounded-md border text-xs transition-colors cursor-pointer disabled:opacity-45 ${
                    micConfig.muted
                      ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
                  }`}
                >
                  {micConfig.muted ? (
                    <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  data-testid="reset-mic-config-btn"
                  onClick={onResetMicConfig}
                  title="Redefinir configurações de microfone"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Redefinir</span>
                </button>
              </div>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-zinc-400">Dispositivo de Microfone</span>
              <select
                aria-label="Selecionar microfone"
                data-testid="mic-input-select"
                value={micConfig.deviceId}
                onChange={(e) => onUpdateMicConfig({ deviceId: e.target.value })}
                className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                {audioInputs.length === 0 ? (
                  <option value="">Microfone Padrão do Sistema</option>
                ) : (
                  audioInputs.map((dev) => (
                    <option key={dev.deviceId} value={dev.deviceId}>
                      {dev.label}
                    </option>
                  ))
                )}
              </select>
            </label>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Ganho do Microfone</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {!micConfig.enabled || micConfig.muted ? 'Off' : `${micConfig.gain}%`}
                </span>
              </div>
              <input
                type="range"
                aria-label="Volume do microfone"
                disabled={!micConfig.enabled}
                min={0}
                max={150}
                value={micConfig.gain}
                onChange={(e) => onUpdateMicConfig({ gain: Number(e.target.value) })}
                className="w-full accent-emerald-500 cursor-pointer disabled:opacity-50"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={micConfig.noiseSuppression}
                  onChange={(e) =>
                    onUpdateMicConfig({ noiseSuppression: e.target.checked })
                  }
                  className="accent-emerald-500 rounded cursor-pointer"
                />
                <span>Supressão de ruído &amp; eco no microfone</span>
              </label>
              <span className="text-[11px] text-zinc-500 truncate">
                {micStatus ?? (micConfig.enabled ? 'Mixado na Live e Gravação' : 'Desativado')}
              </span>
            </div>
          </section>

          {/* Card 3: Saída de Som Principal (Seu Fone / Caixa) */}
          <section
            aria-label="Saída de Som Principal"
            className="rounded-xl bg-[#12151B] border border-white/[0.08] p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Speaker className="w-4 h-4 text-zinc-300" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Saída de Som (Seu Fone / Caixa)
                </h2>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => playTestToneToOutput(selectedAudioOutputId, setTestNote)}
                  className="px-3 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                >
                  {testNote ?? 'Testar Saída'}
                </button>
                <button
                  type="button"
                  data-testid="reset-primary-output-btn"
                  onClick={onResetPrimaryOutput}
                  title="Voltar para Padrão do Sistema"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Redefinir</span>
                </button>
              </div>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-zinc-400">Dispositivo de Saída Principal</span>
              <select
                aria-label="Selecionar dispositivo de saída de áudio"
                data-testid="audio-output-select"
                value={selectedAudioOutputId}
                onChange={(e) => onSelectAudioOutput(e.target.value)}
                className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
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
            </label>

            <p className="text-[11px] text-zinc-500">
              {audioOutputStatus ??
                `${audioOutputs.length || 1} saída(s) detectada(s) · Clique em Verificar Dispositivos se os nomes aparecerem genéricos.`}
            </p>
          </section>

          {/* Card 4: Saída 2 (Stream / TeamSpeak) & Sincronia Áudio / Vídeo */}
          <section
            aria-label="Saída 2 e Sincronia"
            data-testid="teamspeak-output-card"
            className="rounded-xl bg-[#12151B] border border-white/[0.08] p-5 flex flex-col gap-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Share2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-zinc-100">Saída 2</h2>
                <div
                  role="group"
                  aria-label="Modo da Saída 2"
                  className="inline-flex items-center p-0.5 rounded bg-zinc-900 border border-white/[0.08]"
                >
                  <button
                    type="button"
                    data-testid="share-mode-stream"
                    aria-pressed={shareConfig.mode === 'stream'}
                    onClick={() => onChangeShareMode('stream')}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                      shareConfig.mode === 'stream'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Stream
                  </button>
                  <button
                    type="button"
                    data-testid="share-mode-ts"
                    aria-pressed={shareConfig.mode === 'teamspeak'}
                    onClick={() => onChangeShareMode('teamspeak')}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                      shareConfig.mode === 'teamspeak'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    TS
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="toggle-share-output"
                  aria-pressed={shareConfig.enabled}
                  onClick={onToggleShareEnabled}
                  className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                    shareConfig.enabled
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
                  }`}
                >
                  {shareConfig.enabled ? 'Ativa' : 'Ativar'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    playTestToneToOutput(shareConfig.outputId || 'default', setShareTestNote)
                  }
                  className="px-2.5 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white cursor-pointer"
                >
                  {shareTestNote ?? 'Testar'}
                </button>
                <button
                  type="button"
                  data-testid="open-ts-guide"
                  onClick={() => setShowTsGuide(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                  <span>Guia</span>
                </button>
                <button
                  type="button"
                  data-testid="reset-share-output-btn"
                  onClick={onResetShareOutput}
                  title="Redefinir configurações da Saída 2"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Redefinir</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <label className="sm:col-span-7 flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Cabo Virtual / 2ª Saída</span>
                <select
                  aria-label="Selecionar 2ª saída para Stream ou TeamSpeak"
                  value={shareConfig.outputId || selectedAudioOutputId}
                  onChange={(e) => onSelectShareOutput(e.target.value)}
                  className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  {audioOutputs.length === 0 ? (
                    <option value="default">Padrão do Sistema</option>
                  ) : (
                    audioOutputs.map((dev) => (
                      <option key={dev.deviceId} value={dev.deviceId}>
                        {dev.isVirtualCable ? `★ ${dev.label}` : dev.label}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="sm:col-span-5 flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Volume Saída 2</span>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {shareConfig.enabled ? `${shareConfig.gain}%` : 'Off'}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Volume da 2ª saída"
                  min={0}
                  max={100}
                  value={shareConfig.gain}
                  onChange={(e) => onChangeShareGain(Number(e.target.value))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </label>
            </div>

            <p
              className={`text-[11px] ${
                sameOutputSelected
                  ? 'text-amber-300'
                  : shareConfig.enabled
                  ? 'text-emerald-300/90'
                  : 'text-zinc-500'
              }`}
            >
              {sameOutputSelected
                ? 'Mesma saída do fone — escolha um Cabo Virtual (VB-Cable / Wave Link).'
                : shareConfig.enabled
                ? shareConfig.mode === 'stream'
                  ? `Stream limpo (${shareConfig.gain}%) → ${activeShareLabel}`
                  : `Enviando p/ ${activeShareLabel}`
                : hasVirtualCable
                ? 'Bus virtual pronto — clique em Ativar.'
                : 'Sem cabo virtual detectado — clique em Guia.'}
            </p>

            {/* Sincronia Áudio / Vídeo */}
            <div className="pt-3 border-t border-white/[0.06] flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-zinc-300 font-medium">
                  <Sliders className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                  Sincronia Áudio / Vídeo
                </span>
                <div className="flex items-center gap-2">
                  <span
                    data-testid="audio-delay-value"
                    className="font-mono tabular-nums text-zinc-300"
                  >
                    {audioDelayMs > 0 ? `+${audioDelayMs}` : audioDelayMs} ms
                  </span>
                  <button
                    type="button"
                    data-testid="reset-audio-delay-btn"
                    onClick={() => onChangeAudioDelay(0)}
                    title="Redefinir atraso de sincronia para 0 ms"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border text-[11px] transition-colors cursor-pointer ${
                      audioDelayMs !== 0
                        ? 'border-rose-500/40 text-rose-300 hover:bg-rose-500/15'
                        : 'border-white/[0.08] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Redefinir</span>
                  </button>
                </div>
              </div>
              <input
                type="range"
                aria-label="Sincronia de áudio em milissegundos"
                data-testid="audio-delay-slider"
                min={-100}
                max={250}
                step={5}
                value={audioDelayMs}
                onChange={(e) => onChangeAudioDelay(Number(e.target.value))}
                className="w-full accent-rose-500 cursor-pointer"
              />
            </div>
          </section>
        </div>
      </div>

      {showTsGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowTsGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ts-guide-title"
            data-testid="teamspeak-guide-dialog"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-xl bg-[#12151B] border border-white/15 p-5 shadow-2xl space-y-4 text-xs text-zinc-300 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="ts-guide-title" className="text-sm font-semibold text-zinc-100">
                  Guia da Saída 2 · Modo Stream (OBS/Live) &amp; TeamSpeak
                </h2>
                <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                  A Saída 2 envia um feed de áudio limpo e sincronizado, independente do volume ou do mudo do seu fone na saída principal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTsGuide(false)}
                aria-label="Fechar guia de áudio"
                className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-lg bg-[#0B0D10] border border-rose-500/25 p-3.5 space-y-2 leading-relaxed">
              <p className="font-semibold text-rose-300">
                Modo Stream (OBS / Streamlabs — áudio do jogo isolado da sua call)
              </p>
              <ol className="list-decimal list-inside space-y-1 text-zinc-300">
                <li>
                  Selecione <strong className="text-white">Stream</strong> na Saída 2 e escolha um canal virtual como <span className="font-mono text-emerald-300">CABLE Input</span>, <span className="font-mono text-emerald-300">VoiceMeeter Input</span> ou <span className="font-mono text-emerald-300">Wave Link Stream</span>.
                </li>
                <li>
                  Deixe o volume da Saída 2 em <strong className="text-white">80–100%</strong> — mesmo que você abaixe ou mute seu fone na Saída 1, a live continua ouvindo o jogo normalmente.
                </li>
                <li>
                  No <strong className="text-white">OBS Studio</strong>, adicione uma fonte apontando para <strong className="text-white">CABLE Output</strong>. Assim o som do jogo fica separado do Discord/TeamSpeak.
                </li>
              </ol>
            </div>

            <div className="rounded-lg bg-[#0B0D10] border border-emerald-500/25 p-3.5 space-y-2 leading-relaxed">
              <p className="font-semibold text-emerald-300">
                Modo TeamSpeak (compartilhar o som do jogo com amigos na call)
              </p>
              <ol className="list-decimal list-inside space-y-1 text-zinc-300">
                <li>
                  Instale o <strong className="text-white">VB-Audio Virtual Cable</strong> e clique em <strong className="text-white">Verificar Dispositivos</strong>.
                </li>
                <li>
                  Deixe <strong className="text-white">Saída de Som</strong> no seu fone normal e ative <strong className="text-white">Saída 2 · TS</strong> em <span className="font-mono text-emerald-300">★ CABLE Input</span> (50–70%).
                </li>
                <li>
                  No <strong className="text-white">TeamSpeak</strong>: abra uma 2ª instância com <code className="text-emerald-300 font-mono">--nosingleinstance</code> usando <strong className="text-white">CABLE Output</strong> em <em>Options → Capture</em>, marque <em>Continuous Transmission</em> e desmarque <em>Echo cancellation</em> / <em>Noise reduction</em>.
                </li>
              </ol>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onVerifyAudioOutputs}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                Verificar Dispositivos Agora
              </button>
              <button
                type="button"
                onClick={() => setShowTsGuide(false)}
                className="px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
