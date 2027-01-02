import React from 'react';
import {
  Headphones,
  Mic,
  MicOff,
  RotateCcw,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioChannelLayout,
} from '../../types/studio';
import {
  gainPercentToDbLabel,
 
} from '../../utils/studioLogic';

import type { InspectorPanelContext } from './context';
import { ToggleRow } from './controls';
import { MonitorAudioSection } from './MonitorAudioSection';
import { useAudioMeterLevels } from '../../utils/audioMeterStore';

// Cada leitura do VU (~12 por segundo) redesenha só estes pedaços, não o painel inteiro.
const HdmiDbReadout: React.FC<{ muted: boolean }> = ({ muted }) => {
  const levels = useAudioMeterLevels();
  return (
    <>
      {levels.hdmiClipping && !muted ? 'CLIP · ' : ''}
      {(muted ? -60 : levels.hdmiDb).toFixed(1)} dB
    </>
  );
};

const HdmiVuBar: React.FC<{ muted: boolean }> = ({ muted }) => {
  const levels = useAudioMeterLevels();
  return (
    <div
      data-testid="vu-meter-hdmi-bar"
      style={{ width: `${muted ? 0 : levels.hdmiPeakPct}%` }}
      className={`h-full transition-[width] duration-75 ${
        levels.hdmiClipping
          ? 'bg-rose-500'
          : levels.hdmiPeakPct > 78
          ? 'bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500'
          : 'bg-gradient-to-r from-emerald-400 to-cyan-400'
      }`}
    />
  );
};

const MicDbReadout: React.FC<{ active: boolean }> = ({ active }) => {
  const levels = useAudioMeterLevels();
  return (
    <>
      {levels.micClipping && active ? 'CLIP · ' : ''}
      {(active ? levels.micDb : -60).toFixed(1)} dB
    </>
  );
};

const MicVuBar: React.FC<{ active: boolean }> = ({ active }) => {
  const levels = useAudioMeterLevels();
  return (
    <div
      data-testid="vu-meter-mic-bar"
      style={{ width: `${active ? levels.micPeakPct : 0}%` }}
      className={`h-full transition-[width] duration-75 ${
        levels.micClipping ? 'bg-rose-500' : 'bg-gradient-to-r from-sky-400 to-amber-400'
      }`}
    />
  );
};

const LimiterReduction: React.FC = () => {
  const levels = useAudioMeterLevels();
  return <>{levels.limiterReductionDb > 0.2 ? ` (GR -${levels.limiterReductionDb} dB)` : ''}</>;
};

