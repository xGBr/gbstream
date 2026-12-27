import React, { useMemo, useState } from 'react';
import { useAudioMeterLevels } from '../utils/audioMeterStore';
import {
  AlertTriangle,
  Cable,
  Check,
  Headphones,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Speaker,
  Tv,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioInputDevice,
  AudioOutputDevice,
  AudioQualityConfig,
  MicInputConfig,
  RecordingFormat,
} from '../types/studio';
import { DEFAULT_AUDIO_CAPABILITIES } from '../utils/defaultState';
import {
  AUDIO_QUALITY_CHOICES,
  buildOutputChoices,
  detectAudioQualityChoice,
  type OutputKind,
} from '../utils/simpleAudio';
import { evaluateAudioCapturePlan, isLoopbackAudioInput } from '../utils/studioLogic';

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
  audioQuality: AudioQualityConfig;
  recordingFormat: RecordingFormat;
  onChangeHdmiGain: (val: number) => void;
  onToggleHdmiMute: () => void;
  onToggleHdmiMonitor: () => void;
  onChangeAudioDelay: (ms: number) => void;
  onSelectAudioInput: (deviceId: string) => void;
  onUpdateMicConfig: (patch: Partial<MicInputConfig>) => void;
  onSelectAudioOutput: (deviceId: string) => void;
  onVerifyAudioOutputs: () => void;
  onUpdateAudioQuality: (patch: Partial<AudioQualityConfig>) => void;
  onSwitchRecordingToMkv: () => void;
  onResetAllAudio: () => void;
}

const OUTPUT_ICON: Record<OutputKind, React.ReactNode> = {
  default: <Volume2 className="w-4 h-4" aria-hidden="true" />,
  headset: <Headphones className="w-4 h-4" aria-hidden="true" />,
  speaker: <Speaker className="w-4 h-4" aria-hidden="true" />,
  tv: <Tv className="w-4 h-4" aria-hidden="true" />,
  virtual: <Cable className="w-4 h-4" aria-hidden="true" />,
  other: <Speaker className="w-4 h-4" aria-hidden="true" />,
};

async function playTestTone(sinkId: string): Promise<boolean> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx() as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (sinkId && sinkId !== 'default' && !sinkId.startsWith('tauri:') && typeof ctx.setSinkId === 'function') {
      await ctx.setSinkId(sinkId).catch(() => undefined);
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.setValueAtTime(659.25, now + 0.11);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
    window.setTimeout(() => void ctx.close().catch(() => undefined), 1000);
    return true;
  } catch {
    return false;
  }
}

const LevelBar: React.FC<{ pct: number; clipping?: boolean; active: boolean }> = ({ pct, clipping, active }) => (
  <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden" aria-hidden="true">
    <div
      className={`h-full rounded-full transition-[width] duration-100 ${
        clipping ? 'bg-rose-500' : 'bg-emerald-400'
      }`}
      style={{ width: active ? `${Math.min(100, Math.max(0, pct))}%` : '0%' }}
    />
  </div>
);

/** Barras que assinam o VU sozinhas: só elas redesenham a cada leitura, não a tela inteira. */
const HdmiLevelBar: React.FC<{ active: boolean }> = ({ active }) => {
  const levels = useAudioMeterLevels();
  return <LevelBar pct={levels.hdmiPeakPct} clipping={levels.hdmiClipping} active={active} />;
};

const MicLevelBar: React.FC<{ active: boolean }> = ({ active }) => {
  const levels = useAudioMeterLevels();
  return <LevelBar pct={levels.micPeakPct} clipping={levels.micClipping} active={active} />;
};

const Card: React.FC<{ title: string; icon: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  icon,
  actions,
  children,
}) => (
  <section aria-label={title} className="rounded-xl bg-[#10151E] border border-white/[0.08] p-5 flex flex-col gap-4">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="text-sm font-semibold text-zinc-100">{title}</h2>
      </div>
      {actions}
    </div>
    {children}
  </section>
);

