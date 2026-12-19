import TranslationPanel from './TranslationPanel';
import { FrameGenPanel } from './inspector/FrameGenPanel';
import { QualityPanel } from './inspector/QualityPanel';
import { ColorPanel } from './inspector/ColorPanel';
import { AudioPanel } from './inspector/AudioPanel';
import { DisplayPanel } from './inspector/DisplayPanel';
import type { InspectorPanelContext } from './inspector/context';
import type { TranslationStatus } from '../hooks/useGameTranslation';
import type { TranslationConfig } from '../utils/gameTranslation';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Gauge,
  Headphones,
  Languages,
  Layers,
  Monitor,
  PanelRightClose,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AudioHardwareCapabilities,
  AudioLimiterConfig,
  AudioMeterLevels,
  AudioQualityConfig,
  CaptureProfile,
  ConsoleGameProfile,
  FilterPresetId,
  FacecamConfig,
  FrameGenConfig,
  HotkeyActionId,
  HotkeyBindings,
  ImageAdjustmentConfig,
  ImagePresetId,
  MicInputConfig,
  RecordingFormat,
  StudioEnhancementsConfig,
  StudioInspectorTab,
  SystemPerformanceMetrics,
  VideoCropConfig,
  VideoFitMode,
} from '../types/studio';
import {
  DEFAULT_STUDIO_ENHANCEMENTS,
  HOTKEY_ACTION_LABELS,
  IMAGE_PRESET_OPTIONS,
} from '../utils/defaultState';
import {
  classifyPerformanceLoad,
  evaluateAudioCapturePlan,
  evaluateFrameGenPlan,
  findHotkeyConflict,
  formatHotkeyFromEvent,
  type SignalInfo,
} from '../utils/studioLogic';

export interface StudioInspectorSidebarProps {
  activeTab: StudioInspectorTab;
  onSelectTab: (tab: StudioInspectorTab) => void;
  onCollapse: () => void;

  // Frame Gen
  translationConfig: TranslationConfig;
  translationStatus: TranslationStatus;
  onUpdateTranslation: (patch: Partial<TranslationConfig>) => void;
  translationHotkey?: string;
  frameGenConfig: FrameGenConfig;
  onUpdateFrameGen: (patch: Partial<FrameGenConfig>) => void;
  onResetFrameGen: () => void;

  // Quality & Enhancements
  captureProfile: CaptureProfile;
  onUpdateCaptureProfile: (patch: Partial<CaptureProfile>) => void;
  enhancements: StudioEnhancementsConfig;
  onUpdateEnhancements: (patch: Partial<StudioEnhancementsConfig>) => void;
  onApplyFilterPreset: (presetId: FilterPresetId) => void;
  onResetQuality: () => void;

  // Color
  imageConfig: ImageAdjustmentConfig;
  onChangeImageConfig: (next: ImageAdjustmentConfig) => void;

  // Audio quick controls
  hdmiGain: number;
  hdmiMuted: boolean;
  hdmiMonitor: boolean;
  audioDelayMs: number;
  onChangeHdmiGain: (val: number) => void;
  onToggleHdmiMute: () => void;
  onToggleHdmiMonitor: () => void;
  onChangeAudioDelay: (ms: number) => void;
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
  metrics: SystemPerformanceMetrics;
  cpuHistory: number[];
  sourceFps: number;
  /** Tamanho e FPS reais do sinal da placa, quando ela informa. */
  signalInfo?: SignalInfo | null;
  monitorFps: number;
  isRecording: boolean;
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

const INSPECTOR_TABS: Array<{
  id: StudioInspectorTab;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
}> = [
  { id: 'quality', label: 'Qualidade', icon: Gauge },
  { id: 'framegen', label: 'Frame Gen', icon: Layers },
  { id: 'color', label: 'Cor', icon: SlidersHorizontal },
  { id: 'audio', label: 'Áudio', icon: Headphones },
  { id: 'display', label: 'Tela', icon: Monitor },
  { id: 'translate', label: 'Tradução', icon: Languages },
];

export const StudioInspectorSidebar: React.FC<StudioInspectorSidebarProps> = ({
  activeTab,
  onSelectTab,
  onCollapse,
  translationConfig,
  translationStatus,
  onUpdateTranslation,
  translationHotkey,
  frameGenConfig,
  onUpdateFrameGen,
  onResetFrameGen,
  captureProfile,
  onUpdateCaptureProfile,
  enhancements,
  onUpdateEnhancements,
  onApplyFilterPreset,
  onResetQuality,
  imageConfig,
  onChangeImageConfig,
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
  recordingFormat,
  onUpdateAudioQuality,
  onResetAudioQuality,
  fitMode,
  onChangeFitMode,
  hdrEnabled,
  hdrSupport,
  onToggleHdr,
  metrics,
  cpuHistory,
  sourceFps,
  signalInfo,
  monitorFps,
  isRecording,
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

  const isCaptureActive = hasCaptureSignal || isRecording;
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
    trusted: metrics.source === 'host',
  });
  const hostMetrics = metrics.source === 'host';
  const cpuLabel = hostMetrics ? `${metrics.cpuPercent}%` : '—';
  const memLabel = hostMetrics ? `${metrics.memoryPercent}%` : '—';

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

