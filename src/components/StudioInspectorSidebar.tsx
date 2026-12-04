import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  Check,
  Cpu,
  Crop,
  Eye,
  EyeOff,
  Gamepad2,
  Gauge,
  HardDrive,
  Headphones,
  Keyboard,
  Layers,
  Mic,
  MicOff,
  Monitor,
  PanelRightClose,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AntiAliasingLevel,
  AudioChannelLayout,
  AudioHardwareCapabilities,
  AudioLimiterConfig,
  AudioMeterLevels,
  AudioQualityConfig,
  CapturePixelFormat,
  CaptureProfile,
  ConsoleGameProfile,
  DlssFilterPresetId,
  FacecamConfig,
  FacecamCorner,
  FrameGenConfig,
  FrameGenMethod,
  FrameGenMultiplier,
  HotkeyActionId,
  HotkeyBindings,
  ImageAdjustmentConfig,
  ImagePresetId,
  MicInputConfig,
  RecordingFormat,
  ShareAudioConfig,
  ShareAudioMode,
  StudioEnhancementsConfig,
  StudioInspectorTab,
  SystemPerformanceMetrics,
  VideoCropConfig,
  VideoFitMode,
} from '../types/studio';
import {
  DEFAULT_FRAME_GEN_CONFIG,
  DEFAULT_IMAGE_CONFIG,
  DEFAULT_STUDIO_ENHANCEMENTS,
  DLSS_FILTER_PRESETS,
  HOTKEY_ACTION_LABELS,
  IMAGE_PRESET_OPTIONS,
} from '../utils/defaultState';
import {
  classifyPerformanceLoad,
  evaluateAudioCapturePlan,
  evaluateFrameGenPlan,
  findHotkeyConflict,
  formatHotkeyFromEvent,
  formatMemoryGb,
  gainPercentToDbLabel,
} from '../utils/studioLogic';

interface StudioInspectorSidebarProps {
  activeTab: StudioInspectorTab;
  onSelectTab: (tab: StudioInspectorTab) => void;
  onCollapse: () => void;

  // Frame Gen
  frameGenConfig: FrameGenConfig;
  onUpdateFrameGen: (patch: Partial<FrameGenConfig>) => void;
  onResetFrameGen: () => void;

  // Quality & Enhancements
  captureProfile: CaptureProfile;
  onUpdateCaptureProfile: (patch: Partial<CaptureProfile>) => void;
  enhancements: StudioEnhancementsConfig;
  onUpdateEnhancements: (patch: Partial<StudioEnhancementsConfig>) => void;
  onApplyDlssPreset: (presetId: DlssFilterPresetId) => void;
  onResetQuality: () => void;

  // Color
  imageConfig: ImageAdjustmentConfig;
  onChangeImageConfig: (next: ImageAdjustmentConfig) => void;

  // Audio quick controls
  hdmiGain: number;
  hdmiMuted: boolean;
  hdmiMonitor: boolean;
  audioDelayMs: number;
  shareConfig: ShareAudioConfig;
  onChangeHdmiGain: (val: number) => void;
  onToggleHdmiMute: () => void;
  onToggleHdmiMonitor: () => void;
  onChangeAudioDelay: (ms: number) => void;
  onToggleShareEnabled: () => void;
  onChangeShareMode: (mode: ShareAudioMode) => void;
  onOpenFullAudioSettings: () => void;
  micConfig: MicInputConfig;
  onUpdateMicConfig: (patch: Partial<MicInputConfig>) => void;
  audioQuality: AudioQualityConfig;
  audioCapabilities: AudioHardwareCapabilities;
  recordingFormat: RecordingFormat;
  onUpdateAudioQuality: (patch: Partial<AudioQualityConfig>) => void;
  onResetAudioQuality: () => void;

  // Display & Telemetry
  fitMode: VideoFitMode;
  onChangeFitMode: (mode: VideoFitMode) => void;
  hdrEnabled: boolean;
  hdrSupport: { supported: boolean; label: string };
  onToggleHdr: () => void;
  overlaysHidden: boolean;
  onToggleOverlaysHidden: () => void;
  metrics: SystemPerformanceMetrics;
  cpuHistory: number[];
  sourceFps: number;
  monitorFps: number;
  isRecording: boolean;
  isStreamingLive: boolean;
  hasCaptureSignal: boolean;
  perfOverlayVisible: boolean;
  onTogglePerfOverlay: () => void;

  // Perfis por Console / Jogo
  consoleProfiles: ConsoleGameProfile[];
  activeConsoleProfileId: string | null;
  onApplyConsoleProfile: (profileId: string) => void;
  onSaveConsoleProfile: (name: string) => void;
  onDeleteConsoleProfile: (profileId: string) => void;
  onResetConsoleProfiles: () => void;

  // Recorte (Crop / Overscan)
  cropConfig: VideoCropConfig;
  onUpdateCropConfig: (patch: Partial<VideoCropConfig>) => void;
  onResetCropConfig: () => void;

  // VU Meter & Limiter
  audioLimiterConfig: AudioLimiterConfig;
  audioMeterLevels: AudioMeterLevels;
  onUpdateAudioLimiter: (patch: Partial<AudioLimiterConfig>) => void;
  onResetAudioLimiter: () => void;

  // Facecam PiP
  facecamConfig: FacecamConfig;
  facecamStatus: string | null;
  videoDevices: Array<{ deviceId: string; label: string }>;
  onUpdateFacecam: (patch: Partial<FacecamConfig>) => void;
  onResetFacecam: () => void;

  // Atalhos Globais (Hotkeys)
  hotkeyBindings: HotkeyBindings;
  onUpdateHotkey: (action: HotkeyActionId, binding: string) => void;
  onResetHotkeys: () => void;
  onOpenShortcutsModal?: () => void;
}

const INSPECTOR_TABS: Array<{ id: StudioInspectorTab; label: string }> = [
  { id: 'quality', label: 'Qualidade' },
  { id: 'framegen', label: 'Frame Gen' },
  { id: 'color', label: 'Cor' },
  { id: 'audio', label: 'Áudio' },
  { id: 'display', label: 'Tela' },
];

interface SwitchControlProps {
  checked: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
  testId?: string;
}

const SwitchControl: React.FC<SwitchControlProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
  testId,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    data-testid={testId}
    disabled={disabled}
    onClick={onChange}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
      disabled
        ? 'bg-zinc-800 opacity-50 cursor-not-allowed'
        : checked
        ? 'bg-amber-500 cursor-pointer'
        : 'bg-zinc-700 hover:bg-zinc-600 cursor-pointer'
    }`}
  >
    <span
      aria-hidden="true"
      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
        checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
      }`}
    />
  </button>
);

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  testId?: string;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  title,
  description,
  checked,
  onChange,
  disabled = false,
  testId,
}) => (
  <div className="flex items-start justify-between gap-3 py-1">
    <div className="min-w-0">
      <div className="text-xs font-medium text-zinc-100 leading-snug">{title}</div>
      <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">{description}</p>
    </div>
    <div className="pt-0.5 shrink-0">
      <SwitchControl
        checked={checked}
        onChange={onChange}
        label={title}
        disabled={disabled}
        testId={testId}
      />
    </div>
  </div>
);