const SELECT_CLASS =
  'w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400';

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
  audioQuality,
  recordingFormat,
  onChangeHdmiGain,
  onToggleHdmiMute,
  onToggleHdmiMonitor,
  onChangeAudioDelay,
  onSelectAudioInput,
  onUpdateMicConfig,
  onSelectAudioOutput,
  onVerifyAudioOutputs,
  onUpdateAudioQuality,
  onSwitchRecordingToMkv,
  onResetAllAudio,
}) => {
  const [testNote, setTestNote] = useState<string | null>(null);

  const outputChoices = useMemo(() => buildOutputChoices(audioOutputs), [audioOutputs]);
  const selectedChoiceId = outputChoices.some((c) => c.deviceId === selectedAudioOutputId)
    ? selectedAudioOutputId
    : 'default';

  const qualityChoice = detectAudioQualityChoice(audioQuality);
  const containerWarning = useMemo(
    () => evaluateAudioCapturePlan(audioQuality, DEFAULT_AUDIO_CAPABILITIES, recordingFormat).containerWarning,
    [audioQuality, recordingFormat]
  );

  const selectedInput = audioInputs.find((d) => d.deviceId === selectedAudioInputId);
  const inputIsLoopback = Boolean(selectedInput && isLoopbackAudioInput(selectedInput.label, selectedInput.deviceId));

  const handleTest = async () => {
    const ok = await playTestTone(selectedChoiceId);
    setTestNote(ok ? 'Tom enviado' : 'Falha no teste');
    window.setTimeout(() => setTestNote(null), 1500);
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-8 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-100">Som</h1>
          <p className="text-sm text-zinc-400 mt-1">Escolha onde você ouve e ajuste o som do jogo e do microfone.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="reset-all-audio-btn"
            onClick={onResetAllAudio}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Redefinir tudo</span>
          </button>
          <button
            type="button"
            data-testid="verify-audio-devices-btn"
            onClick={onVerifyAudioOutputs}
            disabled={isScanningOutputs}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs font-semibold text-zinc-100 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanningOutputs ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isScanningOutputs ? 'Procurando…' : 'Atualizar dispositivos'}</span>
          </button>
        </div>
      </div>

      <Card
        title="Onde você escuta"
        icon={<Headphones className="w-4 h-4 text-sky-400" aria-hidden="true" />}
        actions={
          <button
            type="button"
            onClick={handleTest}
            className="px-3 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            {testNote ?? 'Testar som'}
          </button>
        }
      >
        <div role="radiogroup" aria-label="Saída de som" data-testid="audio-output-list" className="flex flex-col gap-1.5">
          {outputChoices.map((choice) => {
            const selected = choice.deviceId === selectedChoiceId;
            return (
              <button
                key={choice.deviceId}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={choice.deviceId === 'default' ? 'audio-output-default' : undefined}
                onClick={() => onSelectAudioOutput(choice.deviceId)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                  selected
                    ? 'bg-sky-400/15 border-sky-400/45 text-sky-100'
                    : 'bg-zinc-900/70 border-white/[0.08] text-zinc-200 hover:bg-zinc-800/80'
                }`}
              >
                <span className={selected ? 'text-sky-300' : 'text-zinc-400'}>{OUTPUT_ICON[choice.kind]}</span>
                <span className="flex-1 min-w-0 truncate">{choice.label}</span>
                {choice.kind === 'virtual' && <span className="text-[10px] text-zinc-500 shrink-0">cabo virtual</span>}
                {selected && <Check className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-zinc-500">
          {audioOutputStatus ??
            'Lista do próprio Windows. Plugou um fone novo? Clique em Atualizar dispositivos. Isso só muda o que você ouve; a gravação não é afetada.'}
        </p>
      </Card>

      <Card
        title="Som do console"
        icon={<Volume2 className="w-4 h-4 text-sky-400" aria-hidden="true" />}
        actions={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleHdmiMonitor}
              aria-pressed={hdmiMonitor}
              title="Ouvir o som da placa de captura no PC"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                hdmiMonitor
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{hdmiMonitor ? 'Ouvindo no PC' : 'Sem retorno'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleHdmiMute}
              aria-label={hdmiMuted ? 'Ativar som do console' : 'Silenciar som do console'}
              className={`p-1.5 rounded-md border cursor-pointer ${
                hdmiMuted
                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                  : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              {hdmiMuted ? <VolumeX className="w-3.5 h-3.5" aria-hidden="true" /> : <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
          </div>
        }
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-zinc-400">Entrada (placa de captura)</span>
          <select
            aria-label="Entrada de áudio da placa de captura"
            data-testid="capture-audio-input-select"
            value={selectedAudioInputId}
            onChange={(e) => onSelectAudioInput(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">Automático (placa de captura)</option>
            {audioInputs.map((dev) => (
              <option key={dev.deviceId} value={dev.deviceId}>
                {dev.isElgato ? `★ ${dev.label}` : isLoopbackAudioInput(dev.label, dev.deviceId) ? `${dev.label} (mixagem do PC, evite)` : dev.label}
              </option>
            ))}
          </select>
        </label>
        {inputIsLoopback && (
          <div role="alert" data-testid="loopback-warning-banner" className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-400/35 px-3 py-2 text-[11px] text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>Essa entrada é a mixagem do PC e causa eco. Escolha sua placa de captura.</span>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-400">Volume</span>
            <span className="font-mono tabular-nums text-zinc-200">{hdmiMuted ? 'Mudo' : `${hdmiGain}%`}</span>
          </div>
          <input
            type="range"
            aria-label="Volume do som do console"
            min={0}
            max={100}
            value={hdmiGain}
            onChange={(e) => onChangeHdmiGain(Number(e.target.value))}
            className="w-full accent-sky-400 cursor-pointer"
          />
          <HdmiLevelBar active={!hdmiMuted} />
        </div>
        <p className="text-[11px] text-zinc-500">{audioInputStatus ?? 'A captura só começa ao conectar a placa.'}</p>
      </Card>

      <Card
        title="Microfone"
        icon={
          micConfig.enabled && !micConfig.muted ? (
            <Mic className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          ) : (
            <MicOff className="w-4 h-4 text-zinc-400" aria-hidden="true" />
          )
        }
        actions={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="toggle-mic-enabled"
              aria-pressed={micConfig.enabled}
              onClick={() => onUpdateMicConfig({ enabled: !micConfig.enabled })}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                micConfig.enabled
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              {micConfig.enabled ? 'Ligado' : 'Ligar microfone'}
            </button>
            <button
              type="button"
              disabled={!micConfig.enabled}
              onClick={() => onUpdateMicConfig({ muted: !micConfig.muted })}
              aria-label={micConfig.muted ? 'Ativar microfone' : 'Silenciar microfone'}
              className={`p-1.5 rounded-md border cursor-pointer disabled:opacity-45 ${
                micConfig.muted
                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                  : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              {micConfig.muted ? <MicOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Mic className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
          </div>
        }
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-zinc-400">Dispositivo</span>
          <select
            aria-label="Microfone"
            data-testid="mic-input-select"
            value={micConfig.deviceId}
            onChange={(e) => onUpdateMicConfig({ deviceId: e.target.value })}
            className={SELECT_CLASS}
          >
            {audioInputs.length === 0 ? (
              <option value="">Padrão do Windows</option>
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
            <span className="text-zinc-400">Volume</span>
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
          <MicLevelBar active={micConfig.enabled && !micConfig.muted} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={micConfig.noiseSuppression}
              onChange={(e) => onUpdateMicConfig({ noiseSuppression: e.target.checked })}
              className="accent-emerald-500 rounded cursor-pointer"
            />
            <span>Reduzir ruído e eco</span>
          </label>
          <span className="text-[11px] text-zinc-500 truncate">{micStatus ?? (micConfig.enabled ? 'Vai na gravação' : 'Desligado')}</span>
        </div>
      </Card>

      <details className="group rounded-xl bg-[#10151E] border border-white/[0.08]" data-testid="audio-advanced">
        <summary className="cursor-pointer select-none px-5 py-3.5 text-sm font-semibold text-zinc-200 list-none flex items-center justify-between">
          <span>Avançado</span>
          <span className="text-[11px] font-normal text-zinc-500 group-open:hidden">sincronia, latência e qualidade da gravação</span>
        </summary>
        <div className="px-5 pb-5 flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Sincronia som/imagem</span>
              <span data-testid="audio-delay-value" className="font-mono tabular-nums text-zinc-200">
                {audioQuality.zeroLatencyMode ? '0 ms (latência zero)' : `${audioDelayMs} ms`}
              </span>
            </div>
            <input
              type="range"
              data-testid="audio-delay-slider"
              aria-label="Atraso do som em milissegundos"
              disabled={audioQuality.zeroLatencyMode}
              min={0}
              max={250}
              step={5}
              value={audioQuality.zeroLatencyMode ? 0 : audioDelayMs}
              onChange={(e) => onChangeAudioDelay(Number(e.target.value))}
              className="w-full accent-sky-400 cursor-pointer disabled:opacity-45"
            />
            <p className="text-[11px] text-zinc-500">Aumente se o som chegar antes da imagem (por exemplo ao usar Frame Gen).</p>
          </div>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              data-testid="zero-latency-toggle"
              checked={audioQuality.zeroLatencyMode}
              onChange={(e) => onUpdateAudioQuality({ zeroLatencyMode: e.target.checked })}
              className="accent-emerald-500 rounded cursor-pointer mt-0.5"
            />
            <span className="text-xs text-zinc-300">
              Latência zero
              <span className="block text-[11px] text-zinc-500">Som direto do console, sem atraso nem limitador. Ideal para jogar ouvindo pelo PC.</span>
            </span>
          </label>

          <div className="flex flex-col gap-2">
            <span className="text-xs text-zinc-400">Qualidade do som na gravação</span>
            <div className="grid grid-cols-3 gap-1.5">
              {AUDIO_QUALITY_CHOICES.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  aria-pressed={qualityChoice === choice.id}
                  onClick={() => onUpdateAudioQuality(choice.patch)}
                  className={`px-2 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                    qualityChoice === choice.id
                      ? 'bg-sky-400/15 border-sky-400/45 text-sky-100'
                      : 'bg-zinc-900/70 border-white/[0.08] text-zinc-300 hover:bg-zinc-800/80'
                  }`}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-zinc-500">
              {AUDIO_QUALITY_CHOICES.find((c) => c.id === qualityChoice)?.hint ?? 'Configuração personalizada de versões anteriores.'}
            </p>
            {containerWarning && (
              <div
                data-testid="audio-container-warning"
                className="rounded-lg bg-sky-500/10 border border-sky-400/30 px-3.5 py-2.5 text-xs text-sky-200 flex flex-wrap items-center justify-between gap-2.5"
              >
                <span className="flex-1 min-w-0">{containerWarning}</span>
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
        </div>
      </details>
    </div>
  );
};