  const ctx: InspectorPanelContext = {
    activeTab,
    onSelectTab,
    onCollapse,
    translationConfig,
    translationStatus,
    onUpdateTranslation,
    translationHotkey,
    frameGenConfig,
    onUpdateFrameGen,
    onResetFrameGen,
    captureProfile,
    onUpdateCaptureProfile,
    enhancements,
    onUpdateEnhancements,
    onApplyFilterPreset,
    onResetQuality,
    imageConfig,
    onChangeImageConfig,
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
    recordingFormat,
    onUpdateAudioQuality,
    onResetAudioQuality,
    fitMode,
    onChangeFitMode,
    hdrEnabled,
    hdrSupport,
    onToggleHdr,
    metrics,
    cpuHistory,
    sourceFps,
    signalInfo,
    monitorFps,
    isRecording,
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
    newProfileName,
    setNewProfileName,
    recordingHotkeyAction,
    setRecordingHotkeyAction,
    hotkeyNotice,
    setHotkeyNotice,
    frameGenPlan,
    audioPlan,
    isCaptureActive,
    effectivePreviewTargetFps,
    load,
    hostMetrics,
    cpuLabel,
    memLabel,
    badgeTone,
    cpuBarTone,
    memBarTone,
    sparklinePoints,
    applyPreset,
    activePresetMeta,
  };

  return (
    <aside
      aria-label="Painel lateral de ajustes e telemetria do Studio"
      data-testid="studio-telemetry-sidebar"
      className="w-full lg:w-[348px] shrink-0 bg-[#0D121B] border-t lg:border-t-0 lg:border-l border-white/[0.08] flex flex-col min-h-0"
    >
      {/* Abas do Inspetor: grade 3×2 com ícone, sempre todas visíveis (sem rolagem horizontal) */}
      <div className="px-2.5 py-2 border-b border-white/[0.08] flex items-start gap-1.5 shrink-0 bg-[#0B0F17]">
        <div
          role="tablist"
          aria-label="Seções do painel do Studio"
          className="grid grid-cols-3 gap-1 flex-1 min-w-0"
        >
          {INSPECTOR_TABS.map((tab) => {
            const active = activeTab === tab.id;
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`inspector-tab-${tab.id}`}
                onClick={() => onSelectTab(tab.id)}
                className={`relative inline-flex items-center justify-center gap-1.5 px-1.5 py-2 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/[0.08] text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                }`}
              >
                <TabIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-orange-500"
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
          className="p-1.5 mt-0.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
        >
          <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Conteúdo rolável da aba ativa */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-4">
        {/* ================= ABA: FRAME GEN ================= */}
        {activeTab === 'framegen' && <FrameGenPanel ctx={ctx} />}

        {/* ================= ABA: TRADUÇÃO ================= */}
        {activeTab === 'translate' && (
          <TranslationPanel
            config={translationConfig}
            status={translationStatus}
            onUpdate={onUpdateTranslation}
            toggleHotkey={translationHotkey}
          />
        )}

        {/* ================= ABA: QUALIDADE ================= */}
        {activeTab === 'quality' && <QualityPanel ctx={ctx} />}

        {/* ================= ABA: COR ================= */}
        {activeTab === 'color' && <ColorPanel ctx={ctx} />}

        {/* ================= ABA: ÁUDIO ================= */}
        {activeTab === 'audio' && <AudioPanel ctx={ctx} />}

        {/* ================= ABA: TELA & TELEMETRIA ================= */}
        {activeTab === 'display' && <DisplayPanel ctx={ctx} />}
      </div>

      {/* Rodapé compacto de telemetria sempre visível em todas as abas */}
      <div className="shrink-0 border-t border-white/[0.08] bg-[#0D1016] px-3 py-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelectTab('display')}
          title="Abrir aba Tela & Telemetria detalhada"
          className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-zinc-300 hover:text-white min-w-0 truncate cursor-pointer"
        >
          <span>CPU {cpuLabel}</span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span>RAM {memLabel}</span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span title="Taxa de redesenho do preview, não o FPS do jogo">
            {isCaptureActive ? `tela ${metrics.renderFps}fps` : 'sem sinal'}
          </span>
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
