import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AudioLines,
  Gamepad2,
  Headphones,
  Mic,
  MicOff,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioLimiterConfig,
  AudioMeterLevels,
  MicInputConfig,
  ShareAudioConfig,
  ShareAudioMode,
} from '../types/studio';
import {
  computeAudioMeterLevel,
  computeMasterMixLevel,
  computeVuSegmentStates,
  gainPercentToDbLabel,
  updatePeakHold,
} from '../utils/studioLogic';

interface AudioMixerConsoleProps {
  hdmiGain: number;
  hdmiMuted: boolean;
  hdmiMonitor: boolean;
  hdmiSourceLabel: string;
  micConfig: MicInputConfig;
  micSourceLabel: string;
  shareConfig: ShareAudioConfig;
  shareOutputLabel: string;
  audioLimiterConfig: AudioLimiterConfig;
  audioMeterLevels: AudioMeterLevels;
  onChangeHdmiGain: (val: number) => void;
  onToggleHdmiMute: () => void;
  onToggleHdmiMonitor: () => void;
  onResetCaptureAudio: () => void;
  onUpdateMicConfig: (patch: Partial<MicInputConfig>) => void;
  onResetMicConfig: () => void;
  onToggleShareEnabled: () => void;
  onChangeShareMode: (mode: ShareAudioMode) => void;
  onChangeShareGain: (val: number) => void;
  onResetShareOutput: () => void;
  onUpdateAudioLimiter: (patch: Partial<AudioLimiterConfig>) => void;
  onResetAudioLimiter: () => void;
}

type SoloChannel = 'none' | 'hdmi' | 'mic';

const DB_SCALE_TICKS = ['0', '-6', '-18', '-36', '-60'];

interface SegmentedVuColumnProps {
  levelPct: number;
  peakHoldPct: number;
  secondaryLevelPct?: number;
  secondaryPeakHoldPct?: number;
  clipping: boolean;
  label: string;
  testId: string;
  accent?: 'emerald' | 'sky' | 'amber';
}

const SegmentedVuColumn: React.FC<SegmentedVuColumnProps> = ({
  levelPct,
  peakHoldPct,
  secondaryLevelPct,
  secondaryPeakHoldPct,
  clipping,
  label,
  testId,
  accent = 'emerald',
}) => {
  const leftSegments = useMemo(
    () => computeVuSegmentStates(levelPct, peakHoldPct, 20).reverse(),
    [levelPct, peakHoldPct]
  );
  const rightSegments = useMemo(
    () =>
      computeVuSegmentStates(
        secondaryLevelPct ?? Math.max(0, levelPct - 2),
        secondaryPeakHoldPct ?? peakHoldPct,
        20
      ).reverse(),
    [secondaryLevelPct, secondaryPeakHoldPct, levelPct, peakHoldPct]
  );

  const nominalBg =
    accent === 'sky'
      ? 'bg-sky-400'
      : accent === 'amber'
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  const renderBar = (segments: ReturnType<typeof computeVuSegmentStates>, keyPrefix: string) => (
    <div className="flex flex-col gap-[2px] w-2.5 h-44 bg-[#070A0F] p-[3px] rounded border border-white/[0.06]">
      {segments.map((seg) => {
        let colorClass = 'bg-zinc-800/75';
        if (seg.lit) {
          colorClass =
            seg.zone === 'clip'
              ? 'bg-rose-500'
              : seg.zone === 'warn'
              ? 'bg-amber-400'
              : nominalBg;
        } else if (seg.isPeakHold) {
          colorClass =
            seg.zone === 'clip'
              ? 'bg-rose-400'
              : seg.zone === 'warn'
              ? 'bg-amber-300'
              : 'bg-zinc-200';
        }
        return (
          <span
            key={`${keyPrefix}-${seg.index}`}
            className={`flex-1 w-full rounded-[1px] transition-colors duration-75 ${colorClass}`}
          />
        );
      })}
    </div>
  );

  return (
    <div
      data-testid={testId}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(levelPct)}
      className="flex items-stretch gap-1.5 select-none"
    >
      <div className="flex flex-col justify-between py-0.5 text-[9px] font-mono tabular-nums text-zinc-500 text-right w-5">
        {DB_SCALE_TICKS.map((tick) => (
          <span key={tick} className={tick === '0' && clipping ? 'text-rose-400 font-bold' : ''}>
            {tick}
          </span>
        ))}
      </div>
      <div className="flex items-stretch gap-1">
        {renderBar(leftSegments, 'L')}
        {renderBar(rightSegments, 'R')}
      </div>
    </div>
  );
};

