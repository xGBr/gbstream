import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  CheckCircle2,
  Headphones,
  HelpCircle,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sliders,
  Speaker,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type {
  AudioBitDepth,
  AudioChannelLayout,
  AudioHardwareCapabilities,
  AudioInputDevice,
  AudioLimiterConfig,
  AudioMeterLevels,
  AudioOutputDevice,
  AudioQualityConfig,
  AudioRecordingCodec,
  AudioSampleRateHz,
  MicInputConfig,
  RecordingFormat,
  ShareAudioConfig,
  ShareAudioMode,
} from '../types/studio';
import {
  evaluateAudioCapturePlan,
  evaluateZeroLatencyPlan,
  formatAudioSampleRate,
  formatChannelLayoutLabel,
  isLoopbackAudioInput,
  isSameAudioOutputDevice,
} from '../utils/studioLogic';
import { AudioMixerConsole } from './AudioMixerConsole';

interface AudioSettingsViewProps {
  hasCaptureSignal: boolean;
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
  audioQuality: AudioQualityConfig;
  audioCapabilities: AudioHardwareCapabilities;
  isProbingAudioCaps: boolean;
  recordingFormat: RecordingFormat;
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
  onUpdateAudioQuality: (patch: Partial<AudioQualityConfig>) => void;
  onProbeAudioCapabilities: () => void;
  onResetAudioQuality: () => void;
  onSwitchRecordingToMkv: () => void;
  onResetCaptureAudio: () => void;
  onResetMicConfig: () => void;
  onResetPrimaryOutput: () => void;
  onResetShareOutput: () => void;
  onResetAllAudio: () => void;
  audioLimiterConfig: AudioLimiterConfig;
  audioMeterLevels: AudioMeterLevels;
  onUpdateAudioLimiter: (patch: Partial<AudioLimiterConfig>) => void;
  onResetAudioLimiter: () => void;
}