export const AudioPanel: React.FC<{ ctx: InspectorPanelContext }> = ({ ctx }) => {
  const {
    hdmiGain,
    hdmiMuted,
    hdmiMonitor,
    audioDelayMs,
    onChangeHdmiGain,
    onToggleHdmiMute,
    onToggleHdmiMonitor,
    onChangeAudioDelay,
    onOpenFullAudioSettings,
    micConfig,
    onUpdateMicConfig,
    audioQuality,
    audioCapabilities,
    onUpdateAudioQuality,
    onResetAudioQuality,
    hasCaptureSignal,
    audioLimiterConfig,
    onUpdateAudioLimiter,
    onResetAudioLimiter,
    audioPlan,
  } = ctx;
  return (
    <div className="space-y-4" data-testid="inspector-panel-audio">
      {/* Mixer Rápido de Fontes com VU Meters em Tempo Real + Limiter */}
      <div
        data-testid="audio-vu-limiter-section"
        className="rounded-xl bg-[#0f1625] border border-white/[0.08] p-3 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
            <ShieldCheck
              className="w-3.5 h-3.5 text-emerald-400"
              aria-hidden="true"
            />
            Mixer de Fontes &amp; VU
          </span>
          <button
            type="button"
            data-testid="reset-audio-limiter-btn"
            onClick={onResetAudioLimiter}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0c1220] border border-white/[0.08] text-[10px] text-zinc-400 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
            <span>Redefinir Limiter</span>
          </button>
        </div>

        {/* Canal 1: Áudio do Jogo (HDMI / Placa) */}
        <div
          data-testid="inspector-mixer-hdmi"
          className="space-y-1.5 pb-2.5 border-b border-white/[0.06]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-100">
              <Headphones
                className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <span>Jogo (HDMI)</span>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                <HdmiDbReadout muted={hdmiMuted} />
              </span>
              <button
                type="button"
                data-testid="inspector-hdmi-mute-btn"
                aria-pressed={hdmiMuted}
                onClick={onToggleHdmiMute}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums cursor-pointer ${
                  hdmiMuted
                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                    : 'bg-[#0c1220] border-white/[0.08] text-zinc-200 hover:text-white'
                }`}
              >
                {hdmiMuted ? (
                  <VolumeX className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3 h-3" aria-hidden="true" />
                )}
                <span>{hdmiMuted ? 'Mudo' : `${hdmiGain}%`}</span>
              </button>
            </div>
          </div>

          {/* VU Meter HDMI */}
          <div className="h-2 rounded bg-zinc-950 border border-white/[0.06] overflow-hidden">
            <HdmiVuBar muted={hdmiMuted} />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="range"
              data-testid="inspector-hdmi-volume-slider"
              aria-label="Volume do áudio do jogo HDMI"
              min={0}
              max={120}
              value={hdmiMuted ? 0 : hdmiGain}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (hdmiMuted && val > 0) onToggleHdmiMute();
                onChangeHdmiGain(val);
              }}
              className="flex-1 accent-emerald-400 cursor-pointer"
            />
            <span className="text-[10px] font-mono tabular-nums text-emerald-300 w-12 text-right">
              {gainPercentToDbLabel(hdmiGain, hdmiMuted)}
            </span>
          </div>

          <ToggleRow
            title="Monitorar no Fone (Saída 1)"
            description="Reproduz o áudio capturado diretamente no seu fone ou caixa principal."
            checked={hdmiMonitor}
            onChange={onToggleHdmiMonitor}
          />
        </div>

        {/* Canal 2: Microfone */}
        <div
          data-testid="inspector-mixer-mic"
          className="space-y-1.5 pb-2.5 border-b border-white/[0.06]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-100">
              {micConfig.enabled && !micConfig.muted ? (
                <Mic className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              ) : (
                <MicOff className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
              )}
              <span>Microfone</span>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                <MicDbReadout active={micConfig.enabled && !micConfig.muted} />
              </span>
              <button
                type="button"
                data-testid="inspector-mic-mute-btn"
                aria-pressed={!micConfig.enabled || micConfig.muted}
                onClick={() => {
                  if (!micConfig.enabled) {
                    onUpdateMicConfig({ enabled: true, muted: false });
                  } else {
                    onUpdateMicConfig({ muted: !micConfig.muted });
                  }
                }}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums cursor-pointer ${
                  !micConfig.enabled || micConfig.muted
                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                    : 'bg-[#0c1220] border-white/[0.08] text-zinc-200 hover:text-white'
                }`}
              >
                {!micConfig.enabled || micConfig.muted ? (
                  <MicOff className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Mic className="w-3 h-3" aria-hidden="true" />
                )}
                <span>
                  {!micConfig.enabled
                    ? 'Desligado'
                    : micConfig.muted
                    ? 'Mudo'
                    : `${micConfig.gain}%`}
                </span>
              </button>
            </div>
          </div>

          {/* VU Meter Mic */}
          <div className="h-2 rounded bg-zinc-950 border border-white/[0.06] overflow-hidden">
            <MicVuBar active={micConfig.enabled && !micConfig.muted} />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="range"
              data-testid="inspector-mic-volume-slider"
              aria-label="Volume do microfone"
              min={0}
              max={150}
              value={micConfig.muted ? 0 : micConfig.gain}
              onChange={(e) => {
                const val = Number(e.target.value);
                onUpdateMicConfig({
                  enabled: true,
                  muted: val === 0,
                  gain: val,
                });
              }}
              className="flex-1 accent-sky-400 cursor-pointer"
            />
            <span className="text-[10px] font-mono tabular-nums text-sky-300 w-12 text-right">
              {gainPercentToDbLabel(
                micConfig.gain,
                !micConfig.enabled || micConfig.muted
              )}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <ToggleRow
            title="Compressor / Limiter Suave"
            description="Evita estouro de áudio em explosões ou gritos durante a gravação."
            checked={audioLimiterConfig.enabled}
            onChange={() =>
              onUpdateAudioLimiter({ enabled: !audioLimiterConfig.enabled })
            }
            testId="toggle-audio-limiter"
          />

          {audioLimiterConfig.enabled && (
            <>
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-400">Limite (Threshold)</span>
                  <span className="font-mono tabular-nums text-amber-300">
                    {audioLimiterConfig.thresholdDb} dB
                    <LimiterReduction />
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Limite do compressor em decibéis"
                  min={-20}
                  max={-1}
                  step={1}
                  value={audioLimiterConfig.thresholdDb}
                  onChange={(e) =>
                    onUpdateAudioLimiter({
                      thresholdDb: Number(e.target.value),
                    })
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300 cursor-pointer">
                <span>Aplicar também no Microfone</span>
                <input
                  type="checkbox"
                  checked={audioLimiterConfig.applyToMic}
                  onChange={(e) =>
                    onUpdateAudioLimiter({ applyToMic: e.target.checked })
                  }
                  className="w-3.5 h-3.5 accent-amber-400 cursor-pointer"
                />
              </label>
            </>
          )}
        </div>
      </div>

      <MonitorAudioSection zeroLatency={Boolean(audioQuality.zeroLatencyMode)} />

      {/* Modo Latência Zero (Console → PC) */}
      <div className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-1.5">
        <ToggleRow
          title="Modo Latência Zero"
          description={
            audioQuality.zeroLatencyMode
              ? hasCaptureSignal
                ? 'Ativo · buffers extras (Delay e Limiter) em bypass direto.'
                : 'Armado · desativa buffers extras assim que a placa conectar.'
              : 'Desativa buffers extras de processamento para menor atraso entre console e PC.'
          }
          checked={audioQuality.zeroLatencyMode}
          onChange={() =>
            onUpdateAudioQuality({
              zeroLatencyMode: !audioQuality.zeroLatencyMode,
            })
          }
          testId="inspector-zero-latency-toggle"
        />
      </div>

      {/* Sincronia Áudio / Vídeo */}
      <div className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-200">
            Sincronia Áudio / Vídeo
          </span>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono tabular-nums text-zinc-200">
              {audioQuality.zeroLatencyMode && hasCaptureSignal
                ? 'Bypass (0 ms)'
                : `${audioDelayMs} ms`}
            </span>
            <button
              type="button"
              data-testid="inspector-reset-audio-delay"
              onClick={() => onChangeAudioDelay(0)}
              disabled={audioDelayMs === 0 || (audioQuality.zeroLatencyMode && hasCaptureSignal)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] ${
                audioDelayMs === 0 || (audioQuality.zeroLatencyMode && hasCaptureSignal)
                  ? 'bg-[#0c1220] border-white/[0.05] text-zinc-600 cursor-not-allowed'
                  : 'bg-[#0c1220] border-white/[0.1] text-zinc-300 hover:text-white cursor-pointer'
              }`}
            >
              <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Redefinir</span>
            </button>
          </div>
        </div>
        <input
          type="range"
          aria-label="Atraso de sincronia de áudio em milissegundos"
          disabled={audioQuality.zeroLatencyMode && hasCaptureSignal}
          min={0}
          max={250}
          step={5}
          value={audioQuality.zeroLatencyMode && hasCaptureSignal ? 0 : audioDelayMs}
          onChange={(e) => onChangeAudioDelay(Number(e.target.value))}
          className="w-full accent-sky-400 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        />
        <p className="text-[11px] text-zinc-400">
          {audioQuality.zeroLatencyMode && hasCaptureSignal
            ? 'Em bypass direto pelo Modo Latência Zero.'
            : 'Use se o som da placa chegar antes da imagem (ou ao ativar Frame Gen).'}
        </p>
      </div>

      {/* Qualidade Sonora & Surround rápida */}
      <div
        data-testid="inspector-surround-card"
        className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-200">
            Surround &amp; Qualidade
          </span>
          <button
            type="button"
            onClick={onResetAudioQuality}
            title="Redefinir qualidade sonora"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0c1220] border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
            <span>Redefinir</span>
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0c1220] p-1 border border-white/[0.06]">
          {(
            [
              { id: 'auto', label: 'Auto' },
              { id: 'stereo_2_0', label: '2.0' },
              { id: 'surround_5_1', label: '5.1' },
              { id: 'surround_7_1', label: '7.1' },
            ] as Array<{ id: AudioChannelLayout; label: string }>
          ).map((ch) => (
            <button
              key={ch.id}
              type="button"
              aria-pressed={audioQuality.channelLayout === ch.id}
              onClick={() => onUpdateAudioQuality({ channelLayout: ch.id })}
              className={`py-1 rounded text-[11px] font-mono font-medium cursor-pointer transition-colors ${
                audioQuality.channelLayout === ch.id
                  ? 'bg-sky-400 text-slate-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
          <span className="text-sky-300">{audioPlan.summaryBadge}</span>
          <span>{audioPlan.estimatedAudioBitrateKbps} kbps</span>
        </div>
        {audioPlan.hardwareStatus === 'fallback' && (
          <p className="text-[10px] text-amber-300 leading-snug">
            Hardware atual em {audioCapabilities.maxChannels} ch · fallback automático ativo.
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={onOpenFullAudioSettings}
        className="w-full py-2 px-3 rounded-lg bg-[#0c1220] border border-white/[0.1] hover:border-white/25 text-xs font-medium text-zinc-200 hover:text-white transition-colors cursor-pointer"
      >
        Abrir Configurações Completas de Som
      </button>
    </div>
  );
};