export const AudioMixerConsole: React.FC<AudioMixerConsoleProps> = ({
  hdmiGain,
  hdmiMuted,
  hdmiMonitor,
  hdmiSourceLabel,
  micConfig,
  micSourceLabel,
  shareConfig,
  shareOutputLabel,
  audioLimiterConfig,
  audioMeterLevels,
  onChangeHdmiGain,
  onToggleHdmiMute,
  onToggleHdmiMonitor,
  onResetCaptureAudio,
  onUpdateMicConfig,
  onResetMicConfig,
  onToggleShareEnabled,
  onChangeShareMode,
  onChangeShareGain,
  onResetShareOutput,
  onUpdateAudioLimiter,
  onResetAudioLimiter,
}) => {
  const [soloChannel, setSoloChannel] = useState<SoloChannel>('none');
  const prevMuteStateRef = useRef<{ hdmiMuted: boolean; micMuted: boolean } | null>(null);

  // Modo de calibração real via Web Audio AnalyserNode (desligado por padrão)
  const [calibrationActive, setCalibrationActive] = useState(false);
  const [calibrationLevels, setCalibrationLevels] = useState<AudioMeterLevels | null>(null);
  const calCtxRef = useRef<AudioContext | null>(null);
  const calGainHdmiRef = useRef<GainNode | null>(null);
  const calGainMicRef = useRef<GainNode | null>(null);

  // Peak hold suave por canal
  const [peakHold, setPeakHold] = useState({
    hdmi: 0,
    mic: 0,
    share: 0,
    master: 0,
  });

  // Mantém volumes do gerador de calibração sincronizados em tempo real com os faders
  useEffect(() => {
    if (!calibrationActive || !calCtxRef.current) return;
    const now = calCtxRef.current.currentTime;
    if (calGainHdmiRef.current) {
      const target = hdmiMuted ? 0 : Math.min(1.2, Math.max(0, hdmiGain / 100)) * 0.42;
      calGainHdmiRef.current.gain.setTargetAtTime(target, now, 0.02);
    }
    if (calGainMicRef.current) {
      const target =
        micConfig.enabled && !micConfig.muted
          ? Math.min(1.5, Math.max(0, micConfig.gain / 100)) * 0.34
          : 0;
      calGainMicRef.current.gain.setTargetAtTime(target, now, 0.02);
    }
  }, [calibrationActive, hdmiGain, hdmiMuted, micConfig.enabled, micConfig.muted, micConfig.gain]);

  // Web Audio real para sinal de calibração silencioso (apenas no AnalyserNode, sem incomodar o fone)
  useEffect(() => {
    if (!calibrationActive) {
      if (calCtxRef.current) {
        calCtxRef.current.close().catch(() => undefined);
        calCtxRef.current = null;
      }
      calGainHdmiRef.current = null;
      calGainMicRef.current = null;
      setCalibrationLevels(null);
      return;
    }

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return;

    const ctx = new AudioCtxCtor();
    calCtxRef.current = ctx;

    // Canal Jogo (HDMI): oscilador modulado por LFO suave simulando dinâmica de trilha/jogo
    const hdmiOsc = ctx.createOscillator();
    hdmiOsc.type = 'triangle';
    hdmiOsc.frequency.value = 220;
    const hdmiLfo = ctx.createOscillator();
    hdmiLfo.frequency.value = 1.9;
    const hdmiLfoGain = ctx.createGain();
    hdmiLfoGain.gain.value = 0.22;

    const hdmiGainNode = ctx.createGain();
    hdmiGainNode.gain.value = hdmiMuted ? 0 : (hdmiGain / 100) * 0.42;
    hdmiLfo.connect(hdmiLfoGain);
    hdmiLfoGain.connect(hdmiGainNode.gain);
    calGainHdmiRef.current = hdmiGainNode;

    const hdmiAnalyser = ctx.createAnalyser();
    hdmiAnalyser.fftSize = 256;
    hdmiOsc.connect(hdmiGainNode);
    hdmiGainNode.connect(hdmiAnalyser);

    // Canal Microfone: cadência vocal modulada em 2.7 Hz
    const micOsc = ctx.createOscillator();
    micOsc.type = 'sine';
    micOsc.frequency.value = 340;
    const micLfo = ctx.createOscillator();
    micLfo.frequency.value = 2.7;
    const micLfoGain = ctx.createGain();
    micLfoGain.gain.value = 0.18;

    const micGainNode = ctx.createGain();
    micGainNode.gain.value =
      micConfig.enabled && !micConfig.muted ? (micConfig.gain / 100) * 0.34 : 0;
    micLfo.connect(micLfoGain);
    micLfoGain.connect(micGainNode.gain);
    calGainMicRef.current = micGainNode;

    const micAnalyser = ctx.createAnalyser();
    micAnalyser.fftSize = 256;
    micOsc.connect(micGainNode);
    micGainNode.connect(micAnalyser);

    // Conecta os analisadores a um sink mudo para manter o clock Web Audio ativo sem ruído
    const silentSink = ctx.createGain();
    silentSink.gain.value = 0;
    hdmiAnalyser.connect(silentSink);
    micAnalyser.connect(silentSink);
    silentSink.connect(ctx.destination);

    hdmiOsc.start();
    hdmiLfo.start();
    micOsc.start();
    micLfo.start();
    ctx.resume().catch(() => undefined);

    const hdmiBuf = new Float32Array(256);
    const micBuf = new Float32Array(256);

    const timer = window.setInterval(() => {
      hdmiAnalyser.getFloatTimeDomainData(hdmiBuf);
      micAnalyser.getFloatTimeDomainData(micBuf);
      const hRes = computeAudioMeterLevel(hdmiBuf);
      const mRes = computeAudioMeterLevel(micBuf);
      const master = computeMasterMixLevel({
        hdmiPeakPct: hRes.peakPct,
        hdmiDb: hRes.db,
        hdmiMuted: false,
        micPeakPct: mRes.peakPct,
        micDb: mRes.db,
        micActive: true,
        micMuted: false,
      });

      const overThreshold =
        audioLimiterConfig.enabled && master.masterDb > audioLimiterConfig.thresholdDb
          ? Number(
              Math.max(0, master.masterDb - audioLimiterConfig.thresholdDb).toFixed(1)
            )
          : 0;

      setCalibrationLevels({
        hdmiPeakPct: hRes.peakPct,
        hdmiRmsPct: hRes.rmsPct,
        hdmiDb: hRes.db,
        hdmiClipping: hRes.clipping,
        micPeakPct: mRes.peakPct,
        micRmsPct: mRes.rmsPct,
        micDb: mRes.db,
        micClipping: mRes.clipping,
        masterPeakPct: master.masterPeakPct,
        masterDb: master.masterDb,
        masterClipping: master.masterClipping,
        limiterReductionDb: overThreshold,
        active: true,
      });
    }, 80);

    return () => {
      window.clearInterval(timer);
      try {
        hdmiOsc.stop();
        hdmiLfo.stop();
        micOsc.stop();
        micLfo.stop();
      } catch {
        // Ignora erro ao parar osciladores
      }
      ctx.close().catch(() => undefined);
      calCtxRef.current = null;
      calGainHdmiRef.current = null;
      calGainMicRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calibrationActive, audioLimiterConfig.enabled, audioLimiterConfig.thresholdDb]);

  const effectiveMeters = calibrationActive && calibrationLevels ? calibrationLevels : audioMeterLevels;

  // Nível derivado do barramento Saída 2 (segue HDMI escalado pelo ganho da Saída 2 quando ativo)
  const shareBusLevelPct = useMemo(() => {
    if (!shareConfig.enabled || hdmiMuted) return 0;
    const scale = Math.min(1.2, Math.max(0, shareConfig.gain / 100));
    return Math.min(100, Math.round(effectiveMeters.hdmiPeakPct * scale));
  }, [shareConfig.enabled, shareConfig.gain, hdmiMuted, effectiveMeters.hdmiPeakPct]);

  const shareBusDb = useMemo(() => {
    if (!shareConfig.enabled || hdmiMuted || shareBusLevelPct <= 0) return -60;
    const raw = (shareBusLevelPct / 100) * 60 - 60;
    return Math.max(-60, Math.min(0, Math.round(raw * 10) / 10));
  }, [shareConfig.enabled, hdmiMuted, shareBusLevelPct]);

  // Atualiza Peak Hold suavemente a cada mudança de leitura
  useEffect(() => {
    setPeakHold((prev) => ({
      hdmi: updatePeakHold(prev.hdmi, effectiveMeters.hdmiPeakPct, 4),
      mic: updatePeakHold(prev.mic, effectiveMeters.micPeakPct, 4),
      share: updatePeakHold(prev.share, shareBusLevelPct, 4),
      master: updatePeakHold(prev.master, effectiveMeters.masterPeakPct, 4),
    }));
  }, [
    effectiveMeters.hdmiPeakPct,
    effectiveMeters.micPeakPct,
    effectiveMeters.masterPeakPct,
    shareBusLevelPct,
  ]);

  // Solo de canal: isola Jogo (HDMI) ou Microfone e restaura o estado anterior ao desligar
  const handleToggleSolo = (channel: 'hdmi' | 'mic') => {
    if (soloChannel === channel) {
      const prev = prevMuteStateRef.current;
      setSoloChannel('none');
      prevMuteStateRef.current = null;
      if (prev) {
        if (prev.hdmiMuted !== hdmiMuted) onToggleHdmiMute();
        if (prev.micMuted !== micConfig.muted) {
          onUpdateMicConfig({ muted: prev.micMuted });
        }
      }
      return;
    }

    if (soloChannel === 'none') {
      prevMuteStateRef.current = {
        hdmiMuted,
        micMuted: micConfig.muted,
      };
    }

    setSoloChannel(channel);
    if (channel === 'hdmi') {
      if (hdmiMuted) onToggleHdmiMute();
      if (!micConfig.muted) onUpdateMicConfig({ muted: true });
    } else {
      if (!micConfig.enabled) onUpdateMicConfig({ enabled: true, muted: false });
      else if (micConfig.muted) onUpdateMicConfig({ muted: false });
      if (!hdmiMuted) onToggleHdmiMute();
    }
  };

  const limiterGrPct = Math.min(100, Math.round((effectiveMeters.limiterReductionDb / 18) * 100));

  return (
    <section
      aria-label="Mesa de Mixagem de Áudio em Tempo Real"
      data-testid="audio-mixer-console"
      className="rounded-xl bg-[#0D121B] border border-white/[0.08] overflow-hidden"
    >
      {/* Cabeçalho da Mesa */}
      <div className="px-5 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Sliders className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-zinc-100 leading-tight">
              Mesa de Mixagem em Tempo Real
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Controle volume individual, mudo, solo e acompanhe os medidores VU em dBFS de cada fonte.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono tabular-nums text-zinc-400">
            {calibrationActive
              ? 'Sinal de calibração ativo'
              : effectiveMeters.active
              ? 'Leitura ao vivo'
              : 'Em espera · conecte placa ou microfone'}
          </span>
          <span aria-hidden="true" className="text-zinc-600">
            ·
          </span>
          <button
            type="button"
            data-testid="mixer-calibration-toggle"
            aria-pressed={calibrationActive}
            onClick={() => setCalibrationActive((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              calibrationActive
                ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                : 'bg-[#121824] border-white/[0.1] text-zinc-200 hover:text-white hover:border-white/20'
            }`}
          >
            <Activity className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{calibrationActive ? 'Parar Teste VU' : 'Testar VU'}</span>
          </button>
        </div>
      </div>

      {/* 4 Channel Strips separados por hairlines sutis */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
        {/* ================= CANAL 1: ÁUDIO DO JOGO (HDMI / PLACA) ================= */}
        <div
          data-testid="mixer-strip-hdmi"
          className="p-5 flex flex-col justify-between gap-4 bg-[#0D121B]"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-100 truncate">
                <Gamepad2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="truncate">Áudio do Jogo</span>
              </span>
              <button
                type="button"
                data-testid="mixer-hdmi-reset-btn"
                onClick={onResetCaptureAudio}
                title="Redefinir canal HDMI (90%)"
                aria-label="Redefinir volume do áudio do jogo"
                className="p-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[11px] text-zinc-400 truncate" title={hdmiSourceLabel}>
              HDMI / Placa · {hdmiSourceLabel}
            </p>
          </div>

          {/* VU Vertical + Leitura + Fader */}
          <div className="flex items-stretch gap-4">
            <SegmentedVuColumn
              levelPct={hdmiMuted ? 0 : effectiveMeters.hdmiPeakPct}
              peakHoldPct={hdmiMuted ? 0 : peakHold.hdmi}
              secondaryLevelPct={hdmiMuted ? 0 : effectiveMeters.hdmiRmsPct}
              secondaryPeakHoldPct={hdmiMuted ? 0 : peakHold.hdmi}
              clipping={!hdmiMuted && effectiveMeters.hdmiClipping}
              label="Medidor VU do Áudio do Jogo HDMI"
              testId="mixer-vu-hdmi"
              accent="emerald"
            />

            <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
              <div className="space-y-1">
                <div className="text-[11px] text-zinc-400">Pico atual</div>
                <div
                  data-testid="mixer-hdmi-db-readout"
                  className={`font-mono tabular-nums text-base font-semibold ${
                    !hdmiMuted && effectiveMeters.hdmiClipping
                      ? 'text-rose-400'
                      : 'text-zinc-100'
                  }`}
                >
                  {!hdmiMuted && effectiveMeters.hdmiClipping ? 'CLIP ' : ''}
                  {(hdmiMuted ? -60 : effectiveMeters.hdmiDb).toFixed(1)} dB
                </div>
                <div className="text-[11px] font-mono tabular-nums text-emerald-300">
                  Ganho: {gainPercentToDbLabel(hdmiGain, hdmiMuted)}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-zinc-400">Volume</span>
                  <span
                    data-testid="mixer-hdmi-gain-value"
                    className={hdmiMuted ? 'text-rose-300' : 'text-zinc-100 font-semibold'}
                  >
                    {hdmiMuted ? 'MUDO' : `${hdmiGain}%`}
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="mixer-hdmi-fader"
                  aria-label="Volume do áudio do jogo HDMI"
                  min={0}
                  max={120}
                  step={1}
                  value={hdmiMuted ? 0 : hdmiGain}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (hdmiMuted && next > 0) onToggleHdmiMute();
                    onChangeHdmiGain(next);
                  }}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-500">
                  <span>0%</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (hdmiMuted) onToggleHdmiMute();
                      onChangeHdmiGain(100);
                    }}
                    className="hover:text-emerald-300 transition-colors cursor-pointer"
                    title="Ajustar para ganho unitário (100% / 0.0 dB)"
                  >
                    0 dB (100%)
                  </button>
                  <span>120%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Botões Mudo / Solo / Retorno */}
          <div className="grid grid-cols-3 gap-1.5 pt-3 border-t border-white/[0.06]">
            <button
              type="button"
              data-testid="mixer-hdmi-mute-btn"
              aria-pressed={hdmiMuted}
              onClick={onToggleHdmiMute}
              className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                hdmiMuted
                  ? 'bg-rose-500/20 border-rose-500/45 text-rose-200'
                  : 'bg-[#121824] border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              {hdmiMuted ? (
                <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Mudo</span>
            </button>

            <button
              type="button"
              data-testid="mixer-hdmi-solo-btn"
              aria-pressed={soloChannel === 'hdmi'}
              onClick={() => handleToggleSolo('hdmi')}
              className={`inline-flex items-center justify-center py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                soloChannel === 'hdmi'
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-[#121824] border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              Solo
            </button>

            <button
              type="button"
              data-testid="mixer-hdmi-monitor-btn"
              aria-pressed={hdmiMonitor}
              onClick={onToggleHdmiMonitor}
              title="Ouvir retorno da captura no seu fone"
              className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                hdmiMonitor
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-[#121824] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Headphones className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Fone</span>
            </button>
          </div>
        </div>

        {/* ================= CANAL 2: MICROFONE (VOZ) ================= */}
        <div
          data-testid="mixer-strip-mic"
          className="p-5 flex flex-col justify-between gap-4 bg-[#0D121B]"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-100 truncate">
                {micConfig.enabled && !micConfig.muted ? (
                  <Mic className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                ) : (
                  <MicOff className="w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">Microfone</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="mixer-mic-power-btn"
                  aria-pressed={micConfig.enabled}
                  onClick={() => onUpdateMicConfig({ enabled: !micConfig.enabled })}
                  className={`px-2 py-0.5 rounded border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    micConfig.enabled
                      ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                      : 'bg-[#121824] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {micConfig.enabled ? 'Ligado' : 'Off'}
                </button>
                <button
                  type="button"
                  data-testid="mixer-mic-reset-btn"
                  onClick={onResetMicConfig}
                  title="Redefinir canal do microfone"
                  aria-label="Redefinir configurações do microfone"
                  className="p-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className="text-[11px] text-zinc-400 truncate" title={micSourceLabel}>
              Voz · {micSourceLabel}
            </p>
          </div>

          <div className="flex items-stretch gap-4">
            <SegmentedVuColumn
              levelPct={micConfig.enabled && !micConfig.muted ? effectiveMeters.micPeakPct : 0}
              peakHoldPct={micConfig.enabled && !micConfig.muted ? peakHold.mic : 0}
              secondaryLevelPct={
                micConfig.enabled && !micConfig.muted ? effectiveMeters.micRmsPct : 0
              }
              secondaryPeakHoldPct={micConfig.enabled && !micConfig.muted ? peakHold.mic : 0}
              clipping={micConfig.enabled && !micConfig.muted && effectiveMeters.micClipping}
              label="Medidor VU do Microfone"
              testId="mixer-vu-mic"
              accent="sky"
            />

            <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
              <div className="space-y-1">
                <div className="text-[11px] text-zinc-400">Pico atual</div>
                <div
                  data-testid="mixer-mic-db-readout"
                  className={`font-mono tabular-nums text-base font-semibold ${
                    micConfig.enabled && !micConfig.muted && effectiveMeters.micClipping
                      ? 'text-rose-400'
                      : micConfig.enabled
                      ? 'text-zinc-100'
                      : 'text-zinc-500'
                  }`}
                >
                  {micConfig.enabled && !micConfig.muted && effectiveMeters.micClipping
                    ? 'CLIP '
                    : ''}
                  {(micConfig.enabled && !micConfig.muted ? effectiveMeters.micDb : -60).toFixed(
                    1
                  )}{' '}
                  dB
                </div>
                <div className="text-[11px] font-mono tabular-nums text-sky-300">
                  Ganho:{' '}
                  {gainPercentToDbLabel(micConfig.gain, !micConfig.enabled || micConfig.muted)}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-zinc-400">Volume</span>
                  <span
                    data-testid="mixer-mic-gain-value"
                    className={
                      !micConfig.enabled
                        ? 'text-zinc-500'
                        : micConfig.muted
                        ? 'text-rose-300'
                        : 'text-zinc-100 font-semibold'
                    }
                  >
                    {!micConfig.enabled ? 'OFF' : micConfig.muted ? 'MUDO' : `${micConfig.gain}%`}
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="mixer-mic-fader"
                  aria-label="Volume do microfone"
                  min={0}
                  max={150}
                  step={1}
                  value={micConfig.muted ? 0 : micConfig.gain}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    onUpdateMicConfig({
                      enabled: true,
                      muted: next === 0 ? true : false,
                      gain: next,
                    });
                  }}
                  className="w-full accent-sky-400 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-500">
                  <span>0%</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateMicConfig({ enabled: true, muted: false, gain: 100 })
                    }
                    className="hover:text-sky-300 transition-colors cursor-pointer"
                    title="Ajustar microfone para 100% (0.0 dB)"
                  >
                    0 dB (100%)
                  </button>
                  <span>150%</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-3 border-t border-white/[0.06]">
            <button
              type="button"
              data-testid="mixer-mic-mute-btn"
              aria-pressed={micConfig.muted}
              disabled={!micConfig.enabled}
              onClick={() => onUpdateMicConfig({ muted: !micConfig.muted })}
              className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                micConfig.muted && micConfig.enabled
                  ? 'bg-rose-500/20 border-rose-500/45 text-rose-200'
                  : 'bg-[#121824] border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              {micConfig.muted ? (
                <MicOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Mic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Mudo</span>
            </button>

            <button
              type="button"
              data-testid="mixer-mic-solo-btn"
              aria-pressed={soloChannel === 'mic'}
              onClick={() => handleToggleSolo('mic')}
              className={`inline-flex items-center justify-center py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                soloChannel === 'mic'
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-[#121824] border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              Solo
            </button>

            <button
              type="button"
              data-testid="mixer-mic-ns-btn"
              aria-pressed={micConfig.noiseSuppression}
              onClick={() =>
                onUpdateMicConfig({ noiseSuppression: !micConfig.noiseSuppression })
              }
              title="Supressão de ruído e cancelamento de eco"
              className={`inline-flex items-center justify-center py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                micConfig.noiseSuppression
                  ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                  : 'bg-[#121824] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Filtro
            </button>
          </div>
        </div>

        {/* ================= CANAL 3: SAÍDA 2 (LIVE / OBS · CHAMADA) ================= */}
        <div
          data-testid="mixer-strip-share"
          className="p-5 flex flex-col justify-between gap-4 bg-[#0D121B]"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-100 truncate">
                <Share2
                  className={`w-4 h-4 shrink-0 ${
                    shareConfig.enabled ? 'text-amber-400' : 'text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">Saída 2 (Aux)</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="mixer-share-power-btn"
                  aria-pressed={shareConfig.enabled}
                  onClick={onToggleShareEnabled}
                  className={`px-2 py-0.5 rounded border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    shareConfig.enabled
                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                      : 'bg-[#121824] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {shareConfig.enabled ? 'Ativa' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={onResetShareOutput}
                  title="Redefinir barramento Saída 2"
                  aria-label="Redefinir Saída 2"
                  className="p-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className="text-[11px] text-zinc-400 truncate" title={shareOutputLabel}>
              {shareConfig.mode === 'stream' ? 'Live / OBS' : 'Chamada de Voz'} ·{' '}
              {shareOutputLabel}
            </p>
          </div>

          <div className="flex items-stretch gap-4">
            <SegmentedVuColumn
              levelPct={shareBusLevelPct}
              peakHoldPct={shareConfig.enabled ? peakHold.share : 0}
              clipping={shareConfig.enabled && shareBusLevelPct >= 96}
              label="Medidor VU da Saída 2"
              testId="mixer-vu-share"
              accent="amber"
            />

            <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
              <div className="space-y-1">
                <div className="text-[11px] text-zinc-400">Envio Aux</div>
                <div className="font-mono tabular-nums text-base font-semibold text-zinc-100">
                  {shareBusDb.toFixed(1)} dB
                </div>
                <div className="text-[11px] font-mono tabular-nums text-amber-300">
                  Ganho: {gainPercentToDbLabel(shareConfig.gain, !shareConfig.enabled)}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-zinc-400">Envio</span>
                  <span
                    data-testid="mixer-share-gain-value"
                    className={shareConfig.enabled ? 'text-zinc-100 font-semibold' : 'text-zinc-500'}
                  >
                    {shareConfig.enabled ? `${shareConfig.gain}%` : 'OFF'}
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="mixer-share-fader"
                  aria-label="Volume da Saída 2"
                  min={0}
                  max={120}
                  step={1}
                  value={shareConfig.gain}
                  onChange={(e) => {
                    if (!shareConfig.enabled) onToggleShareEnabled();
                    onChangeShareGain(Number(e.target.value));
                  }}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-500">
                  <span>0%</span>
                  <button
                    type="button"
                    onClick={() => onChangeShareGain(85)}
                    className="hover:text-amber-300 transition-colors cursor-pointer"
                  >
                    85% padrão
                  </button>
                  <span>120%</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-3 border-t border-white/[0.06]">
            <button
              type="button"
              aria-pressed={shareConfig.mode === 'stream'}
              onClick={() => onChangeShareMode('stream')}
              className={`py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                shareConfig.mode === 'stream'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-[#121824] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Live / OBS
            </button>
            <button
              type="button"
              aria-pressed={shareConfig.mode === 'teamspeak'}
              onClick={() => onChangeShareMode('teamspeak')}
              className={`py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                shareConfig.mode === 'teamspeak'
                  ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                  : 'bg-[#121824] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Chamada
            </button>
          </div>
        </div>

        {/* ================= CANAL 4: MASTER MIX & LIMITER ================= */}
        <div
          data-testid="mixer-strip-master"
          className="p-5 flex flex-col justify-between gap-4 bg-[#101622]"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-100 truncate">
                <AudioLines className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="truncate">Master &amp; Limiter</span>
              </span>
              <button
                type="button"
                data-testid="mixer-limiter-reset-btn"
                onClick={onResetAudioLimiter}
                title="Redefinir compressor / limiter (-6 dB)"
                aria-label="Redefinir Limiter"
                className="p-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[11px] text-zinc-400 truncate">
              Soma Jogo + Voz · Proteção anti-clip
            </p>
          </div>

          <div className="flex items-stretch gap-4">
            <SegmentedVuColumn
              levelPct={effectiveMeters.masterPeakPct}
              peakHoldPct={peakHold.master}
              clipping={effectiveMeters.masterClipping}
              label="Medidor VU do Barramento Master"
              testId="mixer-vu-master"
              accent="emerald"
            />

            <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5 gap-3">
              <div className="space-y-1">
                <div className="text-[11px] text-zinc-400">Saída Master</div>
                <div
                  data-testid="mixer-master-db-readout"
                  className={`font-mono tabular-nums text-base font-semibold ${
                    effectiveMeters.masterClipping ? 'text-rose-400' : 'text-zinc-100'
                  }`}
                >
                  {effectiveMeters.masterClipping ? 'CLIP ' : ''}
                  {effectiveMeters.masterDb.toFixed(1)} dB
                </div>
                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-400">
                    <span>Redução (GR)</span>
                    <span className="text-amber-300">
                      -{effectiveMeters.limiterReductionDb.toFixed(1)} dB
                    </span>
                  </div>
                  <div className="h-1.5 rounded bg-[#070A0F] border border-white/[0.06] overflow-hidden">
                    <div
                      style={{ width: `${limiterGrPct}%` }}
                      className="h-full bg-amber-400 transition-[width] duration-75 ml-auto"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-zinc-400">Teto</span>
                  <span className="text-amber-300 font-semibold">
                    {audioLimiterConfig.thresholdDb} dB
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="mixer-limiter-threshold-slider"
                  aria-label="Teto do compressor limiter em decibéis"
                  disabled={!audioLimiterConfig.enabled}
                  min={-20}
                  max={-1}
                  step={1}
                  value={audioLimiterConfig.thresholdDb}
                  onChange={(e) =>
                    onUpdateAudioLimiter({ thresholdDb: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400 cursor-pointer disabled:opacity-40"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-3 border-t border-white/[0.06]">
            <button
              type="button"
              data-testid="mixer-limiter-toggle-btn"
              aria-pressed={audioLimiterConfig.enabled}
              onClick={() =>
                onUpdateAudioLimiter({ enabled: !audioLimiterConfig.enabled })
              }
              className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                audioLimiterConfig.enabled
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-[#121824] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Limiter</span>
            </button>

            <button
              type="button"
              data-testid="mixer-limiter-mic-btn"
              aria-pressed={audioLimiterConfig.applyToMic}
              disabled={!audioLimiterConfig.enabled}
              onClick={() =>
                onUpdateAudioLimiter({ applyToMic: !audioLimiterConfig.applyToMic })
              }
              className={`inline-flex items-center justify-center py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                audioLimiterConfig.applyToMic && audioLimiterConfig.enabled
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                  : 'bg-[#121824] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Limitar Mic
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