export const StudioInspectorSidebar: React.FC<StudioInspectorSidebarProps> = ({
  activeTab,
  onSelectTab,
  onCollapse,
  frameGenConfig,
  onUpdateFrameGen,
  onResetFrameGen,
  captureProfile,
  onUpdateCaptureProfile,
  enhancements,
  onUpdateEnhancements,
  onApplyDlssPreset,
  onResetQuality,
  imageConfig,
  onChangeImageConfig,
  hdmiGain,
  hdmiMuted,
  hdmiMonitor,
  audioDelayMs,
  shareConfig,
  onChangeHdmiGain,
  onToggleHdmiMute,
  onToggleHdmiMonitor,
  onChangeAudioDelay,
  onToggleShareEnabled,
  onChangeShareMode,
  onOpenFullAudioSettings,
  micConfig,
  onUpdateMicConfig,
  audioQuality,
  audioCapabilities,
  recordingFormat,
  onUpdateAudioQuality,
  onResetAudioQuality,
  fitMode,
  onChangeFitMode,
  hdrEnabled,
  hdrSupport,
  onToggleHdr,
  overlaysHidden,
  onToggleOverlaysHidden,
  metrics,
  cpuHistory,
  sourceFps,
  monitorFps,
  isRecording,
  isStreamingLive,
  hasCaptureSignal,
  perfOverlayVisible,
  onTogglePerfOverlay,
  consoleProfiles,
  activeConsoleProfileId,
  onApplyConsoleProfile,
  onSaveConsoleProfile,
  onDeleteConsoleProfile,
  onResetConsoleProfiles,
  cropConfig,
  onUpdateCropConfig,
  onResetCropConfig,
  audioLimiterConfig,
  audioMeterLevels,
  onUpdateAudioLimiter,
  onResetAudioLimiter,
  facecamConfig,
  facecamStatus,
  videoDevices,
  onUpdateFacecam,
  onResetFacecam,
  hotkeyBindings,
  onUpdateHotkey,
  onResetHotkeys,
  onOpenShortcutsModal,
}) => {
  const [newProfileName, setNewProfileName] = useState('');
  const [recordingHotkeyAction, setRecordingHotkeyAction] = useState<HotkeyActionId | null>(null);
  const [hotkeyNotice, setHotkeyNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!recordingHotkeyAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingHotkeyAction(null);
        setHotkeyNotice(null);
        return;
      }
      const formatted = formatHotkeyFromEvent(e);
      if (!formatted) {
        setHotkeyNotice('Use Alt/Ctrl/Shift + tecla ou F1–F12.');
        return;
      }
      const conflict = findHotkeyConflict(hotkeyBindings, recordingHotkeyAction, formatted);
      if (conflict) {
        const conflictMeta = HOTKEY_ACTION_LABELS.find((h) => h.id === conflict);
        setHotkeyNotice(
          `Atalho ${formatted} já está em uso por "${conflictMeta?.label ?? conflict}".`
        );
        return;
      }
      onUpdateHotkey(recordingHotkeyAction, formatted);
      setRecordingHotkeyAction(null);
      setHotkeyNotice(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingHotkeyAction, hotkeyBindings, onUpdateHotkey]);

  const frameGenPlan = useMemo(
    () => evaluateFrameGenPlan(frameGenConfig, sourceFps, monitorFps),
    [frameGenConfig, sourceFps, monitorFps]
  );

  const audioPlan = useMemo(
    () => evaluateAudioCapturePlan(audioQuality, audioCapabilities, recordingFormat),
    [audioQuality, audioCapabilities, recordingFormat]
  );

  const isCaptureActive = hasCaptureSignal || isRecording || isStreamingLive;
  const effectivePreviewTargetFps = Math.max(
    1,
    Math.min(
      frameGenConfig.enabled ? frameGenPlan.outputFps : sourceFps,
      monitorFps || sourceFps
    )
  );

  const load = classifyPerformanceLoad({
    cpuPercent: metrics.cpuPercent,
    memoryPercent: metrics.memoryPercent,
    renderFps: metrics.renderFps,
    targetFps: sourceFps,
    monitorFps,
    isCaptureActive,
  });

  const badgeTone =
    load.level === 'overloaded'
      ? 'bg-rose-500/20 border-rose-500/45 text-rose-300 animate-pulse'
      : load.level === 'elevated'
      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
      : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';

  const cpuBarTone =
    metrics.cpuPercent >= 85
      ? '[&::-webkit-progress-value]:bg-rose-500 [&::-moz-progress-bar]:bg-rose-500'
      : metrics.cpuPercent >= 65
      ? '[&::-webkit-progress-value]:bg-amber-400 [&::-moz-progress-bar]:bg-amber-400'
      : '[&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500';

  const memBarTone =
    metrics.memoryPercent >= 88
      ? '[&::-webkit-progress-value]:bg-rose-500 [&::-moz-progress-bar]:bg-rose-500'
      : metrics.memoryPercent >= 75
      ? '[&::-webkit-progress-value]:bg-amber-400 [&::-moz-progress-bar]:bg-amber-400'
      : '[&::-webkit-progress-value]:bg-sky-400 [&::-moz-progress-bar]:bg-sky-400';

  const sparklinePoints = (
    cpuHistory.length > 1 ? cpuHistory : [metrics.cpuPercent, metrics.cpuPercent]
  )
    .map((val, idx, arr) => {
      const x = (idx / Math.max(1, arr.length - 1)) * 120;
      const y = 26 - (Math.min(100, Math.max(0, val)) / 100) * 22;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const applyPreset = (presetId: Exclude<ImagePresetId, 'custom'>) => {
    const found = IMAGE_PRESET_OPTIONS.find((p) => p.id === presetId);
    if (!found) return;
    onChangeImageConfig({
      preset: found.id,
      brightness: found.brightness,
      contrast: found.contrast,
      saturate: found.saturate,
    });
  };

  const activePresetMeta =
    IMAGE_PRESET_OPTIONS.find((p) => p.id === imageConfig.preset) ?? null;

  return (
    <aside
      aria-label="Painel lateral de ajustes e telemetria do Studio"
      data-testid="studio-telemetry-sidebar"
      className="w-full lg:w-[348px] shrink-0 bg-[#0D121B] border-t lg:border-t-0 lg:border-l border-white/[0.08] flex flex-col min-h-0"
    >
      {/* Abas superiores do Inspetor (Qualidade | Frame Gen | Cor | Áudio | Tela) */}
      <div className="h-11 px-2.5 border-b border-white/[0.08] flex items-center justify-between gap-1 shrink-0 bg-[#0B0F17]">
        <div
          role="tablist"
          aria-label="Seções do painel do Studio"
          className="flex items-center gap-0.5 min-w-0 overflow-x-auto"
        >
          {INSPECTOR_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`inspector-tab-${tab.id}`}
                onClick={() => onSelectTab(tab.id)}
                className={`relative px-2 py-2.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-1.5 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-orange-500"
                  />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-testid="collapse-telemetry-sidebar"
          onClick={onCollapse}
          aria-label="Ocultar painel lateral do Studio"
          title="Ocultar painel lateral"
          className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
        >
          <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Conteúdo rolável da aba ativa */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-4">
        {/* ================= ABA: FRAME GEN ================= */}
        {activeTab === 'framegen' && (
          <div className="space-y-4" data-testid="inspector-panel-framegen">
            {/* Cartão Mestre do Frame Gen */}
            <div className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-3 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                    frameGenConfig.enabled
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                  }`}
                >
                  <Layers className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-100 leading-tight">
                    Frame Gen
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                    {frameGenConfig.enabled
                      ? `${frameGenPlan.effectiveMultiplier}X · ${frameGenPlan.outputFps} fps (~+${frameGenPlan.estimatedLatencyMs} ms)`
                      : 'Aplicado após filtros · Desativado'}
                  </p>
                </div>
              </div>
              <SwitchControl
                checked={frameGenConfig.enabled}
                onChange={() =>
                  onUpdateFrameGen({ enabled: !frameGenConfig.enabled })
                }
                label="Ativar Frame Gen"
                testId="toggle-framegen-master"
              />
            </div>

            {/* Método de geração */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="framegen-method"
                  className="text-xs font-medium text-zinc-200"
                >
                  Método de geração
                </label>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Interpolação Temporal roda em tempo real no preview; Fluxo Óptico de GPU requer build nativo ou Lossless Scaling no Windows.
              </p>
              <select
                id="framegen-method"
                data-testid="framegen-method-select"
                value={frameGenConfig.method}
                onChange={(e) =>
                  onUpdateFrameGen({ method: e.target.value as FrameGenMethod })
                }
                className="w-full bg-[#090C11] border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
              >
                <option value="temporal_blend">
                  Interpolação Temporal (Tempo Real)
                </option>
                <option value="optical_flow_gpu">
                  Fluxo Óptico GPU (Desktop Nativo)
                </option>
                <option value="external_lossless">
                  Lossless Scaling (Janela Externa)
                </option>
              </select>

              {frameGenConfig.method !== 'temporal_blend' && (
                <div className="rounded-lg bg-[#090C11] border border-white/[0.08] px-2.5 py-2 text-[11px] text-zinc-400 leading-relaxed">
                  {frameGenConfig.method === 'optical_flow_gpu'
                    ? 'No modo navegador, o preview usa interpolação temporal como fallback. Fluxo óptico NVOF/FSR3/RIFE exige pipeline GPU nativo no app Desktop.'
                    : 'Dica: deixe o CapiView em janela sem borda ou Tela Cheia e aplique o LSFG do Lossless Scaling diretamente sobre a janela de captura.'}
                </div>
              )}
            </div>

            {/* Fonte de movimento */}
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-zinc-200">
                Fonte de movimento
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Zero Motion mantém menor latência em cenas estáticas; Fluxo Óptico suaviza panorâmicas rápidas.
              </p>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#090C11] p-1 border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateFrameGen({ motionSource: 'zero_motion' })
                  }
                  className={`py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    frameGenConfig.motionSource === 'zero_motion'
                      ? 'bg-[#192231] text-sky-200 border border-sky-400/25'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Zero Motion
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateFrameGen({ motionSource: 'optical_flow' })
                  }
                  className={`py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    frameGenConfig.motionSource === 'optical_flow'
                      ? 'bg-[#192231] text-sky-200 border border-sky-400/25'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Fluxo Óptico
                </button>
              </div>
            </div>

            {/* Multiplicador + Aviso dinâmico de taxa do monitor */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-zinc-200">
                    Multiplicador
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono tabular-nums">
                    Entrada {sourceFps} fps → Alvo {frameGenPlan.outputFps} fps
                  </div>
                </div>
                <div className="inline-flex items-center rounded-lg bg-[#090C11] p-0.5 border border-white/[0.08]">
                  {([2, 3, 4] as FrameGenMultiplier[]).map((mult) => {
                    const selected = frameGenConfig.multiplier === mult;
                    return (
                      <button
                        key={mult}
                        type="button"
                        data-testid={`framegen-mult-${mult}`}
                        onClick={() => onUpdateFrameGen({ multiplier: mult })}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'bg-sky-400 text-slate-950'
                            : 'text-zinc-400 hover:text-zinc-100'
                        }`}
                      >
                        {mult}X
                      </button>
                    );
                  })}
                </div>
              </div>

              {frameGenPlan.warningText && (
                <div
                  role="status"
                  data-testid="framegen-hz-warning"
                  className="rounded-lg bg-amber-500/10 border border-amber-500/35 px-2.5 py-2 text-[11px] text-amber-300 leading-snug flex items-start gap-2"
                >
                  <AlertTriangle
                    className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400"
                    aria-hidden="true"
                  />
                  <span>{frameGenPlan.warningText}</span>
                </div>
              )}
            </div>

            {/* Switches granulares de Frame Gen */}
            <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
              <ToggleRow
                title="Modo Performance"
                description="Reduz custo de composição por quadro e ajuda a manter multiplicadores maiores com menos carga."
                checked={frameGenConfig.performanceMode}
                onChange={() =>
                  onUpdateFrameGen({
                    performanceMode: !frameGenConfig.performanceMode,
                  })
                }
              />

              <ToggleRow
                title="Cadência Estrita (Frame Sync)"
                description="Alinha a entrega dos quadros intermediários ao VSync do monitor para evitar micro-engasgos."
                checked={frameGenConfig.strictPacing}
                onChange={() =>
                  onUpdateFrameGen({
                    strictPacing: !frameGenConfig.strictPacing,
                  })
                }
              />

              <ToggleRow
                title="Multiplicador Adaptativo"
                description={`Trata o multiplicador como teto e limita automaticamente à taxa do monitor (${monitorFps} Hz).`}
                checked={frameGenConfig.adaptiveMultiplier}
                onChange={() =>
                  onUpdateFrameGen({
                    adaptiveMultiplier: !frameGenConfig.adaptiveMultiplier,
                  })
                }
                testId="toggle-framegen-adaptive"
              />

              <ToggleRow
                title="Reparo de Frame Pacing (30 fps)"
                description="Regulariza jogos de console travados em 30 fps com intervalos desiguais antes de gerar quadros."
                checked={frameGenConfig.framePacingRepair}
                onChange={() =>
                  onUpdateFrameGen({
                    framePacingRepair: !frameGenConfig.framePacingRepair,
                  })
                }
              />

              <ToggleRow
                title="Proteção de HUD (Auto HUD Lock)"
                description="Detecta elementos estáticos (textos, miras, minimapas) e reduz distorção em quadros intermediários."
                checked={frameGenConfig.autoHudLock}
                onChange={() =>
                  onUpdateFrameGen({ autoHudLock: !frameGenConfig.autoHudLock })
                }
              />

              <ToggleRow
                title="Proteção de Bordas (Edge Guard)"
                description="Minimiza arrasto em contornos de personagens e transições rápidas de câmera."
                checked={frameGenConfig.edgeProtection}
                onChange={() =>
                  onUpdateFrameGen({
                    edgeProtection: !frameGenConfig.edgeProtection,
                  })
                }
              />
            </div>

            {/* Sub-bloco Estimativa de Movimento */}
            <div className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-zinc-200">
                  Estimativa de Movimento
                </span>
                <span className="text-[10px] font-mono text-zinc-500">
                  {frameGenConfig.motionSource === 'optical_flow'
                    ? 'Fluxo Óptico'
                    : 'Zero Motion'}
                </span>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-zinc-400">
                  Qualidade da interpolação
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#080A0E] p-1 border border-white/[0.06]">
                  {(
                    [
                      { id: 'low', label: 'Baixa' },
                      { id: 'medium', label: 'Média' },
                      { id: 'high', label: 'Alta' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateFrameGen({ motionQuality: opt.id })
                      }
                      className={`py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        frameGenConfig.motionQuality === opt.id
                          ? 'bg-[#1D222D] text-zinc-50 border border-white/[0.1]'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Ação Redefinir Frame Gen */}
            <div className="flex items-center justify-between pt-1 border-t border-white/[0.08]">
              <span className="text-[11px] text-zinc-500">
                Padrão: Desativado · {DEFAULT_FRAME_GEN_CONFIG.multiplier}X
              </span>
              <button
                type="button"
                data-testid="reset-framegen-btn"
                onClick={onResetFrameGen}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0D10] border border-white/[0.08] text-[11px] font-medium text-zinc-300 hover:text-white hover:border-white/20 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Redefinir Frame Gen</span>
              </button>
            </div>
          </div>
        )}

        {/* ================= ABA: QUALIDADE ================= */}
        {activeTab === 'quality' && (
          <div className="space-y-4" data-testid="inspector-panel-quality">
            {/* Perfis por Console / Jogo (Auto-Switch 1 clique) */}
            <div
              data-testid="console-profiles-section"
              className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Gamepad2
                    className="w-3.5 h-3.5 text-amber-400 shrink-0"
                    aria-hidden="true"
                  />
                  <h2 className="text-xs font-semibold text-zinc-100">
                    Perfis por Console / Jogo
                  </h2>
                </div>
                <button
                  type="button"
                  data-testid="reset-console-profiles-btn"
                  onClick={onResetConsoleProfiles}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#090C11] border border-white/[0.08] text-[10px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Redefinir</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {consoleProfiles.map((prof) => {
                  const active = activeConsoleProfileId === prof.id;
                  return (
                    <div
                      key={prof.id}
                      className={`flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 transition-colors ${
                        active
                          ? 'bg-amber-500/12 border-amber-400/50 text-amber-100'
                          : 'bg-[#090C11] border-white/[0.06] text-zinc-300 hover:border-white/20'
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`console-profile-btn-${prof.id}`}
                        onClick={() => onApplyConsoleProfile(prof.id)}
                        className="flex-1 min-w-0 text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-xs font-medium truncate">{prof.name}</span>
                        <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                          {prof.tag}
                        </span>
                      </button>
                      {!prof.builtIn && (
                        <button
                          type="button"
                          onClick={() => onDeleteConsoleProfile(prof.id)}
                          aria-label={`Remover perfil ${prof.name}`}
                          className="p-1 rounded text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = newProfileName.trim();
                  if (!trimmed) return;
                  onSaveConsoleProfile(trimmed);
                  setNewProfileName('');
                }}
                className="flex items-center gap-1.5 pt-1"
              >
                <input
                  type="text"
                  data-testid="new-console-profile-input"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder="Novo perfil (ex: PS5, Zelda)..."
                  className="flex-1 min-w-0 bg-[#090C11] border border-white/[0.08] rounded-md px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400"
                />
                <button
                  type="submit"
                  data-testid="save-console-profile-btn"
                  disabled={!newProfileName.trim()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500/15 border border-amber-400/40 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span>Salvar</span>
                </button>
              </form>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles
                  className="w-4 h-4 text-amber-400 shrink-0"
                  aria-hidden="true"
                />
                <h2 className="text-xs font-semibold text-zinc-100">
                  Qualidade &amp; Nitidez
                </h2>
              </div>
              <button
                type="button"
                data-testid="reset-quality-btn"
                onClick={onResetQuality}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#090C11] border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Redefinir</span>
              </button>
            </div>

            {/* Predefinições DLSS 5 & Filtros de Escala */}
            <div
              data-testid="sidebar-dlss-presets-section"
              className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles
                    className="w-3.5 h-3.5 text-teal-400 shrink-0"
                    aria-hidden="true"
                  />
                  <h2 className="text-xs font-semibold text-zinc-100">
                    Filtros DLSS 5 &amp; Escala
                  </h2>
                </div>
                <span className="text-[10px] font-mono text-teal-300">
                  {DLSS_FILTER_PRESETS.find((p) => p.id === enhancements.dlssPreset)?.badge ?? '60 FPS'}
                </span>
              </div>

              <div className="space-y-1">
                {DLSS_FILTER_PRESETS.map((preset) => {
                  const active = enhancements.dlssPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`sidebar-dlss-preset-${preset.id}`}
                      onClick={() => onApplyDlssPreset(preset.id)}
                      title={preset.description}
                      className={`w-full px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-teal-500/12 border-teal-400/45 text-zinc-50'
                          : 'bg-[#090C11] border-white/[0.06] text-zinc-300 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      <span className="text-xs font-medium truncate">{preset.label}</span>
                      <span className="inline-flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono text-zinc-400">
                          {preset.badge}
                        </span>
                        {active && (
                          <Check className="w-3.5 h-3.5 text-teal-300" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Antiserrilhado (FXAA-style) */}
              <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300 font-medium">Antiserrilhado (FXAA)</span>
                  <span
                    data-testid="sidebar-aa-value"
                    className="font-mono text-teal-300"
                  >
                    {enhancements.antiAliasing === 'strong'
                      ? 'Forte'
                      : enhancements.antiAliasing === 'smart'
                      ? 'Adaptativo'
                      : enhancements.antiAliasing === 'subtle'
                      ? 'Suave'
                      : 'Off'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#080A0E] p-1 border border-white/[0.06]">
                  {(
                    [
                      { id: 'off', label: 'Off' },
                      { id: 'subtle', label: 'Suave' },
                      { id: 'smart', label: 'Smart' },
                      { id: 'strong', label: 'Forte' },
                    ] as Array<{ id: AntiAliasingLevel; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`sidebar-aa-btn-${opt.id}`}
                      onClick={() => onUpdateEnhancements({ antiAliasing: opt.id })}
                      className={`py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        enhancements.antiAliasing === opt.id
                          ? 'bg-[#1D2432] text-teal-200 border border-teal-400/35'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clareza / Micro-Contraste */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300 font-medium">Clareza / Micro-Contraste</span>
                  <span className="font-mono tabular-nums text-emerald-300">
                    {enhancements.clarityBoost}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Clareza e micro-contraste do filtro DLSS"
                  min={0}
                  max={100}
                  step={5}
                  value={enhancements.clarityBoost}
                  onChange={(e) =>
                    onUpdateEnhancements({ clarityBoost: Number(e.target.value) })
                  }
                  className="w-full accent-teal-400 cursor-pointer"
                />
              </div>
            </div>

            {/* Nitidez em tempo real */}
            <div className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-200">
                  Nitidez em Tempo Real (Sharpening)
                </span>
                <span
                  data-testid="sharpness-value"
                  className="font-mono tabular-nums text-emerald-300"
                >
                  {enhancements.sharpness}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Nitidez da imagem em tempo real"
                data-testid="sharpness-slider"
                min={0}
                max={100}
                step={5}
                value={enhancements.sharpness}
                onChange={(e) =>
                  onUpdateEnhancements({ sharpness: Number(e.target.value) })
                }
                className="w-full accent-sky-400 cursor-pointer"
              />
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Aplica filtro de realce de bordas 3×3 (unsharp mask) no vídeo ao vivo para compensar escalonamento 1080p→1440p/4K.
              </p>
            </div>

            <ToggleRow
              title="Modo Baixa Latência"
              description="Prioriza resposta direta da placa de captura reduzindo buffers extras de composição."
              checked={enhancements.lowLatencyMode}
              onChange={() =>
                onUpdateEnhancements({
                  lowLatencyMode: !enhancements.lowLatencyMode,
                })
              }
            />

            {/* Parâmetros de sinal da captura */}
            <div className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Perfil do Sinal USB/HDMI
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-300">Resolução</span>
                <select
                  aria-label="Resolução da captura"
                  value={captureProfile.resolution}
                  onChange={(e) =>
                    onUpdateCaptureProfile({
                      resolution: e.target.value as CaptureProfile['resolution'],
                    })
                  }
                  className="w-full bg-[#090C11] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
                >
                  <option value="native">Nativa do Monitor (Automática)</option>
                  <option value="3840x2160">3840×2160 (4K UHD)</option>
                  <option value="2560x1440">2560×1440 (Quad HD)</option>
                  <option value="1920x1080">1920×1080 (Full HD)</option>
                  <option value="1280x720">1280×720 (HD)</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-300">Taxa (FPS)</span>
                  <select
                    aria-label="Taxa de quadros da captura"
                    value={String(captureProfile.fps)}
                    onChange={(e) => {
                      const v = e.target.value;
                      onUpdateCaptureProfile({
                        fps: v === 'auto' ? 'auto' : (Number(v) as 30 | 60 | 120 | 144),
                      });
                    }}
                    className="w-full bg-[#090C11] border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
                  >
                    <option value="auto">Auto ({monitorFps}Hz)</option>
                    <option value="30">30 fps</option>
                    <option value="60">60 fps</option>
                    <option value="120">120 fps</option>
                    <option value="144">144 fps</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-300">Formato UVC</span>
                  <select
                    aria-label="Formato de pixel UVC"
                    value={captureProfile.pixelFormat}
                    onChange={(e) =>
                      onUpdateCaptureProfile({
                        pixelFormat: e.target.value as CapturePixelFormat,
                      })
                    }
                    className="w-full bg-[#090C11] border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
                  >
                    <option value="NV12">NV12 (4:2:0)</option>
                    <option value="YUY2">YUY2 (4:2:2)</option>
                    <option value="MJPEG">MJPEG</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Buffer de Replay Instantâneo */}
            <div className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-2.5">
              <ToggleRow
                title="Replay Instantâneo (Buffer Circular)"
                description="Mantém os últimos segundos da gameplay em memória para salvar clipes rápidos sem gravar tudo."
                checked={enhancements.instantReplayEnabled}
                onChange={() =>
                  onUpdateEnhancements({
                    instantReplayEnabled: !enhancements.instantReplayEnabled,
                  })
                }
              />

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-zinc-400">
                  Duração do clipe
                </span>
                <div className="inline-flex rounded-lg bg-[#080A0E] p-0.5 border border-white/[0.06]">
                  {([15, 30, 60] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() =>
                        onUpdateEnhancements({ instantReplaySec: sec })
                      }
                      className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer transition-colors ${
                        enhancements.instantReplaySec === sec
                          ? 'bg-sky-400 text-slate-950 font-semibold'
                          : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Recorte Fino (Crop / Overscan) */}
            <div
              data-testid="video-crop-section"
              className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                  <Crop className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  Recorte / Overscan
                </span>
                <button
                  type="button"
                  data-testid="reset-crop-btn"
                  onClick={onResetCropConfig}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#090C11] border border-white/[0.08] text-[10px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Zerar</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCropConfig({
                      topPercent: 0,
                      bottomPercent: 0,
                      leftPercent: 0,
                      rightPercent: 0,
                    })
                  }
                  className="py-1 rounded bg-[#090C11] border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white hover:border-cyan-400/40 cursor-pointer"
                >
                  Sem Recorte
                </button>
                <button
                  type="button"
                  data-testid="crop-preset-overscan"
                  onClick={() =>
                    onUpdateCropConfig({
                      topPercent: 2,
                      bottomPercent: 2,
                      leftPercent: 2,
                      rightPercent: 2,
                    })
                  }
                  className="py-1 rounded bg-[#090C11] border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white hover:border-cyan-400/40 cursor-pointer"
                >
                  Overscan 2%
                </button>
                <button
                  type="button"
                  data-testid="crop-preset-retro43"
                  onClick={() =>
                    onUpdateCropConfig({
                      topPercent: 1,
                      bottomPercent: 1,
                      leftPercent: 12,
                      rightPercent: 12,
                    })
                  }
                  className="py-1 rounded bg-[#090C11] border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white hover:border-cyan-400/40 cursor-pointer"
                >
                  Retrô 4:3
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                {(
                  [
                    { key: 'topPercent', label: 'Topo' },
                    { key: 'bottomPercent', label: 'Base' },
                    { key: 'leftPercent', label: 'Esquerda' },
                    { key: 'rightPercent', label: 'Direita' },
                  ] as const
                ).map((side) => (
                  <label key={side.key} className="block space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-zinc-400">{side.label}</span>
                      <span className="font-mono text-cyan-300">
                        {cropConfig[side.key]}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={`Recorte ${side.label}`}
                      min={0}
                      max={25}
                      step={1}
                      value={cropConfig[side.key]}
                      onChange={(e) =>
                        onUpdateCropConfig({ [side.key]: Number(e.target.value) })
                      }
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= ABA: COR ================= */}
        {activeTab === 'color' && (
          <div className="space-y-4" data-testid="inspector-panel-color">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <SlidersHorizontal
                    className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                  <h2 className="text-xs font-semibold text-zinc-100">
                    Correção de Cor &amp; Preto
                  </h2>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                  {activePresetMeta
                    ? activePresetMeta.description
                    : 'Ajuste manual aplicado em tempo real no preview e na gravação.'}
                </p>
              </div>
            </div>

            {/* Presets genéricos */}
            <div className="space-y-1.5">
              {IMAGE_PRESET_OPTIONS.map((preset) => {
                const active = imageConfig.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`color-preset-${preset.id}`}
                    onClick={() => applyPreset(preset.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 font-medium'
                        : 'bg-[#0B0D10] border-white/[0.06] text-zinc-300 hover:border-white/15 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{preset.label}</span>
                    <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                      {preset.brightness}/{preset.contrast}/{preset.saturate}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Sliders manuais */}
            <div className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-3 space-y-3">
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300">Brilho (Nível de Preto)</span>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {imageConfig.brightness}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Brilho da imagem"
                  min={70}
                  max={130}
                  value={imageConfig.brightness}
                  onChange={(e) =>
                    onChangeImageConfig({
                      ...imageConfig,
                      preset: 'custom',
                      brightness: Number(e.target.value),
                    })
                  }
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300">Contraste (Expansão RGB)</span>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {imageConfig.contrast}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Contraste da imagem"
                  min={80}
                  max={160}
                  value={imageConfig.contrast}
                  onChange={(e) =>
                    onChangeImageConfig({
                      ...imageConfig,
                      preset: 'custom',
                      contrast: Number(e.target.value),
                    })
                  }
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300">Saturação de Cores</span>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {imageConfig.saturate}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Saturação da imagem"
                  min={60}
                  max={160}
                  value={imageConfig.saturate}
                  onChange={(e) =>
                    onChangeImageConfig({
                      ...imageConfig,
                      preset: 'custom',
                      saturate: Number(e.target.value),
                    })
                  }
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>
            </div>

            <div className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-2.5 text-[11px] text-zinc-400 space-y-1 leading-relaxed">
              <p className="text-zinc-200 font-medium">
                Dica de calibração HDMI (Imagem Lavada):
              </p>
              <p>
                • No console ou GPU de origem, teste alternar a{' '}
                <span className="text-zinc-300">Faixa RGB (Completa / Limitada)</span>{' '}
                e desative HDR ao usar captura SDR.
              </p>
              <p>
                • Em monitores com painel VA/IPS, reduza o{' '}
                <span className="text-zinc-300">Equalizador de Preto</span> para evitar cinza nas sombras.
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.08]">
              <button
                type="button"
                data-testid="reset-color-config-btn"
                onClick={() => onChangeImageConfig({ ...DEFAULT_IMAGE_CONFIG })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0D10] border border-white/[0.08] text-[11px] font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Redefinir Padrão</span>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('original')}
                className="px-2.5 py-1.5 rounded-lg bg-[#0B0D10] border border-white/[0.08] text-[11px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                Sem Filtro
              </button>
            </div>
          </div>
        )}

        {/* ================= ABA: ÁUDIO ================= */}
        {activeTab === 'audio' && (
          <div className="space-y-4" data-testid="inspector-panel-audio">
            {/* Mixer Rápido de Fontes com VU Meters em Tempo Real + Limiter */}
            <div
              data-testid="audio-vu-limiter-section"
              className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-3 space-y-3"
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
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#090C11] border border-white/[0.08] text-[10px] text-zinc-400 hover:text-white cursor-pointer"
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
                      {audioMeterLevels.hdmiClipping && !hdmiMuted ? 'CLIP · ' : ''}
                      {(hdmiMuted ? -60 : audioMeterLevels.hdmiDb).toFixed(1)} dB
                    </span>
                    <button
                      type="button"
                      data-testid="inspector-hdmi-mute-btn"
                      aria-pressed={hdmiMuted}
                      onClick={onToggleHdmiMute}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums cursor-pointer ${
                        hdmiMuted
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                          : 'bg-[#0B0D10] border-white/[0.08] text-zinc-200 hover:text-white'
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
                  <div
                    data-testid="vu-meter-hdmi-bar"
                    style={{ width: `${hdmiMuted ? 0 : audioMeterLevels.hdmiPeakPct}%` }}
                    className={`h-full transition-[width] duration-75 ${
                      audioMeterLevels.hdmiClipping
                        ? 'bg-rose-500'
                        : audioMeterLevels.hdmiPeakPct > 78
                        ? 'bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500'
                        : 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                    }`}
                  />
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
                      {audioMeterLevels.micClipping && micConfig.enabled && !micConfig.muted
                        ? 'CLIP · '
                        : ''}
                      {(micConfig.enabled && !micConfig.muted
                        ? audioMeterLevels.micDb
                        : -60
                      ).toFixed(1)}{' '}
                      dB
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
                          : 'bg-[#0B0D10] border-white/[0.08] text-zinc-200 hover:text-white'
                      }`}
                    >
                      {!micConfig.enabled || micConfig.muted ? (
                        <MicOff className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <Mic className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>
                        {!micConfig.enabled
                          ? 'Off'
                          : micConfig.muted
                          ? 'Mudo'
                          : `${micConfig.gain}%`}
                      </span>
                    </button>
                  </div>
                </div>

                {/* VU Meter Mic */}
                <div className="h-2 rounded bg-zinc-950 border border-white/[0.06] overflow-hidden">
                  <div
                    data-testid="vu-meter-mic-bar"
                    style={{
                      width: `${
                        micConfig.enabled && !micConfig.muted
                          ? audioMeterLevels.micPeakPct
                          : 0
                      }%`,
                    }}
                    className={`h-full transition-[width] duration-75 ${
                      audioMeterLevels.micClipping
                        ? 'bg-rose-500'
                        : 'bg-gradient-to-r from-sky-400 to-amber-400'
                    }`}
                  />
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
                  description="Evita estouro de áudio em explosões ou gritos durante a live e gravação."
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
                          {audioMeterLevels.limiterReductionDb > 0.2
                            ? ` (GR -${audioMeterLevels.limiterReductionDb} dB)`
                            : ''}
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

            {/* Modo Latência Zero (Console → PC) */}
            <div className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-1.5">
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
            <div className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-2.5">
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
                        ? 'bg-[#090C11] border-white/[0.05] text-zinc-600 cursor-not-allowed'
                        : 'bg-[#090C11] border-white/[0.1] text-zinc-300 hover:text-white cursor-pointer'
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

            {/* Saída 2 rápida */}
            <div className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-3 space-y-2.5">
              <ToggleRow
                title="Saída 2 (Áudio Secundário)"
                description="Envia cópia limpa do áudio para cabo virtual, OBS ou chamada sem eco."
                checked={shareConfig.enabled}
                onChange={onToggleShareEnabled}
              />

              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#080A0E] p-1 border border-white/[0.06]">
                <button
                  type="button"
                  data-testid="inspector-share-mode-stream"
                  aria-pressed={shareConfig.mode === 'stream'}
                  onClick={() => onChangeShareMode('stream')}
                  className={`py-1.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    shareConfig.mode === 'stream'
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/35'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Live / OBS
                </button>
                <button
                  type="button"
                  data-testid="inspector-share-mode-call"
                  aria-pressed={shareConfig.mode === 'teamspeak'}
                  onClick={() => onChangeShareMode('teamspeak')}
                  className={`py-1.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    shareConfig.mode === 'teamspeak'
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-500/35'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Chamada de Voz
                </button>
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">
                {shareConfig.mode === 'stream'
                  ? 'Envia jogo + alertas de live em volume independente para o OBS ou cabo virtual.'
                  : 'Envia apenas o som limpo do jogo para amigos na call (sem vazar alertas de live).'}
              </p>
            </div>

            {/* Qualidade Sonora & Surround rápida */}
            <div
              data-testid="inspector-surround-card"
              className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-200">
                  Surround &amp; Qualidade
                </span>
                <button
                  type="button"
                  onClick={onResetAudioQuality}
                  title="Redefinir qualidade sonora"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#090C11] border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Redefinir</span>
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#090C11] p-1 border border-white/[0.06]">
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
              className="w-full py-2 px-3 rounded-lg bg-[#090C11] border border-white/[0.1] hover:border-white/25 text-xs font-medium text-zinc-200 hover:text-white transition-colors cursor-pointer"
            >
              Abrir Configurações Completas de Som
            </button>
          </div>
        )}

        {/* ================= ABA: TELA & TELEMETRIA ================= */}
        {activeTab === 'display' && (
          <div className="space-y-4" data-testid="inspector-panel-display">
            {/* Opções de exibição */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                <Monitor
                  className="w-3.5 h-3.5 text-zinc-300"
                  aria-hidden="true"
                />
                <span>Exibição &amp; Enquadramento</span>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0D10] p-1 border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => onChangeFitMode('contain')}
                  className={`py-1.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    fitMode === 'contain'
                      ? 'bg-[#1D222D] text-zinc-50 border border-white/[0.1]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Ajustar (Contain)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeFitMode('cover')}
                  className={`py-1.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    fitMode === 'cover'
                      ? 'bg-[#1D222D] text-zinc-50 border border-white/[0.1]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Preencher (Cover)
                </button>
              </div>

              <ToggleRow
                title="HDR10 / Wide Gamut P3"
                description={
                  hdrSupport.supported
                    ? 'Usa espaço de cor Display-P3 no canvas.'
                    : `${hdrSupport.label} — ative HDR no sistema para liberar.`
                }
                checked={hdrEnabled && hdrSupport.supported}
                disabled={!hdrSupport.supported}
                onChange={onToggleHdr}
              />

              <ToggleRow
                title={`Exibir Sobreposições (${hotkeyBindings.toggleOverlays})`}
                description="Mostra textos, metas de doação e alertas do Modo Streamer sobre o vídeo."
                checked={!overlaysHidden}
                onChange={onToggleOverlaysHidden}
              />

              <ToggleRow
                title="Grade de Enquadramento (Terços)"
                description="Exibe guias sutis 3×3 sobre o preview para alinhar câmera, HUD e sobreposições."
                checked={enhancements.showSafeGrid}
                onChange={() =>
                  onUpdateEnhancements({
                    showSafeGrid: !enhancements.showSafeGrid,
                  })
                }
                testId="toggle-safe-grid"
              />

              <ToggleRow
                title="Espelhar Horizontalmente"
                description="Inverte o vídeo na horizontal (útil para câmera USB ou captura espelhada)."
                checked={enhancements.mirrorHorizontal}
                onChange={() =>
                  onUpdateEnhancements({
                    mirrorHorizontal: !enhancements.mirrorHorizontal,
                  })
                }
                testId="toggle-mirror-horizontal"
              />

              <ToggleRow
                title="Overlay de Performance no Vídeo"
                description="Exibe barra compacta de CPU, RAM e FPS no canto superior esquerdo do vídeo."
                checked={perfOverlayVisible}
                onChange={onTogglePerfOverlay}
                testId="toggle-perf-overlay-btn"
              />
            </div>

            {/* Facecam Picture-in-Picture */}
            <div
              data-testid="facecam-pip-section"
              className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                  <Camera className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  Facecam (Picture-in-Picture)
                </span>
                <button
                  type="button"
                  data-testid="reset-facecam-btn"
                  onClick={onResetFacecam}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#090C11] border border-white/[0.08] text-[10px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Redefinir</span>
                </button>
              </div>

              <ToggleRow
                title="Ativar Câmera sobre o Vídeo"
                description="Sobrepõe sua webcam em um canto da captura com bordas arredondadas."
                checked={facecamConfig.enabled}
                onChange={() =>
                  onUpdateFacecam({ enabled: !facecamConfig.enabled })
                }
                testId="toggle-facecam-pip"
              />

              {facecamConfig.enabled && (
                <div className="space-y-2.5 pt-1 border-t border-white/[0.06]">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-zinc-400">Dispositivo de Webcam</span>
                    <select
                      aria-label="Selecionar webcam da Facecam"
                      value={facecamConfig.deviceId}
                      onChange={(e) => onUpdateFacecam({ deviceId: e.target.value })}
                      className="w-full bg-[#090C11] border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-zinc-100 cursor-pointer"
                    >
                      <option value="">Webcam Padrão do Sistema</option>
                      {videoDevices.map((dev) => (
                        <option key={dev.deviceId} value={dev.deviceId}>
                          {dev.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="space-y-1">
                    <span className="text-[11px] text-zinc-400">Posição (Canto)</span>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'top-left', label: 'Superior Esq.' },
                          { id: 'top-right', label: 'Superior Dir.' },
                          { id: 'bottom-left', label: 'Inferior Esq.' },
                          { id: 'bottom-right', label: 'Inferior Dir.' },
                        ] as Array<{ id: FacecamCorner; label: string }>
                      ).map((pos) => (
                        <button
                          key={pos.id}
                          type="button"
                          onClick={() => onUpdateFacecam({ corner: pos.id })}
                          className={`py-1 rounded text-[10px] font-medium border cursor-pointer ${
                            facecamConfig.corner === pos.id
                              ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                              : 'bg-[#090C11] border-white/[0.06] text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {pos.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-400">Tamanho</span>
                        <span className="font-mono text-zinc-200">
                          {facecamConfig.sizePercent}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Tamanho da Facecam"
                        min={14}
                        max={38}
                        step={2}
                        value={facecamConfig.sizePercent}
                        onChange={(e) =>
                          onUpdateFacecam({ sizePercent: Number(e.target.value) })
                        }
                        className="w-full accent-amber-400 cursor-pointer"
                      />
                    </label>

                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-400">Cantos</span>
                        <span className="font-mono text-zinc-200">
                          {facecamConfig.borderRadiusPx}px
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Arredondamento da Facecam"
                        min={0}
                        max={32}
                        step={2}
                        value={facecamConfig.borderRadiusPx}
                        onChange={(e) =>
                          onUpdateFacecam({ borderRadiusPx: Number(e.target.value) })
                        }
                        className="w-full accent-amber-400 cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={facecamConfig.mirror}
                        onChange={(e) => onUpdateFacecam({ mirror: e.target.checked })}
                        className="w-3.5 h-3.5 accent-amber-400 cursor-pointer"
                      />
                      <span>Espelhar câmera</span>
                    </label>

                    <div className="flex items-center gap-1">
                      {['#F59E0B', '#06B6D4', '#22C55E', '#F4F4F5'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => onUpdateFacecam({ borderColor: hex })}
                          aria-label={`Cor da borda ${hex}`}
                          style={{ backgroundColor: hex }}
                          className={`w-4 h-4 rounded-full border cursor-pointer ${
                            facecamConfig.borderColor === hex
                              ? 'border-white scale-110'
                              : 'border-black/50 opacity-75'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {facecamStatus && (
                    <p className="text-[10px] text-zinc-400 leading-relaxed">
                      {facecamStatus}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Atalhos Globais de Teclado (Hotkeys) */}
            <div
              data-testid="hotkeys-section"
              className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                  <Keyboard className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  Atalhos de Teclado
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="reset-hotkeys-btn"
                    onClick={() => {
                      setRecordingHotkeyAction(null);
                      setHotkeyNotice(null);
                      onResetHotkeys();
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#090C11] border border-white/[0.08] text-[10px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Redefinir</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                {HOTKEY_ACTION_LABELS.filter((item) => item.featuredInSidebar).map((item) => {
                  const isListening = recordingHotkeyAction === item.id;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="text-zinc-300 truncate" title={item.description}>
                        {item.label}
                      </span>
                      <button
                        type="button"
                        data-testid={`hotkey-btn-${item.id}`}
                        onClick={() => {
                          setHotkeyNotice(null);
                          setRecordingHotkeyAction(isListening ? null : item.id);
                        }}
                        className={`px-2 py-0.5 rounded font-mono text-[10px] border transition-colors shrink-0 cursor-pointer ${
                          isListening
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200 animate-pulse'
                            : 'bg-[#090C11] border-white/[0.1] text-zinc-200 hover:border-cyan-400/50'
                        }`}
                      >
                        {isListening ? 'Pressione...' : hotkeyBindings[item.id]}
                      </button>
                    </div>
                  );
                })}
              </div>

              {hotkeyNotice && (
                <p className="text-[10px] text-amber-300 leading-snug">
                  {hotkeyNotice}
                </p>
              )}

              {onOpenShortcutsModal && (
                <button
                  type="button"
                  data-testid="sidebar-open-shortcuts-modal-btn"
                  onClick={onOpenShortcutsModal}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-[#090C11] hover:bg-[#111827] border border-white/[0.1] hover:border-amber-400/40 text-[11px] font-medium text-amber-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ver todos ({HOTKEY_ACTION_LABELS.length}) & Perfis de Mercado</span>
                </button>
              )}
            </div>

            {/* Telemetria Completa do Sistema */}
            <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Activity
                    className="w-3.5 h-3.5 text-emerald-400"
                    aria-hidden="true"
                  />
                  <h3 className="text-xs font-semibold text-zinc-100">
                    Monitor de Performance
                  </h3>
                </div>
                <span
                  data-testid="perf-load-badge"
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border ${badgeTone}`}
                >
                  {load.label}
                </span>
              </div>

              {load.level !== 'normal' && (
                <div
                  role="status"
                  data-testid="perf-overload-alert"
                  className={`rounded-lg border p-2.5 text-[11px] flex items-start gap-2 leading-snug ${
                    load.level === 'overloaded'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                      : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                  }`}
                >
                  <AlertTriangle
                    className="w-3.5 h-3.5 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{load.hint}</span>
                </div>
              )}

              {/* CPU Card */}
              <section
                aria-label="Uso de CPU"
                data-testid="telemetry-cpu-card"
                className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-2.5 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
                    <Cpu
                      className="w-3.5 h-3.5 text-emerald-400"
                      aria-hidden="true"
                    />
                    CPU ({metrics.cpuCores} threads)
                  </span>
                  <span
                    data-testid="telemetry-cpu-value"
                    className="text-xs font-mono font-semibold tabular-nums text-zinc-100"
                  >
                    {metrics.cpuPercent}%
                  </span>
                </div>

                <progress
                  aria-label="Percentual de uso da CPU"
                  value={metrics.cpuPercent}
                  max={100}
                  className={`w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full ${cpuBarTone}`}
                />

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <svg
                    viewBox="0 0 120 28"
                    className="w-24 h-5 text-emerald-400/80 shrink-0"
                    aria-hidden="true"
                  >
                    <polyline
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={sparklinePoints}
                    />
                  </svg>
                  <span
                    className="text-[10px] text-zinc-500 truncate text-right"
                    title={metrics.cpuModel}
                  >
                    {metrics.cpuModel}
                  </span>
                </div>
              </section>

              {/* RAM Card */}
              <section
                aria-label="Uso de Memória"
                data-testid="telemetry-ram-card"
                className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-2.5 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
                    <HardDrive
                      className="w-3.5 h-3.5 text-sky-400"
                      aria-hidden="true"
                    />
                    Memória RAM
                  </span>
                  <span
                    data-testid="telemetry-ram-value"
                    className="text-xs font-mono font-semibold tabular-nums text-zinc-100"
                  >
                    {metrics.memoryPercent}%
                  </span>
                </div>

                <progress
                  aria-label="Percentual de uso da Memória RAM"
                  value={metrics.memoryPercent}
                  max={100}
                  className={`w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full ${memBarTone}`}
                />

                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400">
                  <span>
                    {metrics.memoryTotalMb > 0
                      ? `${formatMemoryGb(metrics.memoryUsedMb)} / ${formatMemoryGb(metrics.memoryTotalMb)}`
                      : 'Leitura local'}
                  </span>
                  {metrics.jsHeapUsedMb !== undefined && (
                    <span className="text-zinc-500">
                      App {metrics.jsHeapUsedMb} MB
                    </span>
                  )}
                </div>
              </section>

              {/* Renderização */}
              <section
                aria-label="Estabilidade da Captura"
                className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-2.5 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
                    <Gauge
                      className="w-3.5 h-3.5 text-sky-400"
                      aria-hidden="true"
                    />
                    Renderização
                  </span>
                  <span className="text-xs font-mono tabular-nums text-zinc-200">
                    {metrics.renderFps} / {effectivePreviewTargetFps} fps
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Frametime</span>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {metrics.frameTimeMs.toFixed(1)} ms
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Origem</span>
                  <span className="font-mono text-zinc-300">
                    {metrics.source === 'host'
                      ? 'Sistema (CPU/RAM reais)'
                      : 'Navegador (estimativa)'}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Atividade</span>
                  <span className="font-mono text-zinc-300">
                    {isStreamingLive
                      ? 'Live + Captura'
                      : isRecording
                      ? 'Gravando'
                      : hasCaptureSignal
                      ? 'Capturando vídeo'
                      : 'Em espera'}
                  </span>
                </div>
              </section>
            </div>
          </div>
        )}
      </div>

      {/* Rodapé compacto de telemetria sempre visível em todas as abas */}
      <div className="shrink-0 border-t border-white/[0.08] bg-[#0D1016] px-3 py-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelectTab('display')}
          title="Abrir aba Tela & Telemetria detalhada"
          className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-zinc-300 hover:text-white min-w-0 truncate cursor-pointer"
        >
          <span>CPU {metrics.cpuPercent}%</span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span>RAM {metrics.memoryPercent}%</span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span>{metrics.renderFps}fps</span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('display')}
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border cursor-pointer ${badgeTone}`}
          >
            {load.label}
          </button>
          <button
            type="button"
            onClick={onTogglePerfOverlay}
            aria-label={
              perfOverlayVisible
                ? 'Ocultar overlay de performance no vídeo'
                : 'Exibir overlay de performance no vídeo'
            }
            title={
              perfOverlayVisible
                ? 'Overlay de performance ativo no vídeo'
                : 'Ativar overlay de performance no vídeo'
            }
            className={`p-1 rounded border transition-colors cursor-pointer ${
              perfOverlayVisible
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-[#0B0D10] border-white/[0.08] text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {perfOverlayVisible ? (
              <Eye className="w-3 h-3" aria-hidden="true" />
            ) : (
              <EyeOff className="w-3 h-3" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </aside>
  );
};

// Re-export defaults reference if needed by parent tests
export { DEFAULT_STUDIO_ENHANCEMENTS };