export const AudioSettingsView: React.FC<AudioSettingsViewProps> = ({
  hasCaptureSignal,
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
  audioQuality,
  audioCapabilities,
  isProbingAudioCaps,
  recordingFormat,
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
  onUpdateAudioQuality,
  onProbeAudioCapabilities,
  onResetAudioQuality,
  onSwitchRecordingToMkv,
  onResetCaptureAudio,
  onResetMicConfig,
  onResetPrimaryOutput,
  onResetShareOutput,
  onResetAllAudio,
  audioLimiterConfig,
  audioMeterLevels,
  onUpdateAudioLimiter,
  onResetAudioLimiter,
}) => {
  const [testNote, setTestNote] = useState<string | null>(null);
  const [shareTestNote, setShareTestNote] = useState<string | null>(null);
  const [showTsGuide, setShowTsGuide] = useState(false);

  const audioPlan = useMemo(
    () => evaluateAudioCapturePlan(audioQuality, audioCapabilities, recordingFormat),
    [audioQuality, audioCapabilities, recordingFormat]
  );

  const zeroLatencyPlan = useMemo(
    () =>
      evaluateZeroLatencyPlan({
        enabled: audioQuality.zeroLatencyMode,
        hasCaptureSignal,
        audioDelayMs,
        limiterEnabled: audioLimiterConfig.enabled,
        directLpcmPassthrough: audioQuality.directLpcmPassthrough,
        sampleRateHz: audioQuality.sampleRateHz,
      }),
    [
      audioQuality.zeroLatencyMode,
      audioQuality.directLpcmPassthrough,
      audioQuality.sampleRateHz,
      hasCaptureSignal,
      audioDelayMs,
      audioLimiterConfig.enabled,
    ]
  );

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
    isSameAudioOutputDevice(shareConfig.outputId, selectedAudioOutputId);
  const activeShareLabel =
    audioOutputs.find((d) => d.deviceId === shareConfig.outputId)?.label ??
    'Padrão do Sistema';
  const selectedHdmiInput = audioInputs.find((d) => d.deviceId === selectedAudioInputId);
  const selectedInputIsLoopback = Boolean(
    selectedHdmiInput &&
      isLoopbackAudioInput(selectedHdmiInput.label, selectedHdmiInput.deviceId)
  );
  const activeHdmiInputLabel =
    selectedHdmiInput?.label ?? 'Automático (Placa de Captura)';
  const activeMicInputLabel =
    audioInputs.find((d) => d.deviceId === micConfig.deviceId)?.label ??
    'Microfone Padrão do Sistema';

  return (
    <>
      <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-100">
              Configurações de Som
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              Misture o áudio do jogo (HDMI), microfone e saída secundária em tempo real com medidores VU dedicados.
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

        {/* Mesa de Mixagem Detalhada com Faders Individuais & VU Meters em Tempo Real */}
        <AudioMixerConsole
          hdmiGain={hdmiGain}
          hdmiMuted={hdmiMuted}
          hdmiMonitor={hdmiMonitor}
          hdmiSourceLabel={activeHdmiInputLabel}
          micConfig={micConfig}
          micSourceLabel={activeMicInputLabel}
          shareConfig={shareConfig}
          shareOutputLabel={activeShareLabel}
          audioLimiterConfig={audioLimiterConfig}
          audioMeterLevels={audioMeterLevels}
          onChangeHdmiGain={onChangeHdmiGain}
          onToggleHdmiMute={onToggleHdmiMute}
          onToggleHdmiMonitor={onToggleHdmiMonitor}
          onResetCaptureAudio={onResetCaptureAudio}
          onUpdateMicConfig={onUpdateMicConfig}
          onResetMicConfig={onResetMicConfig}
          onToggleShareEnabled={onToggleShareEnabled}
          onChangeShareMode={onChangeShareMode}
          onChangeShareGain={onChangeShareGain}
          onResetShareOutput={onResetShareOutput}
          onUpdateAudioLimiter={onUpdateAudioLimiter}
          onResetAudioLimiter={onResetAudioLimiter}
        />

        {/* Card Destaque: Modo Latência Zero (Console → PC) */}
        <section
          aria-label="Modo Latência Zero de Áudio"
          data-testid="zero-latency-card"
          className={`rounded-xl border p-5 flex flex-col gap-3.5 transition-colors ${
            zeroLatencyPlan.isActive
              ? 'bg-emerald-950/20 border-emerald-500/40'
              : zeroLatencyPlan.enabled
              ? 'bg-amber-950/15 border-amber-400/35'
              : 'bg-[#10151E] border-white/[0.08]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div
                className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                  zeroLatencyPlan.isActive
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : zeroLatencyPlan.enabled
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                }`}
              >
                <Zap className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Modo Latência Zero (Console → PC)
                  </h2>
                  <span
                    data-testid="zero-latency-status-badge"
                    className={`inline-flex items-center gap-1.5 text-[10.5px] font-mono font-semibold px-2 py-0.5 rounded border ${
                      zeroLatencyPlan.isActive
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : zeroLatencyPlan.enabled
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                        : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                    }`}
                  >
                    {zeroLatencyPlan.isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                    )}
                    <span>{zeroLatencyPlan.statusLabel}</span>
                  </span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Desativa buffers extras de processamento (DelayNode, lookahead do compressor e DSP do navegador) automaticamente quando a placa de captura estiver conectada, reduzindo o atraso de som entre o console e o PC.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <div
                data-testid="zero-latency-estimate"
                className="text-right font-mono tabular-nums"
              >
                <div className="text-xs font-semibold text-zinc-100">
                  ~{zeroLatencyPlan.estimatedLatencyMs} ms
                </div>
                <div
                  className={`text-[10.5px] ${
                    zeroLatencyPlan.enabled ? 'text-emerald-300' : 'text-zinc-500'
                  }`}
                >
                  {zeroLatencyPlan.enabled
                    ? `-${zeroLatencyPlan.savedLatencyMs} ms ao conectar`
                    : 'Pipeline padrão'}
                </div>
              </div>

              <button
                type="button"
                role="switch"
                data-testid="zero-latency-toggle"
                aria-checked={audioQuality.zeroLatencyMode}
                aria-label="Ativar Modo Latência Zero no áudio da placa de captura"
                onClick={() =>
                  onUpdateAudioQuality({
                    zeroLatencyMode: !audioQuality.zeroLatencyMode,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  audioQuality.zeroLatencyMode
                    ? 'bg-emerald-500 border-emerald-400'
                    : 'bg-zinc-800 border-white/[0.12]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    audioQuality.zeroLatencyMode ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {zeroLatencyPlan.enabled && (
            <div
              data-testid="zero-latency-bypass-list"
              className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/[0.07]"
            >
              <span className="text-[11px] font-medium text-zinc-400 mr-1">
                {zeroLatencyPlan.isActive
                  ? 'Buffers desativados agora:'
                  : 'Buffers que serão desativados ao conectar a placa:'}
              </span>
              {zeroLatencyPlan.bypassedStages.map((stage) => (
                <span
                  key={stage}
                  className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-[#090C11] border border-white/[0.08] text-zinc-200"
                >
                  {stage}
                </span>
              ))}
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Card 1: Entrada de Som da Placa de Captura */}
          <section
            aria-label="Entrada de Som da Placa de Captura"
            className="rounded-xl bg-[#10151E] border border-white/[0.08] p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-sky-400" aria-hidden="true" />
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
                className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <option value="">Automático (somente placa de captura)</option>
                {audioInputs.map((dev) => {
                  const isLoopback = isLoopbackAudioInput(dev.label, dev.deviceId);
                  return (
                    <option key={dev.deviceId} value={dev.deviceId}>
                      {dev.isElgato
                        ? `★ ${dev.label}`
                        : isLoopback
                        ? `${dev.label} (mixagem do PC — evite)`
                        : dev.label}
                    </option>
                  );
                })}
              </select>
            </label>

            {selectedInputIsLoopback ? (
              <div
                role="alert"
                data-testid="loopback-warning-banner"
                className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-400/35 px-3 py-2 text-[11px] text-amber-200 leading-relaxed"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Entrada de mixagem/padrão do PC bloqueada automaticamente para evitar eco e duplicação com YouTube ou lives. Escolha sua placa de captura na lista.
                </span>
              </div>
            ) : (
              <div
                data-testid="anti-loopback-status-note"
                className="flex items-start gap-2 rounded-lg bg-emerald-500/[0.06] border border-emerald-500/20 px-3 py-2 text-[11px] text-zinc-300 leading-relaxed"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Proteção anti-retorno ativa: a captura só inicia ao clicar em Conectar Placa e entradas de mixagem/padrão do PC nunca são capturadas automaticamente.
                </span>
              </div>
            )}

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
                className="w-full accent-sky-400 cursor-pointer"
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
            className="rounded-xl bg-[#10151E] border border-white/[0.08] p-5 flex flex-col gap-4"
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
                className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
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
            className="rounded-xl bg-[#10151E] border border-white/[0.08] p-5 flex flex-col gap-4"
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
                className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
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

          {/* Card 4: Saída 2 (Áudio Secundário) & Sincronia Áudio / Vídeo */}
          <section
            aria-label="Saída 2 e Sincronia"
            data-testid="teamspeak-output-card"
            className="rounded-xl bg-[#10151E] border border-white/[0.08] p-5 flex flex-col gap-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Saída 2 · Áudio Secundário
                  </h2>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Envia cópia limpa do áudio para cabo virtual, OBS ou chamada sem eco, independente do volume do seu fone.
                </p>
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
                  <HelpCircle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span>Passo a passo</span>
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

            {/* Seleção clara de finalidade da Saída 2 */}
            <div className="space-y-2">
              <div
                role="group"
                aria-label="Finalidade da Saída 2"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              >
                <button
                  type="button"
                  data-testid="share-mode-stream"
                  aria-pressed={shareConfig.mode === 'stream'}
                  onClick={() => onChangeShareMode('stream')}
                  className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                    shareConfig.mode === 'stream'
                      ? 'bg-emerald-500/12 border-emerald-500/45 text-emerald-200'
                      : 'bg-[#090C11] border-white/[0.08] text-zinc-300 hover:border-white/20'
                  }`}
                >
                  <div className="text-xs font-semibold">Live / OBS</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    Som do jogo + alertas de live em volume independente
                  </div>
                </button>
                <button
                  type="button"
                  data-testid="share-mode-ts"
                  aria-pressed={shareConfig.mode === 'teamspeak'}
                  onClick={() => onChangeShareMode('teamspeak')}
                  className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                    shareConfig.mode === 'teamspeak'
                      ? 'bg-sky-500/12 border-sky-400/45 text-sky-200'
                      : 'bg-[#090C11] border-white/[0.08] text-zinc-300 hover:border-white/20'
                  }`}
                >
                  <div className="text-xs font-semibold">Chamada de Voz</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    Apenas o som limpo do jogo para amigos na call
                  </div>
                </button>
              </div>

              <p
                data-testid="share-mode-howto"
                className="text-[11px] text-zinc-400 bg-[#090C11] border border-white/[0.06] rounded-lg px-3 py-2 leading-relaxed"
              >
                {shareConfig.mode === 'stream' ? (
                  <>
                    <strong className="text-zinc-200">Como usar:</strong> escolha um cabo virtual abaixo (ex.: CABLE Input), clique em <strong className="text-zinc-200">Ativar</strong> e selecione esse cabo no OBS. Você pode mutar seu fone sem cortar o áudio da live.
                  </>
                ) : (
                  <>
                    <strong className="text-zinc-200">Como usar:</strong> escolha um cabo virtual abaixo, clique em <strong className="text-zinc-200">Ativar</strong> e use a saída dele como entrada no Discord ou app de chamada — os alertas de live não vazam na conversa.
                  </>
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <label className="sm:col-span-7 flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Destino (Cabo Virtual / 2ª Saída)</span>
                <select
                  aria-label="Selecionar 2ª saída de áudio"
                  value={shareConfig.outputId || selectedAudioOutputId}
                  onChange={(e) => onSelectShareOutput(e.target.value)}
                  className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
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
                ? 'Mesma saída do fone — Saída 2 silenciada automaticamente para evitar áudio duplicado. Escolha um Cabo Virtual (VB-Cable / Wave Link).'
                : shareConfig.enabled
                ? shareConfig.mode === 'stream'
                  ? `Live / OBS (${shareConfig.gain}%) → ${activeShareLabel}`
                  : `Chamada de Voz (${shareConfig.gain}%) → ${activeShareLabel}`
                : hasVirtualCable
                ? 'Cabo virtual detectado — clique em Ativar para começar a enviar.'
                : 'Nenhum cabo virtual detectado — clique em Passo a passo para configurar.'}
            </p>

            {/* Sincronia Áudio / Vídeo */}
            <div className="pt-3 border-t border-white/[0.06] flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-zinc-300 font-medium">
                  <Sliders className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  Sincronia Áudio / Vídeo
                </span>
                <div className="flex items-center gap-2">
                  <span
                    data-testid="audio-delay-value"
                    className={`font-mono tabular-nums ${
                      zeroLatencyPlan.bypassDelayBuffer ? 'text-emerald-300' : 'text-zinc-300'
                    }`}
                  >
                    {zeroLatencyPlan.bypassDelayBuffer
                      ? 'Bypass (0 ms)'
                      : `${audioDelayMs > 0 ? `+${audioDelayMs}` : audioDelayMs} ms`}
                  </span>
                  <button
                    type="button"
                    data-testid="reset-audio-delay-btn"
                    disabled={zeroLatencyPlan.bypassDelayBuffer}
                    onClick={() => onChangeAudioDelay(0)}
                    title="Redefinir atraso de sincronia para 0 ms"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border text-[11px] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      audioDelayMs !== 0 && !zeroLatencyPlan.bypassDelayBuffer
                        ? 'border-sky-400/40 text-sky-300 hover:bg-sky-500/15'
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
                disabled={zeroLatencyPlan.bypassDelayBuffer}
                min={-100}
                max={250}
                step={5}
                value={zeroLatencyPlan.bypassDelayBuffer ? 0 : audioDelayMs}
                onChange={(e) => onChangeAudioDelay(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              />
              {zeroLatencyPlan.enabled && (
                <p className="text-[10.5px] text-emerald-300/85">
                  {zeroLatencyPlan.bypassDelayBuffer
                    ? 'Buffer de sincronia em bypass direto pelo Modo Latência Zero.'
                    : 'Modo Latência Zero armado: este buffer será ignorado automaticamente ao conectar a placa.'}
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Card 5: Surround (5.1 / 7.1) & Alta Fidelidade Sonora (Hi-Res / Lossless) */}
        <section
          aria-label="Áudio Surround e Alta Fidelidade Sonora"
          data-testid="surround-audio-card"
          className="rounded-xl bg-[#10151E] border border-white/[0.08] p-5 flex flex-col gap-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <AudioLines className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Áudio Surround &amp; Alta Fidelidade (Hi-Res / Lossless)
                </h2>
                <span
                  data-testid="audio-plan-summary-badge"
                  className="text-[11px] font-mono px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-sky-300"
                >
                  {audioPlan.summaryBadge}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Ativa captura e gravação em Surround 5.1 / 7.1, taxas de estúdio até 192 kHz / 24-bit e codecs sem perdas quando a placa de captura suportar LPCM multicanal ou UAC 2.0 Hi-Res.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="probe-audio-caps-btn"
                disabled={isProbingAudioCaps}
                onClick={onProbeAudioCapabilities}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 text-xs font-bold disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isProbingAudioCaps ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isProbingAudioCaps ? 'Detectando...' : 'Detectar Capacidades'}</span>
              </button>
              <button
                type="button"
                data-testid="reset-audio-quality-btn"
                onClick={onResetAudioQuality}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Redefinir</span>
              </button>
            </div>
          </div>

          {/* Leitura de capacidades reais detectadas na placa */}
          <div className="rounded-lg bg-[#090C11] border border-white/[0.07] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {audioCapabilities.probed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <AudioLines className="w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <span className="text-zinc-200 font-medium block truncate">
                  {audioCapabilities.probed
                    ? `Hardware detectado: ${audioCapabilities.deviceLabel}`
                    : 'Capacidades da placa ainda não inspecionadas'}
                </span>
                <span className="text-[11px] text-zinc-400 font-mono">
                  {audioCapabilities.probed
                    ? `Máx: ${formatChannelLayoutLabel(audioCapabilities.maxChannels)} · ${formatAudioSampleRate(audioCapabilities.maxSampleRateHz)} · ${audioCapabilities.maxSampleSizeBits}-bit`
                    : 'Clique em Detectar Capacidades ou conecte a captura para ler canais e taxa máxima da placa.'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              <span
                className={`px-2 py-0.5 rounded border ${
                  audioCapabilities.supportsSurround51
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-zinc-900 border-white/[0.07] text-zinc-500'
                }`}
              >
                5.1 {audioCapabilities.supportsSurround51 ? 'OK' : '—'}
              </span>
              <span
                className={`px-2 py-0.5 rounded border ${
                  audioCapabilities.supportsSurround71
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-zinc-900 border-white/[0.07] text-zinc-500'
                }`}
              >
                7.1 {audioCapabilities.supportsSurround71 ? 'OK' : '—'}
              </span>
              <span
                className={`px-2 py-0.5 rounded border ${
                  audioCapabilities.supportsHiRes96k
                    ? 'bg-sky-500/15 border-sky-400/35 text-sky-300'
                    : 'bg-zinc-900 border-white/[0.07] text-zinc-500'
                }`}
              >
                96 kHz {audioCapabilities.supportsHiRes96k ? 'OK' : '—'}
              </span>
              <span
                className={`px-2 py-0.5 rounded border ${
                  audioCapabilities.supportsHiRes192k
                    ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                    : 'bg-zinc-900 border-white/[0.07] text-zinc-500'
                }`}
              >
                192 kHz {audioCapabilities.supportsHiRes192k ? 'OK' : '—'}
              </span>
            </div>
          </div>

          {/* Seletor de canais Surround */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-zinc-300 font-medium">
                Layout de Canais (Captura &amp; Gravação)
              </span>
              <span className="font-mono text-[11px] text-zinc-400">
                Efetivo: {formatChannelLayoutLabel(audioPlan.effectiveChannels)}
              </span>
            </div>
            <div
              role="group"
              aria-label="Selecionar layout de canais de áudio"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2"
            >
              {(
                [
                  { id: 'auto', title: 'Auto (Placa)', sub: 'Usa o máximo suportado' },
                  { id: 'stereo_2_0', title: 'Estéreo 2.0', sub: '2 canais · Universal' },
                  { id: 'surround_5_1', title: 'Surround 5.1', sub: '6 canais · LPCM / HDMI' },
                  { id: 'surround_7_1', title: 'Surround 7.1', sub: '8 canais · Cinema / Pro' },
                ] as Array<{ id: AudioChannelLayout; title: string; sub: string }>
              ).map((opt) => {
                const active = audioQuality.channelLayout === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`channel-layout-${opt.id}`}
                    aria-pressed={active}
                    onClick={() => onUpdateAudioQuality({ channelLayout: opt.id })}
                    className={`rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      active
                        ? 'bg-sky-500/15 border-sky-400/55 text-zinc-100'
                        : 'bg-[#090C11] border-white/[0.07] text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    <span className="block text-xs font-semibold">{opt.title}</span>
                    <span className="block text-[10px] text-zinc-400 mt-0.5">{opt.sub}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Taxa de Amostragem, Profundidade de Bits, Codec e Bitrate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-zinc-400">Taxa de Amostragem</span>
              <select
                aria-label="Taxa de amostragem do áudio"
                data-testid="audio-sample-rate-select"
                value={audioQuality.sampleRateHz}
                onChange={(e) =>
                  onUpdateAudioQuality({
                    sampleRateHz: Number(e.target.value) as AudioSampleRateHz,
                  })
                }
                className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <option value={48000}>48 kHz (Padrão HDMI / Broadcast)</option>
                <option value={96000}>96 kHz (Hi-Res Estúdio)</option>
                <option value={192000}>192 kHz (Master Audiófilo)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-zinc-400">Profundidade de Bits</span>
              <select
                aria-label="Profundidade de bits do áudio"
                data-testid="audio-bit-depth-select"
                value={audioQuality.bitDepth}
                onChange={(e) =>
                  onUpdateAudioQuality({
                    bitDepth: Number(e.target.value) as AudioBitDepth,
                  })
                }
                className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <option value={24}>24-bit PCM (Estúdio / Hi-Res)</option>
                <option value={16}>16-bit PCM (Padrão HDMI)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-zinc-400">Codec de Gravação</span>
              <select
                aria-label="Codec de áudio para gravação"
                data-testid="audio-recording-codec-select"
                value={audioQuality.recordingCodec}
                onChange={(e) =>
                  onUpdateAudioQuality({
                    recordingCodec: e.target.value as AudioRecordingCodec,
                  })
                }
                className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <option value="opus">Opus (Alta Eficiência · 2.0 / 5.1 / 7.1)</option>
                <option value="aac">AAC (Máxima Compatibilidade MP4)</option>
                <option value="flac">FLAC (Sem Perdas · Lossless MKV)</option>
                <option value="pcm_24">PCM 24-bit (Sem Compressão · Master)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-zinc-400">
                {audioPlan.isLosslessCodec
                  ? 'Taxa Estimada (Lossless)'
                  : 'Bitrate Base (Estéreo)'}
              </span>
              {audioPlan.isLosslessCodec ? (
                <div
                  data-testid="audio-estimated-bitrate"
                  className="bg-zinc-900/70 border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-emerald-300"
                >
                  ~{audioPlan.estimatedAudioBitrateKbps.toLocaleString('pt-BR')} kbps
                </div>
              ) : (
                <select
                  aria-label="Bitrate de gravação de áudio"
                  data-testid="audio-recording-bitrate-select"
                  value={audioQuality.recordingBitrateKbps}
                  onChange={(e) =>
                    onUpdateAudioQuality({
                      recordingBitrateKbps: Number(
                        e.target.value
                      ) as AudioQualityConfig['recordingBitrateKbps'],
                    })
                  }
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <option value={192}>192 kbps (Padrão)</option>
                  <option value={320}>320 kbps (Alta Qualidade)</option>
                  <option value={512}>512 kbps (Surround / Estúdio)</option>
                  <option value={768}>768 kbps (Ultra 5.1 / 7.1)</option>
                </select>
              )}
            </label>
          </div>

          {/* Toggles LPCM Direto e Downmix p/ Fone */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <label className="flex items-start gap-2.5 rounded-lg bg-[#090C11] border border-white/[0.06] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={audioQuality.directLpcmPassthrough}
                onChange={(e) =>
                  onUpdateAudioQuality({ directLpcmPassthrough: e.target.checked })
                }
                className="mt-0.5 accent-sky-400 rounded cursor-pointer"
              />
              <div>
                <span className="block text-xs font-medium text-zinc-200">
                  Modo LPCM Direto (Sem DSP / AGC)
                </span>
                <span className="block text-[11px] text-zinc-400 mt-0.5">
                  Desativa cancelamento de eco, supressão e ganho automático na entrada HDMI para preservar o sinal puro da placa.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg bg-[#090C11] border border-white/[0.06] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={audioQuality.headphoneDownmixStereo}
                onChange={(e) =>
                  onUpdateAudioQuality({ headphoneDownmixStereo: e.target.checked })
                }
                className="mt-0.5 accent-emerald-400 rounded cursor-pointer"
              />
              <div>
                <span className="block text-xs font-medium text-zinc-200">
                  Downmix 2.0 no Fone (Mantém Surround na Gravação)
                </span>
                <span className="block text-[11px] text-zinc-400 mt-0.5">
                  Converte 5.1/7.1 para o seu headset estéreo no retorno sem alterar os canais discretos gravados no arquivo.
                </span>
              </div>
            </label>
          </div>

          {/* Avisos honestos de fallback de hardware ou contêiner MKV */}
          {(audioPlan.hardwareWarning || audioPlan.containerWarning) && (
            <div className="space-y-2">
              {audioPlan.hardwareWarning && (
                <div
                  data-testid="audio-hardware-warning"
                  className="rounded-lg bg-amber-500/10 border border-amber-400/30 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{audioPlan.hardwareWarning}</span>
                </div>
              )}

              {audioPlan.containerWarning && (
                <div
                  data-testid="audio-container-warning"
                  className="rounded-lg bg-sky-500/10 border border-sky-400/30 px-3.5 py-2.5 text-xs text-sky-200 flex flex-wrap items-center justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{audioPlan.containerWarning}</span>
                  </div>
                  <button
                    type="button"
                    data-testid="switch-to-mkv-btn"
                    onClick={onSwitchRecordingToMkv}
                    className="px-2.5 py-1 rounded-md bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-[11px] shrink-0 cursor-pointer"
                  >
                    Mudar para MKV
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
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
            className="w-full max-w-2xl rounded-xl bg-[#10151E] border border-white/15 p-5 shadow-2xl space-y-4 text-xs text-zinc-300 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="ts-guide-title" className="text-sm font-semibold text-zinc-100">
                  Como usar a Saída 2 · Live / OBS &amp; Chamada de Voz
                </h2>
                <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                  A Saída 2 envia uma cópia limpa e sincronizada do áudio para um segundo destino, independente do volume ou do mudo do seu fone principal.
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

            <div className="rounded-lg bg-[#090C11] border border-sky-400/25 p-3.5 space-y-2 leading-relaxed">
              <p className="font-semibold text-sky-300">
                1. Modo Live / OBS (áudio do jogo isolado para sua transmissão)
              </p>
              <ol className="list-decimal list-inside space-y-1 text-zinc-300">
                <li>
                  Selecione <strong className="text-white">Live / OBS</strong> na Saída 2 e escolha um canal virtual como <span className="font-mono text-emerald-300">CABLE Input</span>, <span className="font-mono text-emerald-300">VoiceMeeter Input</span> ou <span className="font-mono text-emerald-300">Wave Link Stream</span>.
                </li>
                <li>
                  Deixe o volume da Saída 2 em <strong className="text-white">80–100%</strong> — mesmo que você abaixe ou mute seu fone na Saída 1, a live continua ouvindo o jogo e os alertas normalmente.
                </li>
                <li>
                  No <strong className="text-white">OBS Studio</strong>, adicione uma captura de áudio apontando para <strong className="text-white">CABLE Output</strong>. Assim o som do jogo fica separado da sua chamada de voz.
                </li>
              </ol>
            </div>

            <div className="rounded-lg bg-[#090C11] border border-emerald-500/25 p-3.5 space-y-2 leading-relaxed">
              <p className="font-semibold text-emerald-300">
                2. Modo Chamada de Voz (compartilhar o som do jogo com amigos sem eco)
              </p>
              <ol className="list-decimal list-inside space-y-1 text-zinc-300">
                <li>
                  Instale um cabo virtual como o <strong className="text-white">VB-Audio Virtual Cable</strong> e clique em <strong className="text-white">Verificar Dispositivos</strong>.
                </li>
                <li>
                  Mantenha a <strong className="text-white">Saída de Som</strong> no seu fone normal, selecione <strong className="text-white">Chamada de Voz</strong> na Saída 2 e aponte para <span className="font-mono text-emerald-300">★ CABLE Input</span> (50–70%).
                </li>
                <li>
                  No seu app de chamada (como <strong className="text-white">Discord</strong> ou outro chat de voz), selecione <strong className="text-white">CABLE Output</strong> como dispositivo de entrada e desative cancelamento de eco / redução de ruído para manter o som do jogo nítido.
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
