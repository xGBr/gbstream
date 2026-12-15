import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { probeLiveEncoder, startLiveEncoder } from './utils/liveEncoder';
import type { LiveEncoderStats } from './utils/liveEncoder';
import { checkForUpdate, RELEASES_PAGE, type UpdateInfo } from './utils/updateCheck';
import { LiveSessionSummary, nextReconnectDelayMs } from './utils/liveDiagnostics';
import type { BroadcastStream } from './utils/liveAudioMix';
import { PreviewCanvas } from './components/PreviewCanvas';
import { StudioInspectorSidebar } from './components/StudioInspectorSidebar';
import { TopBar } from './components/TopBar';
import { useSystemPerformance } from './hooks/useSystemPerformance';
import { useAppUpdater } from './hooks/useAppUpdater';
import { useFfmpegComponent } from './hooks/useFfmpegComponent';
import { describeEncoderFallback, isAv1Encoder } from './utils/ffmpegComponent';
import AppVersionBadge from './components/AppVersionBadge';
import { formatVersion } from './utils/appUpdate';
import {
  canSaveToDisk,
  describeSavedFolder,
  fileToAssetUrl,
  listMediaFiles,
  renameMediaFile,
  resolveMediaDir,
  saveMediaBlob,
} from './utils/mediaSave';
import {
  itemDiskPath,
  joinDiskPath,
  loadHiddenMediaKeys,
  mediaKey,
  mergeDiskMedia,
  saveHiddenMediaKeys,
} from './utils/mediaLibrary';
import { useGameTranslation, type TranslationFrameGrabber } from './hooks/useGameTranslation';
import {
  sanitizeTranslationConfig,
  type TranslationBox,
  type TranslationConfig,
} from './utils/gameTranslation';

const AudioSettingsView = lazy(() =>
  import('./components/AudioSettingsView').then((m) => ({ default: m.AudioSettingsView }))
);
const MediaGalleryView = lazy(() =>
  import('./components/MediaGalleryView').then((m) => ({ default: m.MediaGalleryView }))
);
const OverlaysView = lazy(() =>
  import('./components/OverlaysView').then((m) => ({ default: m.OverlaysView }))
);
const RecordingView = lazy(() =>
  import('./components/RecordingView').then((m) => ({ default: m.RecordingView }))
);
const ShortcutsModal = lazy(() =>
  import('./components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal }))
);
const SettingsBackupModal = lazy(() =>
  import('./components/SettingsBackupModal').then((m) => ({ default: m.SettingsBackupModal }))
);
const StreamerModeView = lazy(() =>
  import('./components/StreamerModeView').then((m) => ({ default: m.StreamerModeView }))
);
import {
  buildDiagnosticLogFileName,
  buildStreamDiagnosticReport,
  createStreamLogEntry,
  type StreamLogEntry,
  type StreamLogLevel,
} from './utils/streamDiagnostics';
import type {
  AudioHardwareCapabilities,
  AudioInputDevice,
  AudioLimiterConfig,
  AudioMeterLevels,
  AudioOutputDevice,
  AudioQualityConfig,
  CaptureProfile,
  CaptureTelemetry,
  ChatAlertConfig,
  ConsoleGameProfile,
  FilterPresetId,
  DonationGoalConfig,
  FacecamConfig,
  FrameGenConfig,
  GalleryMediaItem,
  HotkeyActionId,
  HotkeyBindings,
  HotkeyPresetId,
  StudioSceneId,
  ImageAdjustmentConfig,
  MicInputConfig,
  NavTab,
  RecordingConfig,
  RecordingSession,
  ScreenShareDisplaySurface,
  ScreenShareState,
  StreamBroadcastConfig,
  StreamerAlertEvent,
  StreamerAlertType,
  StreamPlatformConfig,
  StreamPlatformId,
  StreamTargetDiagnostic,
  StudioEnhancementsConfig,
  StudioInspectorTab,
  StudioQuickActions,
  TextOverlay,
  VideoCropConfig,
  VideoFitMode,
} from './types/studio';
import {
  DEFAULT_AUDIO_CAPABILITIES,
  DEFAULT_AUDIO_LIMITER_CONFIG,
  DEFAULT_AUDIO_QUALITY_CONFIG,
  DEFAULT_CAPTURE_PROFILE,
  DEFAULT_CHAT_ALERT_CONFIG,
  DEFAULT_CONSOLE_PROFILES,
  DEFAULT_DONATION_GOAL,
  DEFAULT_FACECAM_CONFIG,
  DEFAULT_FRAME_GEN_CONFIG,
  DEFAULT_HOTKEY_BINDINGS,
  DEFAULT_IMAGE_CONFIG,
  DEFAULT_MIC_CONFIG,
  DEFAULT_OVERLAYS,
  DEFAULT_RECORDING_CONFIG,
  DEFAULT_STREAMER_ALERTS,
  DEFAULT_STREAM_BROADCAST_CONFIG,
  DEFAULT_STREAM_PLATFORMS,
  DEFAULT_STUDIO_ENHANCEMENTS,
  DEFAULT_VIDEO_CROP_CONFIG,
  FILTER_PRESETS,
  HOTKEY_PRESETS,
  IMAGE_PRESET_OPTIONS,
  INITIAL_AUDIO_METER_LEVELS,
} from './utils/defaultState';
import {
  buildRecordingFileName,
  buildTauriBroadcastPayload,
  calculateGoalProgress,
  computeLocalIngestBitrateBps,
  detectHdrCompatibility,
  estimateRecordingSizeMb,
  evaluateAudioCapturePlan,
  formatStreamerAlertText,
  isAppInStandby,
  isElgatoAudioDevice,
  isLoopbackAudioInput,
  isVirtualAudioCableDevice,
  matchHotkeyEvent,
  resolveSceneAudio,
  type SceneAudioState,
  normalizeAudioCapabilities,
  parseBroadcastResolution,
  pickBestStreamRecorderMimeType,
  resolveFilterPresetPatch,
  snapRefreshRateHz,
  upsertStreamerOverlayLayer,
  validateBroadcastTargets,
  validateRecordingConfig,
  migrateFrameGenConfig,
  migrateStudioEnhancements,
  type SignalInfo,
} from './utils/studioLogic';
import type {
  BackupCategoryId,
  CapiViewBackupFile,
  CapiViewSettingsSnapshot,
} from './utils/settingsBackup';

const STORAGE_KEYS = {
  overlays: 'pulsecast.overlays.v2',
  captureProfile: 'pulsecast.captureProfile.v1',
  recording: 'pulsecast.recording.v2',
  fitMode: 'pulsecast.fitMode.v2',
  audioOutput: 'pulsecast.audioOutput.v1',
  audioInput: 'pulsecast.audioInput.v1',
  micConfig: 'pulsecast.micConfig.v1',
  hdrEnabled: 'pulsecast.hdrEnabled.v1',
  imageConfig: 'pulsecast.imageConfig.v1',
  donationGoal: 'pulsecast.donationGoal.v1',
  chatAlertConfig: 'pulsecast.chatAlertConfig.v1',
  streamerAlerts: 'pulsecast.streamerAlerts.v1',
  streamPlatforms: 'pulsecast.streamPlatforms.v1',
  streamBroadcastConfig: 'pulsecast.streamBroadcast.v1',
  telemetrySidebar: 'pulsecast.telemetrySidebar.v1',
  perfOverlay: 'pulsecast.perfOverlay.v1',
  frameGen: 'pulsecast.frameGen.v1',
  translation: 'capiview.translation.v1',
  studioEnhancements: 'pulsecast.studioEnhancements.v1',
  audioQuality: 'capiview.audioQuality.v1',
  consoleProfiles: 'capiview.consoleProfiles.v1',
  activeConsoleProfileId: 'capiview.activeConsoleProfileId.v1',
  cropConfig: 'capiview.cropConfig.v1',
  facecamConfig: 'capiview.facecamConfig.v1',
  audioLimiter: 'capiview.audioLimiter.v1',
  hotkeyBindings: 'capiview.hotkeyBindings.v2',
  hdmiGain: 'capiview.hdmiGain.v1',
  lastBackupSavedAt: 'capiview.lastBackupSavedAt.v1',
};

function loadSaved<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function usePersistToStorage<T>(key: string, value: T) {
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignora erro de quota
    }
  }, [key, value]);
}

function ViewLoadingFallback() {
  return (
    <div className="flex-1 flex items-center justify-center bg-[#070A0F] text-xs font-mono text-zinc-500">
      Carregando módulo...
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('studio');

  const [overlays, setOverlays] = useState<TextOverlay[]>(() =>
    loadSaved(STORAGE_KEYS.overlays, DEFAULT_OVERLAYS)
  );
  const [captureProfile, setCaptureProfile] = useState<CaptureProfile>(() =>
    loadSaved(STORAGE_KEYS.captureProfile, DEFAULT_CAPTURE_PROFILE)
  );
  const [recordingConfig, setRecordingConfig] = useState<RecordingConfig>(() =>
    loadSaved(STORAGE_KEYS.recording, DEFAULT_RECORDING_CONFIG)
  );

  const [sessionSec, setSessionSec] = useState(0);
  const [appError, setAppError] = useState<string | null>(null);

  // Gravação Local & Sinal da Placa
  const [hasCaptureSignal, setHasCaptureSignal] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDurationSec, setRecordingDurationSec] = useState(0);
  const [recordingSessions, setRecordingSessions] = useState<RecordingSession[]>([]);
  const [hasDirectoryHandle, setHasDirectoryHandle] = useState(false);
  const directoryHandleRef = useRef<FileSystemDirectoryHandle | null>(null);

  // Mixer de Áudio, Entradas USB, Microfone & Saídas disponíveis
  // A captura só inicia após clicar em "Conectar Placa", mantendo o app silencioso ao abrir
  const [hdmiGain, setHdmiGain] = useState<number>(() =>
    loadSaved<number>(STORAGE_KEYS.hdmiGain, 90)
  );
  const [hdmiMuted, setHdmiMuted] = useState(false);
  const [activeScene, setActiveScene] = useState<StudioSceneId>('game');
  const sceneSavedAudioRef = useRef<SceneAudioState>({ hdmiMuted: false, micMuted: false });
  const [hdmiMonitor, setHdmiMonitor] = useState(true);
  const [audioInputs, setAudioInputs] = useState<AudioInputDevice[]>([]);
  const [selectedAudioInputId, setSelectedAudioInputId] = useState<string>(() => {
    const saved = loadSaved<string>(STORAGE_KEYS.audioInput, '');
    if (saved === 'default' || saved === 'communications') return '';
    return saved;
  });
  const [audioInputStatus, setAudioInputStatus] = useState<string | null>(null);
  const [micConfig, setMicConfig] = useState<MicInputConfig>(() =>
    loadSaved<MicInputConfig>(STORAGE_KEYS.micConfig, DEFAULT_MIC_CONFIG)
  );
  const [micStatus, setMicStatus] = useState<string | null>(null);
  const [audioOutputs, setAudioOutputs] = useState<AudioOutputDevice[]>([
    { deviceId: 'default', label: 'Padrão do Sistema', source: 'browser' },
  ]);
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState<string>(() =>
    loadSaved<string>(STORAGE_KEYS.audioOutput, 'default')
  );
  const [audioOutputStatus, setAudioOutputStatus] = useState<string | null>(null);
  const [isScanningOutputs, setIsScanningOutputs] = useState(false);
  const [audioQuality, setAudioQuality] = useState<AudioQualityConfig>(() => ({
    ...DEFAULT_AUDIO_QUALITY_CONFIG,
    ...loadSaved<Partial<AudioQualityConfig>>(STORAGE_KEYS.audioQuality, {}),
  }));
  const [audioCapabilities, setAudioCapabilities] = useState<AudioHardwareCapabilities>(
    DEFAULT_AUDIO_CAPABILITIES
  );

  // Modo Streamer: Metas de Doações & Alertas de Chat integrados às sobreposições
  const [donationGoal, setDonationGoal] = useState<DonationGoalConfig>(() =>
    loadSaved(STORAGE_KEYS.donationGoal, DEFAULT_DONATION_GOAL)
  );
  const [chatAlertConfig, setChatAlertConfig] = useState<ChatAlertConfig>(() =>
    loadSaved(STORAGE_KEYS.chatAlertConfig, DEFAULT_CHAT_ALERT_CONFIG)
  );
  const [streamerAlerts, setStreamerAlerts] = useState<StreamerAlertEvent[]>(() =>
    loadSaved(STORAGE_KEYS.streamerAlerts, DEFAULT_STREAMER_ALERTS)
  );
  const [activeBannerAlert, setActiveBannerAlert] = useState<{
    text: string;
    type: StreamerAlertType;
    expiresAtMs: number;
  } | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  // Transmissão Multi-Plataforma (Twitch, YouTube, Kick & TikTok)
  const [streamPlatforms, setStreamPlatforms] = useState<StreamPlatformConfig[]>(() => {
    const saved = loadSaved<StreamPlatformConfig[]>(STORAGE_KEYS.streamPlatforms, []);
    if (!Array.isArray(saved) || saved.length === 0) return DEFAULT_STREAM_PLATFORMS;
    return DEFAULT_STREAM_PLATFORMS.map((def) => {
      const match = saved.find((s) => s.id === def.id);
      return match ? { ...def, ...match } : def;
    });
  });
  const [streamBroadcastConfig, setStreamBroadcastConfig] = useState<StreamBroadcastConfig>(() =>
    loadSaved(STORAGE_KEYS.streamBroadcastConfig, DEFAULT_STREAM_BROADCAST_CONFIG)
  );
  const [isStreamingLive, setIsStreamingLive] = useState(false);
  const [streamDurationSec, setStreamDurationSec] = useState(0);
  const [isVerifyingTargets, setIsVerifyingTargets] = useState(false);
  const [targetDiagnostics, setTargetDiagnostics] = useState<
    Partial<Record<StreamPlatformId, StreamTargetDiagnostic>>
  >({});
  const [ffmpegAvailable, setFfmpegAvailable] = useState<boolean | null>(null);
  const ffmpegComponent = useFfmpegComponent();
  const [streamStatusMessage, setStreamStatusMessage] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [twitchChatConnected, setTwitchChatConnected] = useState(false);

  const broadcastStreamGetterRef = useRef<
    ((fps: number, targetWidth?: number, targetHeight?: number) => MediaStream | null) | null
  >(null);
  const broadcastDrawCountRef = useRef<number>(0);
  const liveSourceStreamRef = useRef<MediaStream | null>(null);
  const streamStatsTimerRef = useRef<number | null>(null);
  const streamWsRef = useRef<WebSocket | null>(null);
  const streamRecorderRef = useRef<MediaRecorder | null>(null);
  const liveEncoderRef = useRef<{ stop: () => void } | null>(null);
  const twitchIrcWsRef = useRef<WebSocket | null>(null);

  const isTauriEnv =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { __TAURI_INTERNALS__?: { invoke?: unknown } })
        .__TAURI_INTERNALS__?.invoke
    );

  // Overlays desativados por padrão, Taxa de Quadros do Monitor e HDR
  const [overlaysHidden, setOverlaysHidden] = useState(true);
  const [monitorFps, setMonitorFps] = useState(60);
  const [signalInfo, setSignalInfo] = useState<SignalInfo | null>(null);
  const [hdrSupport, setHdrSupport] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return detectHdrCompatibility(false, false);
    }
    return detectHdrCompatibility(
      window.matchMedia('(dynamic-range: high)').matches,
      window.matchMedia('(color-gamut: p3)').matches
    );
  });
  const [hdrEnabled, setHdrEnabled] = useState<boolean>(() =>
    loadSaved<boolean>(STORAGE_KEYS.hdrEnabled, false)
  );
  const [fitMode, setFitMode] = useState<VideoFitMode>(() =>
    loadSaved<VideoFitMode>(STORAGE_KEYS.fitMode, 'cover')
  );
  const [imageConfig, setImageConfig] = useState<ImageAdjustmentConfig>(() =>
    loadSaved<ImageAdjustmentConfig>(STORAGE_KEYS.imageConfig, DEFAULT_IMAGE_CONFIG)
  );
  const [telemetrySidebarOpen, setTelemetrySidebarOpen] = useState<boolean>(() =>
    loadSaved<boolean>(STORAGE_KEYS.telemetrySidebar, true)
  );
  const [perfOverlayVisible, setPerfOverlayVisible] = useState<boolean>(() =>
    loadSaved<boolean>(STORAGE_KEYS.perfOverlay, true)
  );
  const [availableUpdate, setAvailableUpdate] = useState<UpdateInfo | null>(null);
  const [liveStats, setLiveStats] = useState<LiveEncoderStats | null>(null);
  const liveSummaryRef = useRef(new LiveSessionSummary());
  const [frameGenConfig, setFrameGenConfig] = useState<FrameGenConfig>(() => ({
    ...DEFAULT_FRAME_GEN_CONFIG,
    ...migrateFrameGenConfig(loadSaved<Partial<FrameGenConfig>>(STORAGE_KEYS.frameGen, {})),
  }));
  // A tradução sempre começa desligada ao abrir o app (é um recurso pesado); as demais opções ficam salvas.
  const [translationConfig, setTranslationConfig] = useState<TranslationConfig>(() => ({
    ...sanitizeTranslationConfig(loadSaved<unknown>(STORAGE_KEYS.translation, {})),
    enabled: false,
  }));
  const [translationBoxes, setTranslationBoxes] = useState<TranslationBox[]>([]);
  const translationGrabberRef = useRef<TranslationFrameGrabber | null>(null);
  const translationStatus = useGameTranslation(
    translationConfig,
    translationGrabberRef,
    setTranslationBoxes
  );
  const handleUpdateTranslation = useCallback((patch: Partial<TranslationConfig>) => {
    setTranslationConfig((prev) => sanitizeTranslationConfig({ ...prev, ...patch }));
  }, []);
  const [studioEnhancements, setStudioEnhancements] = useState<StudioEnhancementsConfig>(() => ({
    ...DEFAULT_STUDIO_ENHANCEMENTS,
    ...migrateStudioEnhancements(loadSaved<Partial<StudioEnhancementsConfig>>(STORAGE_KEYS.studioEnhancements, {})),
  }));
  const [studioInspectorTab, setStudioInspectorTab] = useState<StudioInspectorTab>('framegen');

  // Perfis por Console / Jogo, Crop/Overscan, Facecam PiP, VU Meter/Limiter, Hotkeys & Galeria
  const [consoleProfiles, setConsoleProfiles] = useState<ConsoleGameProfile[]>(() => {
    const saved = loadSaved<ConsoleGameProfile[]>(STORAGE_KEYS.consoleProfiles, []);
    if (!Array.isArray(saved) || saved.length === 0) return DEFAULT_CONSOLE_PROFILES;
    return saved;
  });
  const [activeConsoleProfileId, setActiveConsoleProfileId] = useState<string | null>(() =>
    loadSaved<string | null>(STORAGE_KEYS.activeConsoleProfileId, DEFAULT_CONSOLE_PROFILES[0].id)
  );
  const [cropConfig, setCropConfig] = useState<VideoCropConfig>(() => ({
    ...DEFAULT_VIDEO_CROP_CONFIG,
    ...loadSaved<Partial<VideoCropConfig>>(STORAGE_KEYS.cropConfig, {}),
  }));
  const [facecamConfig, setFacecamConfig] = useState<FacecamConfig>(() => ({
    ...DEFAULT_FACECAM_CONFIG,
    ...loadSaved<Partial<FacecamConfig>>(STORAGE_KEYS.facecamConfig, {}),
  }));
  const [facecamStatus, setFacecamStatus] = useState<string | null>(null);
  const [detectedVideoDevices, setDetectedVideoDevices] = useState<
    Array<{ deviceId: string; label: string }>
  >([]);
  const [screenShareState, setScreenShareState] = useState<ScreenShareState>({
    active: false,
    displaySurface: 'window',
    includeAudio: true,
    sourceLabel: null,
    status: null,
  });
  const [audioLimiterConfig, setAudioLimiterConfig] = useState<AudioLimiterConfig>(() => ({
    ...DEFAULT_AUDIO_LIMITER_CONFIG,
    ...loadSaved<Partial<AudioLimiterConfig>>(STORAGE_KEYS.audioLimiter, {}),
  }));
  const [audioMeterLevels, setAudioMeterLevels] = useState<AudioMeterLevels>(
    INITIAL_AUDIO_METER_LEVELS
  );
  const [hotkeyBindings, setHotkeyBindings] = useState<HotkeyBindings>(() => ({
    ...DEFAULT_HOTKEY_BINDINGS,
    ...loadSaved<Partial<HotkeyBindings>>(STORAGE_KEYS.hotkeyBindings, {}),
  }));
  const [galleryItems, setGalleryItems] = useState<GalleryMediaItem[]>([]);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [lastBackupSavedAt, setLastBackupSavedAt] = useState<string | null>(() =>
    loadSaved<string | null>(STORAGE_KEYS.lastBackupSavedAt, null)
  );
  const [hotkeyNotice, setHotkeyNotice] = useState<string | null>(null);
  const studioActionsRef = useRef<StudioQuickActions | null>(null);
  const hotkeyNoticeTimerRef = useRef<number | null>(null);

  const showHotkeyNotice = useCallback((message: string) => {
    setHotkeyNotice(message);
    if (hotkeyNoticeTimerRef.current) {
      window.clearTimeout(hotkeyNoticeTimerRef.current);
    }
    hotkeyNoticeTimerRef.current = window.setTimeout(() => {
      setHotkeyNotice(null);
      hotkeyNoticeTimerRef.current = null;
    }, 2400);
  }, []);

  const SCENE_LABELS: Record<StudioSceneId, string> = {
    game: 'Jogo',
    chat: 'Só conversa (som do jogo mudo)',
    brb: 'Volto já (tudo mudo)',
  };
  const handleSelectScene = useCallback(
    (scene: StudioSceneId) => {
      if (scene === activeScene) return;
      if (activeScene === 'game') {
        sceneSavedAudioRef.current = { hdmiMuted, micMuted: micConfig.muted };
      }
      const audio = resolveSceneAudio(scene, sceneSavedAudioRef.current);
      setHdmiMuted(audio.hdmiMuted);
      setMicConfig((prev) => ({ ...prev, muted: audio.micMuted }));
      setActiveScene(scene);
      showHotkeyNotice(`Cena: ${SCENE_LABELS[scene]}`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeScene, hdmiMuted, micConfig.muted, showHotkeyNotice]
  );

  const handleApplyHotkeyPreset = useCallback(
    (presetId: HotkeyPresetId) => {
      const preset = HOTKEY_PRESETS.find((item) => item.id === presetId);
      if (!preset) return;
      setHotkeyBindings({ ...preset.bindings });
      showHotkeyNotice(`Perfil de atalhos aplicado: ${preset.name}`);
    },
    [showHotkeyNotice]
  );

  // Mede a taxa de atualização real do monitor (60 / 120 / 144 / 165Hz) via rAF
  // Repete a medição por alguns segundos e fica com a maior leitura: uma medição única
  // logo na abertura, com a máquina ocupada, dava 113 Hz num monitor de 165 Hz.
  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let startTs = 0;
    let bestHz = 0;
    let windows = 0;
    const sample = (ts: number) => {
      if (startTs === 0) {
        startTs = ts;
      } else {
        frames += 1;
      }
      if (frames < 24) {
        rafId = requestAnimationFrame(sample);
        return;
      }
      const elapsedSec = (ts - startTs) / 1000;
      if (elapsedSec > 0.05) {
        bestHz = Math.max(bestHz, frames / elapsedSec);
        setMonitorFps(snapRefreshRateHz(bestHz));
      }
      windows += 1;
      if (windows < 8) {
        frames = 0;
        startTs = 0;
        rafId = requestAnimationFrame(sample);
      }
    };
    rafId = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Monitora compatibilidade HDR do monitor em tempo real
  useEffect(() => {
    if (!window.matchMedia) return;
    const mqHigh = window.matchMedia('(dynamic-range: high)');
    const mqP3 = window.matchMedia('(color-gamut: p3)');
    const syncHdr = () => {
      const next = detectHdrCompatibility(mqHigh.matches, mqP3.matches);
      setHdrSupport(next);
      if (!next.supported) {
        setHdrEnabled(false);
      }
    };
    syncHdr();
    mqHigh.addEventListener?.('change', syncHdr);
    mqP3.addEventListener?.('change', syncHdr);
    return () => {
      mqHigh.removeEventListener?.('change', syncHdr);
      mqP3.removeEventListener?.('change', syncHdr);
    };
  }, []);

  // Contador discreto de tempo da sessão (evita re-renders a 1Hz quando em standby ocioso)
  const shouldTickSessionRef = useRef(false);
  useEffect(() => {
    shouldTickSessionRef.current =
      hasCaptureSignal ||
      isRecording ||
      isStreamingLive ||
      !overlaysHidden ||
      activeTab === 'overlays' ||
      activeTab === 'streamer';
  }, [hasCaptureSignal, isRecording, isStreamingLive, overlaysHidden, activeTab]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (!shouldTickSessionRef.current && !document.fullscreenElement) return;
      setSessionSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  usePersistToStorage(STORAGE_KEYS.overlays, overlays);
  usePersistToStorage(STORAGE_KEYS.captureProfile, captureProfile);
  usePersistToStorage(STORAGE_KEYS.recording, recordingConfig);
  usePersistToStorage(STORAGE_KEYS.fitMode, fitMode);
  usePersistToStorage(STORAGE_KEYS.audioOutput, selectedAudioOutputId);
  usePersistToStorage(STORAGE_KEYS.audioInput, selectedAudioInputId);
  usePersistToStorage(STORAGE_KEYS.micConfig, micConfig);
  usePersistToStorage(STORAGE_KEYS.consoleProfiles, consoleProfiles);
  usePersistToStorage(STORAGE_KEYS.activeConsoleProfileId, activeConsoleProfileId);
  usePersistToStorage(STORAGE_KEYS.cropConfig, cropConfig);
  usePersistToStorage(STORAGE_KEYS.facecamConfig, facecamConfig);
  usePersistToStorage(STORAGE_KEYS.audioLimiter, audioLimiterConfig);
  usePersistToStorage(STORAGE_KEYS.hotkeyBindings, hotkeyBindings);
  usePersistToStorage(STORAGE_KEYS.hdrEnabled, hdrEnabled);
  usePersistToStorage(STORAGE_KEYS.imageConfig, imageConfig);
  usePersistToStorage(STORAGE_KEYS.audioQuality, audioQuality);
  usePersistToStorage(STORAGE_KEYS.donationGoal, donationGoal);
  usePersistToStorage(STORAGE_KEYS.chatAlertConfig, chatAlertConfig);
  usePersistToStorage(STORAGE_KEYS.streamerAlerts, streamerAlerts);
  usePersistToStorage(STORAGE_KEYS.streamPlatforms, streamPlatforms);
  usePersistToStorage(STORAGE_KEYS.streamBroadcastConfig, streamBroadcastConfig);
  usePersistToStorage(STORAGE_KEYS.telemetrySidebar, telemetrySidebarOpen);
  usePersistToStorage(STORAGE_KEYS.perfOverlay, perfOverlayVisible);
  usePersistToStorage(STORAGE_KEYS.frameGen, frameGenConfig);
  usePersistToStorage(STORAGE_KEYS.translation, translationConfig);
  usePersistToStorage(STORAGE_KEYS.studioEnhancements, studioEnhancements);
  usePersistToStorage(STORAGE_KEYS.hdmiGain, hdmiGain);

  useEffect(() => {
    fetch('/api/stream/capabilities')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.ffmpegAvailable === 'boolean') {
          setFfmpegAvailable(data.ffmpegAvailable);
        }
      })
      .catch(() => {
        setFfmpegAvailable(false);
      });
  }, []);

  useEffect(() => {
    if (!isStreamingLive) return;
    const timer = window.setInterval(() => {
      setStreamDurationSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isStreamingLive]);

  useEffect(() => {
    return () => {
      if (streamRecorderRef.current && streamRecorderRef.current.state !== 'inactive') {
        streamRecorderRef.current.stop();
      }
      if (streamWsRef.current) {
        streamWsRef.current.close();
      }
      if (twitchIrcWsRef.current) {
        twitchIrcWsRef.current.close();
      }
    };
  }, []);

  const scanAudioDevices = useCallback(async (unlockLabels = false) => {
    setIsScanningOutputs(true);
    try {
      const collectedOutputs: AudioOutputDevice[] = [];
      const collectedInputs: AudioInputDevice[] = [];
      let usedPermissionUnlock = false;

      if (navigator.mediaDevices?.enumerateDevices) {
        let list = await navigator.mediaDevices.enumerateDevices();
        let outputs = list.filter((d) => d.kind === 'audiooutput');
        let inputs = list.filter((d) => d.kind === 'audioinput');

        if (
          unlockLabels &&
          (outputs.some((d) => !d.label) || inputs.some((d) => !d.label)) &&
          navigator.mediaDevices.getUserMedia
        ) {
          try {
            const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            tempStream.getTracks().forEach((t) => t.stop());
            usedPermissionUnlock = true;
            list = await navigator.mediaDevices.enumerateDevices();
            outputs = list.filter((d) => d.kind === 'audiooutput');
            inputs = list.filter((d) => d.kind === 'audioinput');
          } catch {
            // Prossegue com rótulos disponíveis
          }
        }

        inputs.forEach((d, idx) => {
          const cleanLabel =
            d.label ||
            (d.deviceId === 'default'
              ? 'Entrada Padrão do Sistema'
              : `Entrada de Áudio ${idx + 1}`);
          collectedInputs.push({
            deviceId: d.deviceId || `input-${idx}`,
            label: cleanLabel,
            isElgato: isElgatoAudioDevice(cleanLabel),
          });
        });

        outputs.forEach((d, idx) => {
          const cleanLabel =
            d.label ||
            (d.deviceId === 'default'
              ? 'Padrão do Sistema'
              : `Dispositivo de Saída ${idx + 1}`);
          collectedOutputs.push({
            deviceId: d.deviceId || `output-${idx}`,
            label: cleanLabel,
            source: 'browser',
            isVirtualCable: isVirtualAudioCableDevice(cleanLabel),
          });
        });
      }

      const tauriInternals = (
        window as unknown as {
          __TAURI_INTERNALS__?: { invoke?: <T>(cmd: string) => Promise<T> };
        }
      ).__TAURI_INTERNALS__;
      if (tauriInternals?.invoke) {
        try {
          const inv = await tauriInternals.invoke<{
            audio_devices?: Array<{
              name: string;
              is_elgato_uac: boolean;
              sample_rate_hz: number;
              max_channels?: number;
              max_sample_rate_hz?: number;
            }>;
            audio_output_devices?: Array<{
              name: string;
              is_default: boolean;
              sample_rate_hz: number;
            }>;
          }>('list_capture_devices');

          const nativeAudioInputs = inv?.audio_devices ?? [];
          if (nativeAudioInputs.length > 0) {
            const preferredNative =
              nativeAudioInputs.find((d) => d.is_elgato_uac) ?? nativeAudioInputs[0];
            setAudioCapabilities(
              normalizeAudioCapabilities({
                deviceLabel: preferredNative.name,
                maxChannels: preferredNative.max_channels ?? 2,
                activeChannels: preferredNative.max_channels ?? 2,
                maxSampleRateHz:
                  preferredNative.max_sample_rate_hz ?? preferredNative.sample_rate_hz,
                activeSampleRateHz: preferredNative.sample_rate_hz,
                maxSampleSizeBits: 24,
                source: 'tauri',
              })
            );
          }

          for (const dev of inv?.audio_output_devices ?? []) {
            const exists = collectedOutputs.some(
              (c) => c.label.toLowerCase() === dev.name.toLowerCase()
            );
            if (!exists) {
              collectedOutputs.push({
                deviceId: `tauri:${dev.name}`,
                label: `${dev.name}${dev.is_default ? ' (Padrão)' : ''}`,
                source: 'tauri',
                isVirtualCable: isVirtualAudioCableDevice(dev.name),
              });
            }
          }
        } catch {
          // Ignora caso comando nativo não esteja disponível
        }
      }

      setAudioInputs(collectedInputs);
      if (collectedInputs.length > 0) {
        const elgatoInput = collectedInputs.find((d) => d.isElgato);
        setSelectedAudioInputId((prev) => {
          if (prev) {
            const matchedPrev = collectedInputs.find((d) => d.deviceId === prev);
            if (
              matchedPrev &&
              !isLoopbackAudioInput(matchedPrev.label, matchedPrev.deviceId)
            ) {
              return prev;
            }
          }
          // Seleciona automaticamente apenas placa de captura real — nunca o dispositivo padrão/Mixagem do PC
          return elgatoInput?.deviceId ?? '';
        });
      }

      if (collectedOutputs.length === 0) {
        collectedOutputs.push({
          deviceId: 'default',
          label: 'Padrão do Sistema',
          source: 'browser',
          isVirtualCable: false,
        });
        setAudioOutputStatus('Usando saída padrão do sistema');
      } else {
        const namedCount = collectedOutputs.filter(
          (d) => !d.label.startsWith('Dispositivo de Saída')
        ).length;
        setAudioOutputStatus(
          usedPermissionUnlock || namedCount === collectedOutputs.length
            ? `${collectedOutputs.length} saída(s) · ${collectedInputs.length} entrada(s)`
            : `${collectedOutputs.length} saída(s) · Clique em Verificar para liberar nomes`
        );
      }

      setAudioOutputs(collectedOutputs);
      setSelectedAudioOutputId((prev) =>
        collectedOutputs.some((d) => d.deviceId === prev)
          ? prev
          : collectedOutputs.find((d) => d.deviceId === 'default')?.deviceId ??
            collectedOutputs[0].deviceId
      );
    } catch {
      setAudioOutputStatus('Não foi possível verificar saídas de áudio.');
    } finally {
      setIsScanningOutputs(false);
    }
  }, []);


  useEffect(() => {
    scanAudioDevices(false);
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const onDeviceChange = () => {
      scanAudioDevices(false);
    };
    md.addEventListener('devicechange', onDeviceChange);
    return () => md.removeEventListener('devicechange', onDeviceChange);
  }, [scanAudioDevices]);

  // Contador de duração da gravação local
  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setRecordingDurationSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  // Automático = o FPS que a própria placa entrega (60 se ela ainda não informou), não o do monitor.
  const effectiveFps =
    captureProfile.fps === 'auto' ? (signalInfo?.fps ?? 60) : captureProfile.fps;

  const { metrics: perfMetrics, cpuHistory } = useSystemPerformance(
    activeTab === 'studio' || !overlaysHidden,
    effectiveFps,
    monitorFps
  );

  const goalProgress = useMemo(() => calculateGoalProgress(donationGoal), [donationGoal]);
  const latestAlertText = useMemo(
    () =>
      streamerAlerts[0]
        ? formatStreamerAlertText(streamerAlerts[0])
        : 'Aguardando alertas do chat',
    [streamerAlerts]
  );

  const telemetry: CaptureTelemetry = useMemo(
    () => ({
      uptimeSec: sessionSec,
      fps: effectiveFps,
      bitrateKbps: recordingConfig.bitrateKbps,
      cpuPercent: perfMetrics.cpuPercent,
      memoryPercent: perfMetrics.memoryPercent,
      goalSummary: goalProgress.summary,
      goalPercent: goalProgress.percentLabel,
      goalCurrentBrl: goalProgress.currentLabel,
      goalTargetBrl: goalProgress.targetLabel,
      latestAlertText,
    }),
    [
      sessionSec,
      effectiveFps,
      recordingConfig.bitrateKbps,
      perfMetrics.cpuPercent,
      perfMetrics.memoryPercent,
      goalProgress,
      latestAlertText,
    ]
  );

  const playAlertChime = useCallback(async (sinkId: string) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx() as AudioContext & {
        setSinkId?: (id: string) => Promise<void>;
      };
      if (
        sinkId &&
        sinkId !== 'default' &&
        !sinkId.startsWith('tauri:') &&
        typeof ctx.setSinkId === 'function'
      ) {
        await ctx.setSinkId(sinkId).catch(() => undefined);
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.setValueAtTime(880, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
      window.setTimeout(() => ctx.close().catch(() => undefined), 600);
    } catch {
      // Ignora erro caso navegador bloqueie áudio sem interação
    }
  }, []);

  const showAlertOnCanvasAndAudio = useCallback(
    (event: StreamerAlertEvent) => {
      if (!chatAlertConfig.enabled) return;
      if (
        event.type === 'donation' &&
        (event.amountBrl ?? 0) < chatAlertConfig.minDonationBrl
      ) {
        return;
      }

      if (chatAlertConfig.showInCanvas) {
        const text = formatStreamerAlertText(event);
        const expiresAtMs = Date.now() + chatAlertConfig.durationSec * 1000;
        setActiveBannerAlert({ text, type: event.type, expiresAtMs });
        if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = window.setTimeout(() => {
          setActiveBannerAlert(null);
        }, chatAlertConfig.durationSec * 1000);
      }

      if (chatAlertConfig.soundAlert) {
        playAlertChime(selectedAudioOutputId);
      }
    },
    [chatAlertConfig, playAlertChime, selectedAudioOutputId]
  );

  const handleTriggerAlert = useCallback(
    (payload: Omit<StreamerAlertEvent, 'id' | 'createdAtMs'>) => {
      const event: StreamerAlertEvent = {
        ...payload,
        id: `alert-${Date.now()}-${Math.round(Math.random() * 1000)}`,
        createdAtMs: Date.now(),
      };
      setStreamerAlerts((prev) => [event, ...prev].slice(0, 30));
      if (event.type === 'donation' && donationGoal.enabled && (event.amountBrl ?? 0) > 0) {
        setDonationGoal((prev) => ({
          ...prev,
          currentBrl: Number((prev.currentBrl + (event.amountBrl ?? 0)).toFixed(2)),
        }));
      }
      showAlertOnCanvasAndAudio(event);
    },
    [donationGoal.enabled, showAlertOnCanvasAndAudio]
  );

  const handleToggleStreamerOverlayLayer = useCallback(
    (layerId: 'ov-donation-goal' | 'ov-chat-alert', defaultLayer: TextOverlay) => {
      setOverlays((prev) => {
        const current = prev.find((ov) => ov.id === layerId);
        if (current) {
          return prev.map((ov) =>
            ov.id === layerId ? { ...ov, visible: !ov.visible } : ov
          );
        }
        return upsertStreamerOverlayLayer(prev, { ...defaultLayer, visible: true });
      });
    },
    []
  );

  const handleActivateStreamPreset = useCallback(() => {
    setOverlaysHidden(false);
    setOverlays((prev) => {
      let next = upsertStreamerOverlayLayer(prev, {
        ...(prev.find((o) => o.id === 'ov-donation-goal') ??
          DEFAULT_OVERLAYS.find((o) => o.id === 'ov-donation-goal')!),
        visible: true,
      });
      next = upsertStreamerOverlayLayer(next, {
        ...(next.find((o) => o.id === 'ov-chat-alert') ??
          DEFAULT_OVERLAYS.find((o) => o.id === 'ov-chat-alert')!),
        visible: true,
      });
      return next;
    });
  }, []);

  const handleUpdatePlatform = useCallback(
    (id: StreamPlatformId, patch: Partial<StreamPlatformConfig>) => {
      setStreamError(null);
      setStreamPlatforms((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
      );
      if (patch.rtmpUrl !== undefined) {
        setTargetDiagnostics((prev) => {
          const copy = { ...prev };
          delete copy[id];
          return copy;
        });
      }
    },
    []
  );

  const handleVerifyStreamTargets = useCallback(async () => {
    setStreamError(null);
    setStreamStatusMessage(null);
    const enabled = streamPlatforms.filter((p) => p.enabled);
    if (enabled.length === 0) {
      setStreamError(
        'Ative pelo menos uma plataforma (Twitch, YouTube, Kick ou TikTok) para verificar servidor e chave.'
      );
      return;
    }

    const check = validateBroadcastTargets(streamPlatforms, streamBroadcastConfig);
    if (!check.valid) {
      setStreamError(check.error ?? 'Credenciais ou URL RTMP incompletas.');
      return;
    }

    setIsVerifyingTargets(true);
    try {
      const targetList = enabled.map((t) => ({ id: t.id, rtmpUrl: t.rtmpUrl.trim() }));
      const tauriInvoke = (
        window as unknown as {
          __TAURI_INTERNALS__?: {
            invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
          };
        }
      ).__TAURI_INTERNALS__?.invoke;

      let diagnostics: StreamTargetDiagnostic[] = [];

      if (tauriInvoke) {
        diagnostics = await tauriInvoke<StreamTargetDiagnostic[]>(
          'verify_stream_targets',
          { targets: targetList }
        );
      } else {
        const res = await fetch('/api/stream/verify-targets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targets: targetList }),
        });
        if (!res.ok) throw new Error('Falha HTTP');
        const data = (await res.json()) as { results?: StreamTargetDiagnostic[] };
        diagnostics = data.results ?? [];
      }

      const map: Partial<Record<StreamPlatformId, StreamTargetDiagnostic>> = {};
      for (const item of diagnostics) {
        map[item.id] = item;
      }
      setTargetDiagnostics(map);
      const allOk = diagnostics.length > 0 && diagnostics.every((r) => r.reachable);
      if (allOk) {
        setStreamStatusMessage(
          `Chaves preenchidas e ${enabled.length} servidor(es) RTMP/RTMPS respondendo normalmente.`
        );
      } else {
        const firstDetail = diagnostics.find((r) => !r.reachable)?.detail;
        setStreamError(
          firstDetail ||
            'Uma ou mais URLs RTMP não responderam ao teste de conexão. Confira a URL do servidor ou firewall.'
        );
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err ?? '');
      if (detail.toLowerCase().includes('verify_stream_targets')) {
        setStreamError(
          'Esta versão do executável Desktop ainda não tem o verificador RTMP nativo. Recompile ou atualize o app Desktop para habilitar o teste.'
        );
      } else {
        setStreamError(
          detail
            ? `Não foi possível consultar os servidores RTMP: ${detail}`
            : 'Não foi possível consultar os servidores RTMP no momento.'
        );
      }
    } finally {
      setIsVerifyingTargets(false);
    }
  }, [streamPlatforms, streamBroadcastConfig]);

  const stopLiveWebRelay = useCallback(() => {
    const summaryLine = liveSummaryRef.current.describe();
    if (summaryLine) appendStreamLog('INFO', 'stats', summaryLine);
    liveSummaryRef.current = new LiveSessionSummary();
    setLiveStats(null);
    if (streamStatsTimerRef.current !== null) {
      window.clearInterval(streamStatsTimerRef.current);
      streamStatsTimerRef.current = null;
    }
    if (streamRecorderRef.current && streamRecorderRef.current.state !== 'inactive') {
      try {
        streamRecorderRef.current.ondataavailable = null;
        streamRecorderRef.current.onerror = null;
        streamRecorderRef.current.stop();
      } catch {
        // ignore
      }
      streamRecorderRef.current = null;
    }
    liveEncoderRef.current?.stop();
    liveEncoderRef.current = null;
    if (liveSourceStreamRef.current) {
      (liveSourceStreamRef.current as BroadcastStream).releaseBroadcast?.();
      try {
        // Encerra apenas a faixa de vídeo sintética do canvas (nunca encerra áudio compartilhado da placa/tela)
        liveSourceStreamRef.current.getVideoTracks().forEach((track) => track.stop());
      } catch {
        // ignore
      }
      liveSourceStreamRef.current = null;
    }
    if (streamWsRef.current) {
      try {
        streamWsRef.current.onopen = null;
        streamWsRef.current.onmessage = null;
        streamWsRef.current.onerror = null;
        if (streamWsRef.current.readyState === WebSocket.OPEN) {
          streamWsRef.current.send(JSON.stringify({ action: 'stop' }));
        }
        streamWsRef.current.onmessage = null;
        streamWsRef.current.onerror = null;
        streamWsRef.current.close();
      } catch {
        // ignore
      }
      streamWsRef.current = null;
    }
  }, []);

  const streamLogEntriesRef = useRef<StreamLogEntry[]>([]);
  const appendStreamLog = useCallback(
    (level: StreamLogLevel, source: string, message: string) => {
      const next = [...streamLogEntriesRef.current, createStreamLogEntry(level, source, message)];
      streamLogEntriesRef.current = next.length > 150 ? next.slice(next.length - 150) : next;
    },
    []
  );

  const buildFullStreamDiagnosticText = useCallback(async (): Promise<string> => {
    const tauriInvoke = (
      window as unknown as {
        __TAURI_INTERNALS__?: {
          invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
        };
      }
    ).__TAURI_INTERNALS__?.invoke;

    let nativeBackendLog: string | null = null;
    if (tauriInvoke) {
      try {
        nativeBackendLog = await tauriInvoke<string>('get_stream_diagnostics_log');
      } catch (err) {
        nativeBackendLog = `(não foi possível ler log nativo: ${
          err instanceof Error ? err.message : String(err)
        })`;
      }
    }

    return buildStreamDiagnosticReport({
      isTauriEnv,
      ffmpegAvailable,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      screenInfo:
        typeof window !== 'undefined'
          ? `${window.innerWidth}x${window.innerHeight} (screen ${window.screen?.width ?? 0}x${window.screen?.height ?? 0} @ ${window.devicePixelRatio || 1}x)`
          : undefined,
      hasCaptureSignal,
      screenShareActive: screenShareState.active,
      facecamEnabled: facecamConfig.enabled,
      isStreamingLive,
      streamError,
      streamStatusMessage,
      captureProfile,
      audioQuality,
      broadcastConfig: streamBroadcastConfig,
      platforms: streamPlatforms,
      targetDiagnostics,
      frontendLogs: streamLogEntriesRef.current,
      nativeBackendLog,
    });
  }, [
    isTauriEnv,
    ffmpegAvailable,
    hasCaptureSignal,
    screenShareState.active,
    facecamConfig.enabled,
    isStreamingLive,
    streamError,
    streamStatusMessage,
    captureProfile,
    audioQuality,
    streamBroadcastConfig,
    streamPlatforms,
    targetDiagnostics,
  ]);

  const handleExportStreamLog = useCallback(async () => {
    const report = await buildFullStreamDiagnosticText();
    const filename = buildDiagnosticLogFileName();
    const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setStreamStatusMessage(`Log de diagnóstico exportado (${filename}). Chaves foram mascaradas.`);
  }, [buildFullStreamDiagnosticText]);

  const handleCopyStreamLog = useCallback(async (): Promise<boolean> => {
    const report = await buildFullStreamDiagnosticText();
    try {
      await navigator.clipboard.writeText(report);
      return true;
    } catch {
      return false;
    }
  }, [buildFullStreamDiagnosticText]);

  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const autoReconnectingRef = useRef(false);
  const liveStartedAtRef = useRef(0);
  const toggleLiveRef = useRef<() => Promise<void>>(async () => undefined);

  /** Falha de rede/FFmpeg durante a live: encerra e tenta reconectar sozinho (backoff, até 5 vezes). */
  const failLiveStream = useCallback(
    (message: string) => {
      const invoke = (
        window as unknown as {
          __TAURI_INTERNALS__?: { invoke?: (cmd: string) => Promise<unknown> };
        }
      ).__TAURI_INTERNALS__?.invoke;
      stopLiveWebRelay();
      void invoke?.('stop_multistream')?.catch(() => undefined);
      setIsStreamingLive(false);

      const ranSeconds = (performance.now() - liveStartedAtRef.current) / 1000;
      if (ranSeconds > 60) reconnectAttemptRef.current = 0;
      reconnectAttemptRef.current += 1;
      const delay = nextReconnectDelayMs(reconnectAttemptRef.current);
      if (delay === null) {
        reconnectAttemptRef.current = 0;
        appendStreamLog('ERROR', 'reconnect', `Reconexão desistiu após várias tentativas: ${message}`);
        setStreamStatusMessage(null);
        setStreamError(message);
        return;
      }
      appendStreamLog(
        'WARN',
        'reconnect',
        `Falha (${message}). Tentativa ${reconnectAttemptRef.current} em ${Math.round(delay / 1000)}s.`
      );
      setStreamError(null);
      setStreamStatusMessage(
        `Conexão perdida: reconectando (tentativa ${reconnectAttemptRef.current}) em ${Math.round(delay / 1000)}s… Clique em Parar para cancelar.`
      );
      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        autoReconnectingRef.current = true;
        void toggleLiveRef.current();
      }, delay);
    },
    [stopLiveWebRelay, appendStreamLog]
  );

  const handleToggleLiveStream = useCallback(async () => {
    const isAutoReconnect = autoReconnectingRef.current;
    autoReconnectingRef.current = false;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
      reconnectAttemptRef.current = 0;
      setStreamStatusMessage('Reconexão cancelada.');
      return;
    }
    if (!isAutoReconnect) reconnectAttemptRef.current = 0;
    liveStartedAtRef.current = performance.now();
    setStreamError(null);
    setStreamStatusMessage(null);

    const tauriInvoke = (
      window as unknown as {
        __TAURI_INTERNALS__?: {
          invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
        };
      }
    ).__TAURI_INTERNALS__?.invoke;

    if (isStreamingLive) {
      stopLiveWebRelay();
      if (tauriInvoke) {
        await tauriInvoke('stop_multistream').catch(() => undefined);
      }
      setIsStreamingLive(false);
      setStreamStatusMessage('Transmissão encerrada.');
      return;
    }

    const validation = validateBroadcastTargets(streamPlatforms, streamBroadcastConfig);
    if (!validation.valid) {
      setStreamError(validation.error ?? 'Configuração de live inválida.');
      return;
    }

    const readyNames = validation.readyPlatforms.map((p) => p.name).join(', ');

    if (tauriInvoke) {
      const targetDims = parseBroadcastResolution(streamBroadcastConfig.resolution);
      const sourceStream = broadcastStreamGetterRef.current?.(
        streamBroadcastConfig.fps,
        targetDims.width,
        targetDims.height
      );
      if (!sourceStream) {
        appendStreamLog('ERROR', 'canvas', 'Canvas indisponível ao iniciar transmissão nativa.');
        setStreamError('Canvas de captura indisponível para iniciar a transmissão.');
        return;
      }
      liveSourceStreamRef.current = sourceStream;
      const { broadcastCanvas, renderBroadcastFrame } = sourceStream as BroadcastStream;
      const hasAudio = sourceStream.getAudioTracks().length > 0;
      appendStreamLog(
        'INFO',
        'live',
        `Iniciando transmissão nativa para [${readyNames}] (videoTracks=${sourceStream.getVideoTracks().length}, audioTracks=${sourceStream.getAudioTracks().length}, canvas=${targetDims.width}x${targetDims.height}, fps=${streamBroadcastConfig.fps}, bitrate=${streamBroadcastConfig.bitrateKbps}kbps, audio=${streamBroadcastConfig.audioBitrateKbps}kbps).`
      );

      try {
        const payload = buildTauriBroadcastPayload({
          platforms: streamPlatforms,
          broadcastConfig: streamBroadcastConfig,
          recordingConfig,
          audioDelayMs: captureProfile.audioDelayMs,
          hasAudio,
        });
        // Caminho preferido: GPU codifica uma única vez e o FFmpeg só repassa ao RTMP
        const encoderSettings = {
          width: targetDims.width,
          height: targetDims.height,
          fps: streamBroadcastConfig.fps,
          videoBitrateKbps: streamBroadcastConfig.bitrateKbps,
          audioBitrateKbps: streamBroadcastConfig.audioBitrateKbps,
        };
        const probe =
          streamBroadcastConfig.encoder === 'libx264'
            ? { reason: 'encoder CPU (libx264) selecionado' }
            : isAv1Encoder(streamBroadcastConfig.encoder)
            ? { reason: 'AV1 é codificado pelo FFmpeg' }
            : !broadcastCanvas
            ? { reason: 'canvas dedicado indisponível' }
            : await probeLiveEncoder(encoderSettings);
        const directConfigs = 'configs' in probe ? probe.configs : null;
        appendStreamLog(
          directConfigs ? 'INFO' : 'WARN',
          'encoder',
          directConfigs
            ? `Pipeline direto ativo (WebCodecs ${directConfigs.video.codec}, GPU, ${directConfigs.video.bitrateMode}).`
            : `Pipeline direto indisponível (${'reason' in probe ? probe.reason : ''}); usando modo compatibilidade.`
        );
        const status = await tauriInvoke<{
          active?: boolean;
          encoder?: string;
          ingest_ws_url?: string;
          ingestWsUrl?: string;
        }>('start_multistream', {
          config: { ...payload, ingest_format: directConfigs ? 'flv' : 'webm' },
        });

        const ingestWsUrl = status?.ingest_ws_url ?? status?.ingestWsUrl;
        const activeEncoder = status?.encoder || streamBroadcastConfig.encoder;
        const fallbackWarning = describeEncoderFallback(streamBroadcastConfig.encoder, status?.encoder);
        if (fallbackWarning) {
          appendStreamLog('WARN', 'encoder', fallbackWarning);
          setStreamStatusMessage(fallbackWarning);
        }
        appendStreamLog(
          'INFO',
          'tauri',
          `start_multistream OK (encoder=${activeEncoder}, ws=${ingestWsUrl ? 'ativo' : 'ausente'}).`
        );

        if (ingestWsUrl) {
          const ws = new WebSocket(ingestWsUrl);
          streamWsRef.current = ws;

          const startDirectEncoder = () => {
            if (liveEncoderRef.current || !directConfigs || !broadcastCanvas) return;
            const abort = (message: string) => {
              appendStreamLog('ERROR', 'encoder', message);
              stopLiveWebRelay();
              void tauriInvoke('stop_multistream').catch(() => undefined);
              setIsStreamingLive(false);
              setStreamStatusMessage(null);
              setStreamError(message);
            };
            let lastKbps = encoderSettings.videoBitrateKbps;
            try {
              liveEncoderRef.current = startLiveEncoder({
                canvas: broadcastCanvas,
                renderFrame: renderBroadcastFrame,
                audioTrack: sourceStream.getAudioTracks()[0],
                configs: directConfigs,
                settings: encoderSettings,
                socket: ws,
                onFatal: abort,
                onStats: (s) => {
                  liveSummaryRef.current.add(s);
                  setLiveStats(s);
                  appendStreamLog(
                    s.backlogSeconds > 1 ? 'WARN' : 'INFO',
                    'stats',
                    `video=${s.videoFps}fps | bitrate=${s.bitrateKbps}/${s.targetKbps}kbps | enviado=${s.sentKbps}kbps | fila=${s.queuedKb}KB (${s.backlogSeconds.toFixed(1)}s) | descartados=${s.droppedFrames}`
                  );
                  if (s.bitrateKbps !== lastKbps) {
                    lastKbps = s.bitrateKbps;
                    setStreamStatusMessage(
                      s.bitrateKbps < s.targetKbps
                        ? `Upload insuficiente: bitrate reduzido automaticamente para ${s.bitrateKbps} kbps.`
                        : `Conexão recuperada: bitrate de volta a ${s.bitrateKbps} kbps.`
                    );
                  }
                },
              });
            } catch (err) {
              abort(`Falha ao iniciar encoder: ${err instanceof Error ? err.message : String(err)}`);
            }
          };

          const startNativeRecorder = () => {
            if (streamRecorderRef.current) return;
            const mime = pickBestStreamRecorderMimeType(hasAudio);
            const localIngestBps = computeLocalIngestBitrateBps(streamBroadcastConfig.bitrateKbps);
            const recorderOptions: MediaRecorderOptions = {
              videoBitsPerSecond: localIngestBps,
            };
            if (
              mime &&
              typeof MediaRecorder !== 'undefined' &&
              typeof MediaRecorder.isTypeSupported === 'function' &&
              MediaRecorder.isTypeSupported(mime)
            ) {
              recorderOptions.mimeType = mime;
            }
            let sentFirstChunk = false;
            let intervalChunks = 0;
            let intervalBytes = 0;
            let lastDrawCount = broadcastDrawCountRef.current;
            let lastStatsTs = performance.now();
            let recorder: MediaRecorder;
            try {
              recorder = new MediaRecorder(sourceStream, recorderOptions);
            } catch {
              recorder = new MediaRecorder(sourceStream);
            }
            appendStreamLog(
              'INFO',
              'recorder',
              `MediaRecorder iniciado (mime=${recorder.mimeType || recorderOptions.mimeType || 'padrão'}, canvas=${targetDims.width}x${targetDims.height}, ingest=${Math.round(localIngestBps / 1000)}kbps, timeslice=200ms).`
            );
            recorder.ondataavailable = (chunkEvt) => {
              if (chunkEvt.data.size > 0 && ws.readyState === WebSocket.OPEN) {
                if (!sentFirstChunk) {
                  appendStreamLog(
                    'INFO',
                    'recorder',
                    `Primeiro bloco WebM enviado (${chunkEvt.data.size} bytes).`
                  );
                }
                sentFirstChunk = true;
                intervalChunks += 1;
                intervalBytes += chunkEvt.data.size;
                ws.send(chunkEvt.data);
              }
            };
            recorder.onerror = () => {
              appendStreamLog('ERROR', 'recorder', 'Erro no MediaRecorder ao capturar quadros do canvas.');
              stopLiveWebRelay();
              void tauriInvoke('stop_multistream').catch(() => undefined);
              setIsStreamingLive(false);
              setStreamStatusMessage(null);
              setStreamError('Erro ao capturar quadros do canvas para transmissão nativa.');
            };
            recorder.start(200);
            streamRecorderRef.current = recorder;

            if (streamStatsTimerRef.current !== null) {
              window.clearInterval(streamStatsTimerRef.current);
            }
            streamStatsTimerRef.current = window.setInterval(() => {
              const now = performance.now();
              const elapsedSec = Math.max(0.5, (now - lastStatsTs) / 1000);
              const curDraws = broadcastDrawCountRef.current;
              const canvasFps = Math.round((curDraws - lastDrawCount) / elapsedSec);
              const chunksPerSec = (intervalChunks / elapsedSec).toFixed(1);
              const ingestKbps = Math.round((intervalBytes * 8) / 1000 / elapsedSec);
              const queuedKb = Math.round(ws.bufferedAmount / 1024);
              appendStreamLog(
                queuedKb > 4096 ? 'WARN' : 'INFO',
                'stats',
                `canvas=${canvasFps}fps | ws=${chunksPerSec} blocos/s | ingest=${ingestKbps}kbps | fila=${queuedKb}KB | res=${targetDims.width}x${targetDims.height}`
              );
              lastDrawCount = curDraws;
              lastStatsTs = now;
              intervalChunks = 0;
              intervalBytes = 0;
            }, 5000);
          };

          ws.onopen = () => {
            appendStreamLog('INFO', 'ws', 'Conexão WebSocket local aberta com motor FFmpeg.');
            // O encoder direto só começa no "ready", para não nascer com fila acumulada
            if (!directConfigs) startNativeRecorder();
          };

          ws.onmessage = (evt) => {
            try {
              const msg = JSON.parse(evt.data);
              if (msg.type === 'ready') {
                appendStreamLog('INFO', 'ws', 'Motor FFmpeg confirmou canal TCP pronto (ready).');
                if (directConfigs) startDirectEncoder();
                else startNativeRecorder();
              } else if (msg.type === 'error') {
                const errMsg = msg.message || 'Falha durante a transmissão nativa FFmpeg.';
                appendStreamLog('ERROR', 'ffmpeg', errMsg);
                failLiveStream(errMsg);
              } else if (msg.type === 'ended') {
                appendStreamLog('WARN', 'ffmpeg', 'Transmissão encerrada pelo motor FFmpeg (ended).');
                failLiveStream('O motor FFmpeg encerrou a transmissão.');
              }
            } catch {
              // ignore non-JSON frames
            }
          };

          ws.onerror = () => {
            appendStreamLog('ERROR', 'ws', 'Erro na conexão WebSocket local com o motor FFmpeg.');
            failLiveStream('Falha ao conectar no canal local de vídeo do motor FFmpeg.');
          };
        }

        setStreamDurationSec(0);
        setIsStreamingLive(true);
        setStreamStatusMessage(
          `Transmitindo ao vivo (Nativo · ${activeEncoder}) para: ${readyNames}.`
        );
      } catch (err) {
        const errMsg = `Falha ao iniciar transmissão nativa: ${err instanceof Error ? err.message : String(err)}`;
        appendStreamLog('ERROR', 'tauri', errMsg);
        stopLiveWebRelay();
        setStreamError(errMsg);
      }
      return;
    }

    if (ffmpegAvailable === false) {
      setStreamError(
        `Credenciais validadas para ${readyNames}, mas o servidor web atual não tem FFmpeg no PATH para enviar pacotes RTMP. Use o app Desktop (.exe/.dmg via GitHub Releases) ou instale o FFmpeg localmente.`
      );
      return;
    }

    const targetDimsWeb = parseBroadcastResolution(streamBroadcastConfig.resolution);
    const sourceStream = broadcastStreamGetterRef.current?.(
      streamBroadcastConfig.fps,
      targetDimsWeb.width,
      targetDimsWeb.height
    );
    if (!sourceStream) {
      setStreamError('Canvas de captura indisponível para iniciar o relay.');
      return;
    }
    liveSourceStreamRef.current = sourceStream;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/stream`);
    streamWsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          action: 'start',
          bitrateKbps: streamBroadcastConfig.bitrateKbps,
          fps: streamBroadcastConfig.fps,
          audioBitrateKbps: streamBroadcastConfig.audioBitrateKbps,
          targets: validation.readyPlatforms.map((p) => ({
            id: p.id,
            rtmpUrl: p.rtmpUrl,
            streamKey: p.streamKey,
          })),
        })
      );
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'started') {
          const mime = pickBestStreamRecorderMimeType(sourceStream.getAudioTracks().length > 0);
          const recorder = new MediaRecorder(sourceStream, {
            mimeType: mime,
            videoBitsPerSecond: streamBroadcastConfig.bitrateKbps * 1000,
          });
          recorder.ondataavailable = (chunkEvt) => {
            if (chunkEvt.data.size > 0 && ws.readyState === WebSocket.OPEN) {
              ws.send(chunkEvt.data);
            }
          };
          recorder.start(1000);
          streamRecorderRef.current = recorder;
          setStreamDurationSec(0);
          setIsStreamingLive(true);
          setStreamStatusMessage(`Transmitindo ao vivo para: ${readyNames}.`);
        } else if (msg.type === 'error') {
          stopLiveWebRelay();
          setIsStreamingLive(false);
          setStreamError(msg.message || 'Erro no relay RTMP.');
        } else if (msg.type === 'ended') {
          stopLiveWebRelay();
          setIsStreamingLive(false);
        }
      } catch {
        // ignore
      }
    };

    ws.onerror = () => {
      stopLiveWebRelay();
      setIsStreamingLive(false);
      setStreamError('Falha na conexão WebSocket /ws/stream.');
    };
  }, [
    isStreamingLive,
    stopLiveWebRelay,
    failLiveStream,
    streamPlatforms,
    streamBroadcastConfig,
    recordingConfig,
    captureProfile.audioDelayMs,
    ffmpegAvailable,
  ]);

  useEffect(() => {
    toggleLiveRef.current = handleToggleLiveStream;
  }, [handleToggleLiveStream]);

  useEffect(
    () => () => {
      if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
    },
    []
  );

  const handleToggleTwitchChat = useCallback(() => {
    if (twitchChatConnected) {
      if (twitchIrcWsRef.current) {
        twitchIrcWsRef.current.close();
        twitchIrcWsRef.current = null;
      }
      setTwitchChatConnected(false);
      return;
    }

    const twitch = streamPlatforms.find((p) => p.id === 'twitch');
    const cleanChannel = twitch?.channelHandle.trim().replace(/^#/, '').toLowerCase();
    if (!cleanChannel) {
      setStreamError('Informe o nome do Canal Twitch para conectar ao Chat IRC.');
      return;
    }

    setStreamError(null);
    const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    twitchIrcWsRef.current = ws;

    ws.onopen = () => {
      const token = twitch?.accessToken.trim();
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      if (token) {
        ws.send(`PASS ${token.startsWith('oauth:') ? token : `oauth:${token}`}`);
        ws.send(`NICK ${cleanChannel}`);
      } else {
        ws.send(`NICK justinfan${Math.floor(10000 + Math.random() * 89999)}`);
      }
      ws.send(`JOIN #${cleanChannel}`);
      setTwitchChatConnected(true);
      setStreamStatusMessage(`Chat IRC conectado ao canal #${cleanChannel}.`);
    };

    ws.onmessage = (evt) => {
      const lines = String(evt.data).split('\r\n');
      for (const line of lines) {
        if (line.startsWith('PING')) {
          ws.send('PONG :tmi.twitch.tv');
          continue;
        }
        const privIdx = line.indexOf(' PRIVMSG ');
        if (privIdx !== -1) {
          const after = line.slice(privIdx + 9);
          const colonIdx = after.indexOf(' :');
          if (colonIdx !== -1) {
            const msgText = after.slice(colonIdx + 2).trim();
            let author = 'TwitchViewer';
            if (line.startsWith('@')) {
              const tags = line.slice(1, line.indexOf(' ')).split(';');
              const disp = tags.find((t) => t.startsWith('display-name='));
              if (disp && disp.slice(13)) author = disp.slice(13);
            }
            if (msgText) {
              handleTriggerAlert({ type: 'chat', author, message: msgText });
            }
          }
        }
      }
    };

    ws.onclose = () => {
      twitchIrcWsRef.current = null;
      setTwitchChatConnected(false);
    };

    ws.onerror = () => {
      setStreamError('Não foi possível conectar ao WebSocket do chat da Twitch.');
      setTwitchChatConnected(false);
    };
  }, [twitchChatConnected, streamPlatforms, handleTriggerAlert]);

  const finalizeRecordingSession = useCallback(
    (blob?: Blob) => {
      const duration = Math.max(1, recordingDurationSec);
      const fileName = buildRecordingFileName(
        recordingConfig.filenamePattern,
        recordingConfig.format
      );

      const createdAtMs = Date.now();
      const sessionId = `rec-${createdAtMs}`;
      let downloadUrl: string | undefined;
      if (blob) {
        downloadUrl = URL.createObjectURL(blob);
        if (canSaveToDisk()) {
          // App instalado: grava direto em Vídeos\CapiView (ou na pasta personalizada)
          saveMediaBlob(fileName, blob, recordingConfig.outputDir)
            .then((saved) => {
              if (saved) {
                // Mostra na lista e na Galeria o nome e a pasta reais do arquivo gravado
                setRecordingSessions((prev) =>
                  prev.map((s) =>
                    s.id === sessionId ? { ...s, fileName: saved.fileName, outputDir: saved.dir } : s
                  )
                );
                setGalleryItems((prev) =>
                  prev.map((g) =>
                    g.id === `gal-${sessionId}`
                      ? { ...g, fileName: saved.fileName, outputDir: saved.dir }
                      : g
                  )
                );
                showHotkeyNotice(`Gravação salva em ${describeSavedFolder(saved.dir)}`);
              }
            })
            .catch(() => {
              setAppError(
                'Não foi possível salvar a gravação na pasta de vídeos. Use o link de download na lista de sessões.'
              );
            });
        } else if (directoryHandleRef.current) {
          const dirHandle = directoryHandleRef.current;
          dirHandle
            .getFileHandle(fileName, { create: true })
            .then((fh) => fh.createWritable())
            .then((writable) => writable.write(blob).then(() => writable.close()))
            .catch(() => {
              // Fallback mantém downloadUrl acessível na lista
            });
        }
      }

      const audioPlan = evaluateAudioCapturePlan(
        audioQuality,
        audioCapabilities,
        recordingConfig.format
      );
      const estimatedSizeMb = estimateRecordingSizeMb(
        recordingConfig.bitrateKbps,
        duration,
        audioPlan.estimatedAudioBitrateKbps
      );
      const session: RecordingSession = {
        id: sessionId,
        fileName,
        outputDir: recordingConfig.outputDir,
        format: recordingConfig.format,
        durationSec: duration,
        estimatedSizeMb,
        createdAtMs,
        downloadUrl,
      };

      setRecordingSessions((prev) => [session, ...prev]);
      if (downloadUrl) {
        const sizeMb = blob
          ? Math.max(0.01, Number((blob.size / (1024 * 1024)).toFixed(2)))
          : estimatedSizeMb;
        setGalleryItems((prev) => [
          {
            id: `gal-${session.id}`,
            kind: 'recording',
            fileName,
            outputDir: recordingConfig.outputDir,
            mimeType: blob?.type || 'video/webm',
            sizeMb,
            durationSec: duration,
            createdAtMs,
            url: downloadUrl,
          },
          ...prev,
        ]);
      }
      setRecordingDurationSec(0);
    },
    [
      recordingDurationSec,
      recordingConfig.bitrateKbps,
      recordingConfig.filenamePattern,
      recordingConfig.format,
      recordingConfig.outputDir,
      audioQuality,
      audioCapabilities,
      showHotkeyNotice,
    ]
  );

  const handleToggleRecording = useCallback(() => {
    setAppError(null);
    if (isRecording) {
      setIsRecording(false);
      if (activeTab !== 'studio') {
        finalizeRecordingSession();
      }
      return;
    }

    const check = validateRecordingConfig(recordingConfig);
    if (!check.valid) {
      setAppError(check.error ?? 'Configuração de gravação inválida.');
      setActiveTab('recording');
      return;
    }

    setRecordingDurationSec(0);
    setIsRecording(true);
  }, [isRecording, activeTab, recordingConfig, finalizeRecordingSession]);

  const handleMoveOverlay = useCallback(
    (id: string, xPercent: number, yPercent: number) => {
      setOverlays((prev) =>
        prev.map((ov) => (ov.id === id ? { ...ov, xPercent, yPercent } : ov))
      );
    },
    []
  );

  const handleHideSingleOverlay = useCallback((id: string) => {
    setOverlays((prev) =>
      prev.map((ov) => (ov.id === id ? { ...ov, visible: false } : ov))
    );
  }, []);

  const handleToggleOverlays = useCallback(() => {
    setOverlaysHidden((wasHidden) => {
      if (wasHidden) {
        setOverlays((prev) =>
          prev.some((ov) => ov.visible)
            ? prev
            : prev.map((ov) => ({ ...ov, visible: true }))
        );
      }
      return !wasHidden;
    });
  }, []);

  // Perfis por Console / Jogo
  const handleApplyConsoleProfile = useCallback(
    (profileId: string) => {
      const target = consoleProfiles.find((p) => p.id === profileId);
      if (!target) return;
      setCaptureProfile((prev) => ({
        ...prev,
        ...target.captureProfile,
      }));
      setImageConfig({ ...target.imageConfig });
      setFrameGenConfig({ ...DEFAULT_FRAME_GEN_CONFIG, ...migrateFrameGenConfig(target.frameGenConfig) });
      setCropConfig({ ...target.cropConfig });
      setFitMode(target.fitMode);
      if (hdrSupport.supported) {
        setHdrEnabled(target.hdrEnabled);
      }
      setActiveConsoleProfileId(target.id);
      showHotkeyNotice(`Perfil aplicado: ${target.name}`);
    },
    [consoleProfiles, hdrSupport.supported, showHotkeyNotice]
  );

  // Predefinições de nitidez e antisserrilhado (sincronizado entre Tela Cheia e Modo Pro)
  const handleApplyFilterPreset = useCallback(
    (presetId: FilterPresetId) => {
      const resolved = resolveFilterPresetPatch(
        presetId,
        FILTER_PRESETS,
        IMAGE_PRESET_OPTIONS
      );
      if (!resolved) return;
      setStudioEnhancements((prev) => ({
        ...prev,
        ...resolved.enhancementsPatch,
      }));
      setFrameGenConfig((prev) => ({
        ...prev,
        ...resolved.frameGenPatch,
      }));
      setImageConfig(resolved.imageConfigPatch);
      showHotkeyNotice(`Filtro aplicado: ${resolved.preset.label}`);
    },
    [showHotkeyNotice]
  );

  const handleOpenProPresetManager = useCallback(() => {
    setActiveTab('studio');
    setTelemetrySidebarOpen(true);
    setStudioInspectorTab('quality');
  }, []);

  const handleSaveConsoleProfile = useCallback(
    (name: string) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const newProfile: ConsoleGameProfile = {
        id: `profile-custom-${Date.now()}`,
        name: cleanName,
        tag: `${captureProfile.resolution} • ${captureProfile.fps}fps`,
        builtIn: false,
        captureProfile: { ...captureProfile },
        imageConfig: { ...imageConfig },
        frameGenConfig: { ...frameGenConfig },
        cropConfig: { ...cropConfig },
        fitMode,
        hdrEnabled,
      };
      setConsoleProfiles((prev) => [...prev, newProfile]);
      setActiveConsoleProfileId(newProfile.id);
      showHotkeyNotice(`Perfil salvo: ${cleanName}`);
    },
    [
      captureProfile,
      imageConfig,
      frameGenConfig,
      cropConfig,
      fitMode,
      hdrEnabled,
      showHotkeyNotice,
    ]
  );

  const handleDeleteConsoleProfile = useCallback((profileId: string) => {
    setConsoleProfiles((prev) => {
      const target = prev.find((p) => p.id === profileId);
      if (!target || target.builtIn) return prev;
      return prev.filter((p) => p.id !== profileId);
    });
    setActiveConsoleProfileId((curr) => (curr === profileId ? null : curr));
  }, []);

  const handleResetConsoleProfiles = useCallback(() => {
    setConsoleProfiles(DEFAULT_CONSOLE_PROFILES);
    setActiveConsoleProfileId(DEFAULT_CONSOLE_PROFILES[0].id);
  }, []);

  // Galeria Integrada de Clipes e Screenshots
  const handleAddGalleryItem = useCallback((item: GalleryMediaItem) => {
    setGalleryItems((prev) => [item, ...prev]);
  }, []);

  // Galeria persistente: ao abrir (e ao trocar a pasta de capturas), traz o que já está salvo no disco.
  const hiddenGalleryKeysRef = useRef<Set<string> | null>(null);
  const getHiddenGalleryKeys = useCallback(() => {
    if (!hiddenGalleryKeysRef.current) {
      hiddenGalleryKeysRef.current = loadHiddenMediaKeys(
        typeof localStorage !== 'undefined' ? localStorage : null
      );
    }
    return hiddenGalleryKeysRef.current;
  }, []);

  useEffect(() => {
    if (!canSaveToDisk()) return;
    let cancelled = false;
    void listMediaFiles(recordingConfig.outputDir).then((files) => {
      if (cancelled || !files) return;
      setGalleryItems((prev) =>
        mergeDiskMedia(prev, files, getHiddenGalleryKeys(), fileToAssetUrl)
      );
    });
    return () => {
      cancelled = true;
    };
  }, [recordingConfig.outputDir, getHiddenGalleryKeys]);

  const handleRenameGalleryItem = useCallback(
    (id: string, nextFileName: string) => {
      const target = galleryItems.find((item) => item.id === id);
      const diskPath = target ? itemDiskPath(target) : null;
      const applyName = (fileName: string) =>
        setGalleryItems((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  fileName,
                  url: item.id.startsWith('disk:')
                    ? fileToAssetUrl(joinDiskPath(item.outputDir, fileName))
                    : item.url,
                }
              : item
          )
        );
      if (!target || !diskPath || !canSaveToDisk()) {
        applyName(nextFileName);
        return;
      }
      // Arquivo no disco: renomeia o arquivo de verdade, para o nome valer também na próxima abertura.
      renameMediaFile(target.outputDir, target.fileName, nextFileName)
        .then(applyName)
        .catch((error: unknown) => {
          setAppError(
            `Não foi possível renomear o arquivo: ${error instanceof Error ? error.message : String(error)}`
          );
        });
    },
    [galleryItems]
  );

  const handleUpdateGalleryTrim = useCallback(
    (id: string, trimStartSec: number, trimEndSec: number) => {
      setGalleryItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, trimStartSec, trimEndSec } : item
        )
      );
    },
    []
  );

  const handleDeleteGalleryItem = useCallback((id: string) => {
    setGalleryItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target && itemDiskPath(target)) {
        // Só tira da Galeria: o arquivo continua na pasta, e fica oculto nas próximas aberturas.
        const hidden = getHiddenGalleryKeys();
        hidden.add(mediaKey(target.outputDir, target.fileName));
        saveHiddenMediaKeys(typeof localStorage !== 'undefined' ? localStorage : null, hidden);
      }
      if (target && target.url.startsWith('blob:') && target.kind !== 'recording') {
        URL.revokeObjectURL(target.url);
      }
      return prev.filter((item) => item.id !== id);
    });
  }, [getHiddenGalleryKeys]);

  // Atalhos Globais de Teclado (Hotkeys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || shortcutsModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[data-hotkey-capture="true"]'))
      ) {
        return;
      }

      // Guia de Atalhos (F1 ou Shift+?)
      if (
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        ((e.key === 'F1' && !e.shiftKey) || e.key === '?')
      ) {
        e.preventDefault();
        setShortcutsModalOpen(true);
        return;
      }

      const actions = Object.keys(hotkeyBindings) as HotkeyActionId[];
      const matched = actions.find((actionId) =>
        matchHotkeyEvent(hotkeyBindings[actionId], e)
      );
      if (!matched) return;

      e.preventDefault();
      switch (matched) {
        case 'toggleCaptureConnection':
          studioActionsRef.current?.toggleCaptureConnection();
          showHotkeyNotice(
            hasCaptureSignal
              ? 'Atalho: Desconectando placa de captura...'
              : 'Atalho: Conectando placa de captura...'
          );
          break;
        case 'forceReconnect':
          studioActionsRef.current?.forceReconnect();
          showHotkeyNotice('Atalho: Reconectando placa de captura...');
          break;
        case 'toggleRecording':
          handleToggleRecording();
          showHotkeyNotice(
            isRecording ? 'Atalho: Gravação finalizada' : 'Atalho: Gravação iniciada'
          );
          break;
        case 'saveReplayClip':
          studioActionsRef.current?.saveReplayClip();
          showHotkeyNotice('Atalho: Salvando clipe de Replay...');
          break;
        case 'takeScreenshot':
          studioActionsRef.current?.takeScreenshot();
          showHotkeyNotice('Atalho: Screenshot capturado na Galeria');
          break;
        case 'toggleInstantReplay':
          setStudioEnhancements((prev) => {
            const next = !prev.instantReplayEnabled;
            showHotkeyNotice(
              next
                ? `Atalho: Replay Instantâneo (${prev.instantReplaySec}s) ativado`
                : 'Atalho: Replay Instantâneo pausado'
            );
            return { ...prev, instantReplayEnabled: next };
          });
          break;
        case 'toggleHdmiMute':
          setHdmiMuted((prev) => {
            showHotkeyNotice(
              prev ? 'Atalho: Áudio HDMI ativado' : 'Atalho: Áudio HDMI silenciado'
            );
            return !prev;
          });
          break;
        case 'toggleMicMute':
          setMicConfig((prev) => {
            showHotkeyNotice(
              prev.muted ? 'Atalho: Microfone ativado' : 'Atalho: Microfone silenciado'
            );
            return { ...prev, muted: !prev.muted };
          });
          break;
        case 'toggleZeroLatency':
          setAudioQuality((prev) => {
            const next = !prev.zeroLatencyMode;
            showHotkeyNotice(
              next
                ? 'Atalho: Modo Latência Zero ativado'
                : 'Atalho: Modo Latência Zero desativado'
            );
            return { ...prev, zeroLatencyMode: next };
          });
          break;
        case 'toggleFullscreen':
          studioActionsRef.current?.toggleFullscreen();
          break;
        case 'toggleFitMode':
          setFitMode((prev) => {
            const next = prev === 'cover' ? 'contain' : 'cover';
            showHotkeyNotice(
              next === 'cover'
                ? 'Atalho: Tela em modo Preencher (Cover)'
                : 'Atalho: Tela em modo Ajustar (Contain)'
            );
            return next;
          });
          break;
        case 'toggleOverlays':
          handleToggleOverlays();
          showHotkeyNotice(
            overlaysHidden
              ? 'Atalho: Sobreposições visíveis'
              : 'Atalho: Sobreposições ocultadas'
          );
          break;
        case 'toggleInspectorSidebar':
          setTelemetrySidebarOpen((prev) => {
            showHotkeyNotice(
              prev ? 'Atalho: Painel lateral ocultado' : 'Atalho: Painel lateral exibido'
            );
            return !prev;
          });
          break;
        case 'toggleFrameGen':
          setFrameGenConfig((prev) => {
            const next = !prev.enabled;
            showHotkeyNotice(
              next
                ? `Atalho: Frame Gen (${prev.multiplier}X) ativado`
                : 'Atalho: Frame Gen desativado'
            );
            return { ...prev, enabled: next };
          });
          break;
        case 'toggleTranslation':
          setTranslationConfig((prev) => {
            const next = !prev.enabled;
            showHotkeyNotice(
              next ? 'Atalho: Tradução do jogo ativada' : 'Atalho: Tradução do jogo desativada'
            );
            return { ...prev, enabled: next };
          });
          break;
        case 'sceneGame':
          handleSelectScene('game');
          break;
        case 'sceneChat':
          handleSelectScene('chat');
          break;
        case 'sceneBrb':
          handleSelectScene('brb');
          break;
        case 'toggleLiveStream':
          void handleToggleLiveStream();
          showHotkeyNotice(
            isStreamingLive
              ? 'Atalho: Encerrando transmissão ao vivo...'
              : 'Atalho: Iniciando transmissão ao vivo...'
          );
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcutsModalOpen,
    hotkeyBindings,
    hasCaptureSignal,
    handleToggleRecording,
    handleToggleOverlays,
    handleToggleLiveStream,
    handleSelectScene,
    overlaysHidden,
    isRecording,
    isStreamingLive,
    showHotkeyNotice,
  ]);

  // Aviso de nova versão: só no app instalado (build numerado pelo workflow de release)
  useEffect(() => {
    const build = Number(
      (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_BUILD_NUMBER
    );
    if (!isTauriEnv || !Number.isFinite(build) || build <= 0) return;
    let cancelled = false;
    checkForUpdate(build)
      .then((info) => {
        if (!cancelled && info) setAvailableUpdate(info);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isTauriEnv]);

  const appUpdater = useAppUpdater(isStreamingLive || isRecording);

  // Depois de uma atualização, avisa uma vez qual versão o app passou a usar
  useEffect(() => {
    if (appUpdater.updatedFrom && appUpdater.version) {
      showHotkeyNotice(
        `CapiView atualizado: ${formatVersion(appUpdater.updatedFrom)} → ${formatVersion(appUpdater.version)}`
      );
    }
  }, [appUpdater.updatedFrom, appUpdater.version, showHotkeyNotice]);

  const handleOpenUpdate = useCallback(() => {
    const invoke = (
      window as unknown as {
        __TAURI_INTERNALS__?: { invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };
      }
    ).__TAURI_INTERNALS__?.invoke;
    void invoke?.('open_release_page', { url: availableUpdate?.url ?? RELEASES_PAGE })?.catch(
      () => undefined
    );
  }, [availableUpdate]);

  const handleSelectTab = useCallback((tab: NavTab) => {
    setAppError(null);
    setActiveTab(tab);
  }, []);

  const handleOpenShortcutsModal = useCallback(() => {
    setShortcutsModalOpen(true);
  }, []);

  const livePlatformCount = useMemo(
    () => streamPlatforms.filter((p) => p.enabled).length,
    [streamPlatforms]
  );

  const handleScreenShareChange = useCallback((patch: Partial<ScreenShareState>) => {
    setScreenShareState((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleStartScreenShare = useCallback(
    async (options?: {
      displaySurface?: ScreenShareDisplaySurface;
      includeAudio?: boolean;
    }) => {
      const surface = options?.displaySurface ?? screenShareState.displaySurface;
      const includeAudio = options?.includeAudio ?? screenShareState.includeAudio;
      setScreenShareState((prev) => ({
        ...prev,
        displaySurface: surface,
        includeAudio,
      }));
      const started = Boolean(
        await studioActionsRef.current?.startScreenShare({
          displaySurface: surface,
          includeAudio,
        })
      );
      if (started) {
        setFitMode('contain');
      }
      return started;
    },
    [screenShareState.displaySurface, screenShareState.includeAudio]
  );

  const handleStopScreenShare = useCallback(() => {
    studioActionsRef.current?.stopScreenShare();
  }, []);

  const handleOpenBackupModal = useCallback(() => {
    setBackupModalOpen(true);
  }, []);

  const getCurrentSettingsSnapshot = useCallback((): Required<CapiViewSettingsSnapshot> => {
    return {
      overlays: {
        overlays,
        overlaysHidden,
        donationGoal,
        chatAlertConfig,
        streamerAlerts,
        facecamConfig,
      },
      streaming: {
        streamPlatforms,
        streamBroadcastConfig,
        recordingConfig,
      },
      audio: {
        hdmiGain,
        hdmiMuted,
        hdmiMonitor,
        selectedAudioInputId,
        selectedAudioOutputId,
        micConfig,
        audioQuality,
        audioLimiterConfig,
        audioDelayMs: captureProfile.audioDelayMs,
      },
      studio: {
        captureProfile,
        fitMode,
        hdrEnabled,
        imageConfig,
        frameGenConfig,
        studioEnhancements,
        consoleProfiles,
        activeConsoleProfileId,
        cropConfig,
        hotkeyBindings,
        telemetrySidebarOpen,
        perfOverlayVisible,
      },
    };
  }, [
    overlays,
    overlaysHidden,
    donationGoal,
    chatAlertConfig,
    streamerAlerts,
    facecamConfig,
    streamPlatforms,
    streamBroadcastConfig,
    recordingConfig,
    hdmiGain,
    hdmiMuted,
    hdmiMonitor,
    selectedAudioInputId,
    selectedAudioOutputId,
    micConfig,
    audioQuality,
    audioLimiterConfig,
    captureProfile,
    fitMode,
    hdrEnabled,
    imageConfig,
    frameGenConfig,
    studioEnhancements,
    consoleProfiles,
    activeConsoleProfileId,
    cropConfig,
    hotkeyBindings,
    telemetrySidebarOpen,
    perfOverlayVisible,
  ]);

  const handleSaveAllSettingsNow = useCallback(() => {
    const nowIso = new Date().toISOString();
    const pairs: Array<[string, unknown]> = [
      [STORAGE_KEYS.overlays, overlays],
      [STORAGE_KEYS.captureProfile, captureProfile],
      [STORAGE_KEYS.recording, recordingConfig],
      [STORAGE_KEYS.fitMode, fitMode],
      [STORAGE_KEYS.audioOutput, selectedAudioOutputId],
      [STORAGE_KEYS.audioInput, selectedAudioInputId],
      [STORAGE_KEYS.micConfig, micConfig],
      [STORAGE_KEYS.consoleProfiles, consoleProfiles],
      [STORAGE_KEYS.activeConsoleProfileId, activeConsoleProfileId],
      [STORAGE_KEYS.cropConfig, cropConfig],
      [STORAGE_KEYS.facecamConfig, facecamConfig],
      [STORAGE_KEYS.audioLimiter, audioLimiterConfig],
      [STORAGE_KEYS.hotkeyBindings, hotkeyBindings],
      [STORAGE_KEYS.hdrEnabled, hdrEnabled],
      [STORAGE_KEYS.imageConfig, imageConfig],
      [STORAGE_KEYS.audioQuality, audioQuality],
      [STORAGE_KEYS.donationGoal, donationGoal],
      [STORAGE_KEYS.chatAlertConfig, chatAlertConfig],
      [STORAGE_KEYS.streamerAlerts, streamerAlerts],
      [STORAGE_KEYS.streamPlatforms, streamPlatforms],
      [STORAGE_KEYS.streamBroadcastConfig, streamBroadcastConfig],
      [STORAGE_KEYS.telemetrySidebar, telemetrySidebarOpen],
      [STORAGE_KEYS.perfOverlay, perfOverlayVisible],
      [STORAGE_KEYS.frameGen, frameGenConfig],
      [STORAGE_KEYS.studioEnhancements, studioEnhancements],
      [STORAGE_KEYS.hdmiGain, hdmiGain],
      [STORAGE_KEYS.lastBackupSavedAt, nowIso],
    ];
    for (const [key, val] of pairs) {
      try {
        window.localStorage.setItem(key, JSON.stringify(val));
      } catch {
        // ignore quota errors
      }
    }
    setLastBackupSavedAt(nowIso);
    return nowIso;
  }, [
    overlays,
    captureProfile,
    recordingConfig,
    fitMode,
    selectedAudioOutputId,
    selectedAudioInputId,
    micConfig,
    consoleProfiles,
    activeConsoleProfileId,
    cropConfig,
    facecamConfig,
    audioLimiterConfig,
    hotkeyBindings,
    hdrEnabled,
    imageConfig,
    audioQuality,
    donationGoal,
    chatAlertConfig,
    streamerAlerts,
    streamPlatforms,
    streamBroadcastConfig,
    telemetrySidebarOpen,
    perfOverlayVisible,
    frameGenConfig,
    studioEnhancements,
    hdmiGain,
  ]);

  const handleApplySettingsBackup = useCallback(
    (backup: CapiViewBackupFile, categories: BackupCategoryId[]) => {
      const { settings } = backup;
      if (categories.includes('overlays') && settings.overlays) {
        setOverlays(settings.overlays.overlays);
        setOverlaysHidden(settings.overlays.overlaysHidden);
        setDonationGoal(settings.overlays.donationGoal);
        setChatAlertConfig(settings.overlays.chatAlertConfig);
        setStreamerAlerts(settings.overlays.streamerAlerts);
        setFacecamConfig(settings.overlays.facecamConfig);
      }
      if (categories.includes('streaming') && settings.streaming) {
        setStreamPlatforms(settings.streaming.streamPlatforms);
        setStreamBroadcastConfig(settings.streaming.streamBroadcastConfig);
        setRecordingConfig(settings.streaming.recordingConfig);
      }
      if (categories.includes('audio') && settings.audio) {
        setHdmiGain(settings.audio.hdmiGain);
        setHdmiMuted(settings.audio.hdmiMuted);
        setHdmiMonitor(settings.audio.hdmiMonitor);
        setSelectedAudioInputId(settings.audio.selectedAudioInputId);
        setSelectedAudioOutputId(settings.audio.selectedAudioOutputId);
        setMicConfig(settings.audio.micConfig);
        setAudioQuality(settings.audio.audioQuality);
        setAudioLimiterConfig(settings.audio.audioLimiterConfig);
        setCaptureProfile((prev) => ({
          ...prev,
          audioDelayMs: settings.audio?.audioDelayMs ?? prev.audioDelayMs,
        }));
      }
      if (categories.includes('studio') && settings.studio) {
        const audioDelayOverride =
          categories.includes('audio') && settings.audio
            ? settings.audio.audioDelayMs
            : settings.studio.captureProfile.audioDelayMs;
        setCaptureProfile({
          ...settings.studio.captureProfile,
          audioDelayMs: audioDelayOverride,
        });
        setFitMode(settings.studio.fitMode);
        setHdrEnabled(settings.studio.hdrEnabled);
        setImageConfig(settings.studio.imageConfig);
        setFrameGenConfig({ ...DEFAULT_FRAME_GEN_CONFIG, ...migrateFrameGenConfig(settings.studio.frameGenConfig) });
        setStudioEnhancements({ ...DEFAULT_STUDIO_ENHANCEMENTS, ...migrateStudioEnhancements(settings.studio.studioEnhancements) });
        setConsoleProfiles(settings.studio.consoleProfiles);
        setActiveConsoleProfileId(settings.studio.activeConsoleProfileId);
        setCropConfig(settings.studio.cropConfig);
        setHotkeyBindings(settings.studio.hotkeyBindings);
        setTelemetrySidebarOpen(settings.studio.telemetrySidebarOpen);
        setPerfOverlayVisible(settings.studio.perfOverlayVisible);
      }
      const nowIso = new Date().toISOString();
      setLastBackupSavedAt(nowIso);
      try {
        window.localStorage.setItem(STORAGE_KEYS.lastBackupSavedAt, JSON.stringify(nowIso));
      } catch {
        // ignore
      }
      showHotkeyNotice('Backup de configurações restaurado com sucesso!');
    },
    [showHotkeyNotice]
  );

  const isStandby = isAppInStandby({
    hasCaptureSignal,
    isRecording,
    isStreamingLive,
    screenShareActive: screenShareState.active,
  });

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#070A0F] text-zinc-100 ${
        activeTab === 'studio' ? 'lg:h-screen lg:overflow-hidden' : ''
      }`}
    >
      <TopBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        isRecording={isRecording}
        recordingDurationSec={recordingDurationSec}
        recordingFormat={recordingConfig.format}
        onToggleRecording={handleToggleRecording}
        onOpenShortcuts={handleOpenShortcutsModal}
        onOpenBackup={handleOpenBackupModal}
        recordHotkey={hotkeyBindings.toggleRecording}
        isStreamingLive={isStreamingLive}
        streamDurationSec={streamDurationSec}
        livePlatformCount={livePlatformCount}
        isStandby={isStandby}
        galleryCount={galleryItems.length}
        versionSlot={
          <AppVersionBadge updater={appUpdater} busy={isStreamingLive || isRecording} />
        }
      />

      {(appUpdater.state.kind === 'available' || appUpdater.state.kind === 'installing') &&
      !appUpdater.installFailed &&
      !appUpdater.bannerDismissed ? (
        <div
          role="status"
          data-testid="update-banner"
          className="fixed bottom-4 right-4 z-50 flex items-center gap-3 px-3.5 py-2.5 rounded-lg bg-[#0E131C]/95 border border-sky-400/40 text-xs text-sky-100 shadow-lg backdrop-blur-md"
        >
          <span>
            {appUpdater.state.kind === 'installing'
              ? 'Baixando e instalando… o CapiView reinicia sozinho.'
              : isStreamingLive || isRecording
              ? `Versão ${formatVersion(appUpdater.state.version)} disponível. Instale depois da live ou da gravação.`
              : `Nova versão disponível (${formatVersion(appUpdater.state.version)})`}
          </span>
          {appUpdater.state.kind !== 'installing' && (
            <button
              type="button"
              data-testid="update-install-btn"
              disabled={isStreamingLive || isRecording}
              onClick={appUpdater.install}
              className="px-2.5 py-1 rounded-md bg-sky-400 text-slate-950 font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Atualizar agora
            </button>
          )}
          {appUpdater.state.kind !== 'installing' && (
            <button
              type="button"
              aria-label="Dispensar aviso de atualização"
              onClick={appUpdater.dismissBanner}
              className="text-sky-200/70 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      ) : (
        (availableUpdate || appUpdater.installFailed) && (
          <div
            role="status"
            data-testid="update-banner"
            className="fixed bottom-4 right-4 z-50 flex items-center gap-3 px-3.5 py-2.5 rounded-lg bg-[#0E131C]/95 border border-sky-400/40 text-xs text-sky-100 shadow-lg backdrop-blur-md"
          >
            <span>
              {appUpdater.installFailed
                ? 'Não foi possível atualizar sozinho. Baixe a nova versão manualmente.'
                : `Nova versão disponível (${availableUpdate?.tag ?? ''})`}
            </span>
            <button
              type="button"
              onClick={handleOpenUpdate}
              className="px-2.5 py-1 rounded-md bg-sky-400 text-slate-950 font-semibold cursor-pointer"
            >
              Baixar
            </button>
            <button
              type="button"
              aria-label="Dispensar aviso de atualização"
              onClick={() => {
                setAvailableUpdate(null);
                appUpdater.dismissBanner();
              }}
              className="text-sky-200/70 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        )
      )}
      {hotkeyNotice && (
        <div
          role="status"
          data-testid="hotkey-toast"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg bg-[#0E131C]/95 border border-amber-400/35 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md pointer-events-none"
        >
          {hotkeyNotice}
        </div>
      )}

      {appError && (
        <div
          role="alert"
          className="bg-rose-500/10 border-b border-rose-500/30 px-6 py-2.5 text-xs text-rose-300 flex items-center justify-between gap-4 shrink-0"
        >
          <span>{appError}</span>
          <button
            type="button"
            onClick={() => setAppError(null)}
            className="text-zinc-300 hover:text-white underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      <main className="flex-1 flex flex-col min-h-0">
        <div
          aria-hidden={activeTab !== 'studio'}
          className={
            activeTab === 'studio'
              ? 'w-full flex-1 min-h-0 flex flex-col lg:flex-row bg-[#06090E]'
              : 'fixed bottom-0 right-0 w-4 h-4 -z-50 opacity-[0.001] pointer-events-none overflow-hidden'
          }
        >
          <div className="flex-1 min-w-0 min-h-0 flex flex-col">
            <PreviewCanvas
              overlays={overlays}
              includeOverlaysInLive={streamBroadcastConfig.includeOverlays}
              telemetry={telemetry}
              captureProfile={captureProfile}
              effectiveFps={effectiveFps}
              monitorFps={monitorFps}
              isRecording={isRecording}
              recordingConfig={recordingConfig}
              fitMode={fitMode}
              hdmiGain={hdmiGain}
              hdmiMuted={hdmiMuted}
              hdmiMonitor={hdmiMonitor}
              audioDelayMs={captureProfile.audioDelayMs}
              selectedAudioInputId={selectedAudioInputId}
              audioOutputId={selectedAudioOutputId}
              overlaysHidden={overlaysHidden}
              hdrEnabled={hdrEnabled}
              hdrSupport={hdrSupport}
              imageConfig={imageConfig}
              frameGenConfig={frameGenConfig}
              translationBoxes={translationBoxes}
              includeTranslationInLive={translationConfig.includeInLive}
              translationStyle={translationConfig.subtitleStyle}
              translationGrabberRef={translationGrabberRef}
              enhancements={studioEnhancements}
              activeBannerAlert={activeBannerAlert}
              isStudioTabActive={activeTab === 'studio'}
              broadcastStreamGetterRef={broadcastStreamGetterRef}
              broadcastDrawCountRef={broadcastDrawCountRef}
              perfMetrics={perfMetrics}
              perfOverlayVisible={perfOverlayVisible}
              liveStats={liveStats}
              activeScene={activeScene}
              onSceneChange={handleSelectScene}
              telemetrySidebarOpen={telemetrySidebarOpen}
              onToggleTelemetrySidebar={() => setTelemetrySidebarOpen((v) => !v)}
              onChangeFitMode={setFitMode}
              onChangeImageConfig={setImageConfig}
              onUpdateEnhancements={(patch) =>
                setStudioEnhancements((prev) => ({ ...prev, ...patch }))
              }
              onChangeHdmiGain={setHdmiGain}
              onToggleHdmiMute={() => setHdmiMuted((v) => !v)}
              onToggleOverlaysHidden={handleToggleOverlays}
              onHideSingleOverlay={handleHideSingleOverlay}
              onMoveOverlay={handleMoveOverlay}
              onToggleRecording={handleToggleRecording}
              onRecordingBlob={finalizeRecordingSession}
              onAudioCaptureStatus={setAudioInputStatus}
              audioQuality={audioQuality}
              audioCapabilities={audioCapabilities}
              onAudioCapabilitiesDetected={setAudioCapabilities}
              onSignalChange={setHasCaptureSignal}
              onSignalInfo={setSignalInfo}
              isStreamingLive={isStreamingLive}
              micConfig={micConfig}
              onMicStatus={setMicStatus}
              cropConfig={cropConfig}
              facecamConfig={facecamConfig}
              audioLimiterConfig={audioLimiterConfig}
              onAudioMeterLevels={setAudioMeterLevels}
              onVideoDevicesDetected={setDetectedVideoDevices}
              onFacecamStatus={setFacecamStatus}
              onGalleryItemCaptured={handleAddGalleryItem}
              studioActionsRef={studioActionsRef}
              hotkeyBindings={hotkeyBindings}
              consoleProfiles={consoleProfiles}
              activeConsoleProfileId={activeConsoleProfileId}
              onApplyFilterPreset={handleApplyFilterPreset}
              onApplyConsoleProfile={handleApplyConsoleProfile}
              onOpenProPresetManager={handleOpenProPresetManager}
              screenShareState={screenShareState}
              onScreenShareChange={handleScreenShareChange}
            />
          </div>

          {activeTab === 'studio' && telemetrySidebarOpen && (
            <StudioInspectorSidebar
              activeTab={studioInspectorTab}
              onSelectTab={setStudioInspectorTab}
              onCollapse={() => setTelemetrySidebarOpen(false)}
              translationConfig={translationConfig}
              translationStatus={translationStatus}
              onUpdateTranslation={handleUpdateTranslation}
              translationHotkey={hotkeyBindings.toggleTranslation}
              frameGenConfig={frameGenConfig}
              onUpdateFrameGen={(patch) =>
                setFrameGenConfig((prev) => ({ ...prev, ...patch }))
              }
              onResetFrameGen={() =>
                setFrameGenConfig({ ...DEFAULT_FRAME_GEN_CONFIG })
              }
              captureProfile={captureProfile}
              onUpdateCaptureProfile={(patch) =>
                setCaptureProfile((prev) => ({ ...prev, ...patch }))
              }
              enhancements={studioEnhancements}
              onUpdateEnhancements={(patch) =>
                setStudioEnhancements((prev) => ({ ...prev, ...patch }))
              }
              onApplyFilterPreset={handleApplyFilterPreset}
              onResetQuality={() => {
                setStudioEnhancements((prev) => ({
                  ...prev,
                  sharpness: DEFAULT_STUDIO_ENHANCEMENTS.sharpness,
                  filterPreset: DEFAULT_STUDIO_ENHANCEMENTS.filterPreset,
                  antiAliasing: DEFAULT_STUDIO_ENHANCEMENTS.antiAliasing,
                  clarityBoost: DEFAULT_STUDIO_ENHANCEMENTS.clarityBoost,
                  lowLatencyMode: DEFAULT_STUDIO_ENHANCEMENTS.lowLatencyMode,
                  instantReplayEnabled:
                    DEFAULT_STUDIO_ENHANCEMENTS.instantReplayEnabled,
                  instantReplaySec:
                    DEFAULT_STUDIO_ENHANCEMENTS.instantReplaySec,
                }));
                setCaptureProfile((prev) => ({
                  ...prev,
                  resolution: DEFAULT_CAPTURE_PROFILE.resolution,
                  fps: DEFAULT_CAPTURE_PROFILE.fps,
                  pixelFormat: DEFAULT_CAPTURE_PROFILE.pixelFormat,
                }));
              }}
              imageConfig={imageConfig}
              onChangeImageConfig={setImageConfig}
              hdmiGain={hdmiGain}
              hdmiMuted={hdmiMuted}
              hdmiMonitor={hdmiMonitor}
              audioDelayMs={captureProfile.audioDelayMs}
              onChangeHdmiGain={setHdmiGain}
              onToggleHdmiMute={() => setHdmiMuted((v) => !v)}
              onToggleHdmiMonitor={() => setHdmiMonitor((v) => !v)}
              onChangeAudioDelay={(ms) =>
                setCaptureProfile((prev) => ({ ...prev, audioDelayMs: ms }))
              }
              onOpenFullAudioSettings={() => setActiveTab('audio')}
              micConfig={micConfig}
              onUpdateMicConfig={(patch) =>
                setMicConfig((prev) => ({ ...prev, ...patch }))
              }
              audioQuality={audioQuality}
              audioCapabilities={audioCapabilities}
              recordingFormat={recordingConfig.format}
              onUpdateAudioQuality={(patch) =>
                setAudioQuality((prev) => ({ ...prev, ...patch }))
              }
              onResetAudioQuality={() =>
                setAudioQuality({ ...DEFAULT_AUDIO_QUALITY_CONFIG })
              }
              fitMode={fitMode}
              onChangeFitMode={setFitMode}
              hdrEnabled={hdrEnabled}
              hdrSupport={hdrSupport}
              onToggleHdr={() => {
                if (hdrSupport.supported) setHdrEnabled((v) => !v);
              }}
              overlaysHidden={overlaysHidden}
              onToggleOverlaysHidden={handleToggleOverlays}
              metrics={perfMetrics}
              cpuHistory={cpuHistory}
              sourceFps={effectiveFps}
              signalInfo={signalInfo}
              monitorFps={monitorFps}
              isRecording={isRecording}
              isStreamingLive={isStreamingLive}
              hasCaptureSignal={hasCaptureSignal}
              perfOverlayVisible={perfOverlayVisible}
              onTogglePerfOverlay={() => setPerfOverlayVisible((v) => !v)}
              consoleProfiles={consoleProfiles}
              activeConsoleProfileId={activeConsoleProfileId}
              onApplyConsoleProfile={handleApplyConsoleProfile}
              onSaveConsoleProfile={handleSaveConsoleProfile}
              onDeleteConsoleProfile={handleDeleteConsoleProfile}
              onResetConsoleProfiles={handleResetConsoleProfiles}
              cropConfig={cropConfig}
              onUpdateCropConfig={(patch) =>
                setCropConfig((prev) => ({ ...prev, ...patch }))
              }
              onResetCropConfig={() =>
                setCropConfig({ ...DEFAULT_VIDEO_CROP_CONFIG })
              }
              audioLimiterConfig={audioLimiterConfig}
              audioMeterLevels={audioMeterLevels}
              onUpdateAudioLimiter={(patch) =>
                setAudioLimiterConfig((prev) => ({ ...prev, ...patch }))
              }
              onResetAudioLimiter={() =>
                setAudioLimiterConfig({ ...DEFAULT_AUDIO_LIMITER_CONFIG })
              }
              facecamConfig={facecamConfig}
              facecamStatus={facecamStatus}
              videoDevices={detectedVideoDevices}
              onUpdateFacecam={(patch) =>
                setFacecamConfig((prev) => ({ ...prev, ...patch }))
              }
              onResetFacecam={() =>
                setFacecamConfig({ ...DEFAULT_FACECAM_CONFIG })
              }
              hotkeyBindings={hotkeyBindings}
              onUpdateHotkey={(action, binding) =>
                setHotkeyBindings((prev) => ({ ...prev, [action]: binding }))
              }
              onResetHotkeys={() =>
                setHotkeyBindings({ ...DEFAULT_HOTKEY_BINDINGS })
              }
              onOpenShortcutsModal={() => setShortcutsModalOpen(true)}
            />
          )}
        </div>

        {activeTab !== 'studio' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            {activeTab === 'streamer' && (
          <StreamerModeView
            overlays={overlays}
            overlaysHidden={overlaysHidden}
            telemetry={telemetry}
            donationGoal={donationGoal}
            chatAlertConfig={chatAlertConfig}
            alerts={streamerAlerts}
            selectedAudioOutputId={selectedAudioOutputId}
            audioOutputs={audioOutputs}
            onUpdateDonationGoal={(patch) =>
              setDonationGoal((prev) => ({ ...prev, ...patch }))
            }
            onUpdateChatAlertConfig={(patch) =>
              setChatAlertConfig((prev) => ({ ...prev, ...patch }))
            }
            onTriggerAlert={handleTriggerAlert}
            onReplayAlert={showAlertOnCanvasAndAudio}
            onClearAlerts={() => setStreamerAlerts([])}
            onToggleOverlaysHidden={handleToggleOverlays}
            onToggleOverlayLayer={handleToggleStreamerOverlayLayer}
            onActivateStreamPreset={handleActivateStreamPreset}
            onNavigateOverlays={() => setActiveTab('overlays')}
            streamPlatforms={streamPlatforms}
            streamBroadcastConfig={streamBroadcastConfig}
            isStreamingLive={isStreamingLive}
            streamDurationSec={streamDurationSec}
            isVerifyingTargets={isVerifyingTargets}
            targetDiagnostics={targetDiagnostics}
            ffmpegAvailable={ffmpegAvailable}
            isTauriEnv={isTauriEnv}
            ffmpeg={ffmpegComponent}
            streamStatusMessage={streamStatusMessage}
            streamError={streamError}
            twitchChatConnected={twitchChatConnected}
            onUpdatePlatform={handleUpdatePlatform}
            onUpdateBroadcastConfig={(patch) =>
              setStreamBroadcastConfig((prev) => ({ ...prev, ...patch }))
            }
            onVerifyTargets={handleVerifyStreamTargets}
            onToggleLiveStream={handleToggleLiveStream}
            onToggleTwitchChat={handleToggleTwitchChat}
            onExportStreamLog={handleExportStreamLog}
            onCopyStreamLog={handleCopyStreamLog}
            hasCaptureSignal={hasCaptureSignal}
            screenShareState={screenShareState}
            onUpdateScreenSharePrefs={handleScreenShareChange}
            onStartScreenShare={handleStartScreenShare}
            onStopScreenShare={handleStopScreenShare}
            facecamConfig={facecamConfig}
            facecamStatus={facecamStatus}
            videoDevices={detectedVideoDevices}
            onUpdateFacecam={(patch) =>
              setFacecamConfig((prev) => ({ ...prev, ...patch }))
            }
            onNavigateStudio={() => setActiveTab('studio')}
          />
        )}

        {activeTab === 'overlays' && (
          <OverlaysView
            overlays={overlays}
            telemetry={telemetry}
            overlaysHidden={overlaysHidden}
            onToggleOverlaysHidden={handleToggleOverlays}
            onAddOverlay={(ov) => setOverlays((prev) => [...prev, ov])}
            onUpdateOverlay={(id, patch) =>
              setOverlays((prev) =>
                prev.map((ov) => (ov.id === id ? { ...ov, ...patch } : ov))
              )
            }
            onDeleteOverlay={(id) =>
              setOverlays((prev) => prev.filter((ov) => ov.id !== id))
            }
            onResetAllOverlays={() => setOverlays(DEFAULT_OVERLAYS)}
          />
        )}

        {activeTab === 'recording' && (
          <RecordingView
            config={recordingConfig}
            captureProfile={captureProfile}
            audioQuality={audioQuality}
            audioCapabilities={audioCapabilities}
            isRecording={isRecording}
            recordingDurationSec={recordingDurationSec}
            hasDirectoryHandle={hasDirectoryHandle}
            sessions={recordingSessions}
            onUpdateConfig={(patch) =>
              setRecordingConfig((prev) => ({ ...prev, ...patch }))
            }
            onUpdateCaptureProfile={(patch) =>
              setCaptureProfile((prev) => ({ ...prev, ...patch }))
            }
            onUpdateAudioQuality={(patch) =>
              setAudioQuality((prev) => ({ ...prev, ...patch }))
            }
            onResetAudioQuality={() =>
              setAudioQuality({ ...DEFAULT_AUDIO_QUALITY_CONFIG })
            }
            onDirectoryHandleSelected={(handle, dirName) => {
              directoryHandleRef.current = handle;
              setHasDirectoryHandle(true);
              setRecordingConfig((prev) => ({ ...prev, outputDir: dirName }));
            }}
            onToggleRecording={handleToggleRecording}
            onDeleteSession={(id) =>
              setRecordingSessions((prev) => prev.filter((s) => s.id !== id))
            }
            onResetCaptureProfile={() =>
              setCaptureProfile((prev) => ({
                ...prev,
                resolution: DEFAULT_CAPTURE_PROFILE.resolution,
                fps: DEFAULT_CAPTURE_PROFILE.fps,
                pixelFormat: DEFAULT_CAPTURE_PROFILE.pixelFormat,
              }))
            }
            onResetRecordingPaths={() => {
              directoryHandleRef.current = null;
              setHasDirectoryHandle(false);
              setRecordingConfig((prev) => ({
                ...prev,
                outputDir: DEFAULT_RECORDING_CONFIG.outputDir,
                filenamePattern: DEFAULT_RECORDING_CONFIG.filenamePattern,
                splitAudioTracks: DEFAULT_RECORDING_CONFIG.splitAudioTracks,
              }));
            }}
            onResetRecordingQuality={() => {
              setRecordingConfig((prev) => ({
                ...prev,
                format: DEFAULT_RECORDING_CONFIG.format,
                qualityPreset: DEFAULT_RECORDING_CONFIG.qualityPreset,
                bitrateKbps: DEFAULT_RECORDING_CONFIG.bitrateKbps,
              }));
              setAudioQuality({ ...DEFAULT_AUDIO_QUALITY_CONFIG });
            }}
            onResetAllRecording={() => {
              directoryHandleRef.current = null;
              setHasDirectoryHandle(false);
              setCaptureProfile((prev) => ({
                ...DEFAULT_CAPTURE_PROFILE,
                audioDelayMs: prev.audioDelayMs,
              }));
              setRecordingConfig({ ...DEFAULT_RECORDING_CONFIG });
              setAudioQuality({ ...DEFAULT_AUDIO_QUALITY_CONFIG });
            }}
          />
        )}

        {activeTab === 'audio' && (
          <AudioSettingsView
            hdmiGain={hdmiGain}
            hdmiMuted={hdmiMuted}
            hdmiMonitor={hdmiMonitor}
            audioDelayMs={captureProfile.audioDelayMs}
            audioInputs={audioInputs}
            selectedAudioInputId={selectedAudioInputId}
            audioInputStatus={audioInputStatus}
            micConfig={micConfig}
            micStatus={micStatus}
            audioOutputs={audioOutputs}
            selectedAudioOutputId={selectedAudioOutputId}
            audioOutputStatus={audioOutputStatus}
            isScanningOutputs={isScanningOutputs}
            audioQuality={audioQuality}
            recordingFormat={recordingConfig.format}
            audioMeterLevels={audioMeterLevels}
            onUpdateAudioQuality={(patch) =>
              setAudioQuality((prev) => ({ ...prev, ...patch }))
            }
            onSwitchRecordingToMkv={() =>
              setRecordingConfig((prev) => ({ ...prev, format: 'mkv' }))
            }
            onChangeHdmiGain={setHdmiGain}
            onToggleHdmiMute={() => setHdmiMuted((v) => !v)}
            onToggleHdmiMonitor={() => setHdmiMonitor((v) => !v)}
            onChangeAudioDelay={(ms) =>
              setCaptureProfile((prev) => ({ ...prev, audioDelayMs: ms }))
            }
            onSelectAudioInput={setSelectedAudioInputId}
            onUpdateMicConfig={(patch) =>
              setMicConfig((prev) => ({ ...prev, ...patch }))
            }
            onSelectAudioOutput={setSelectedAudioOutputId}
            onVerifyAudioOutputs={() => scanAudioDevices(true)}
            onResetAllAudio={() => {
              setHdmiGain(90);
              setHdmiMuted(false);
              setHdmiMonitor(true);
              const preferredIn = audioInputs.find((d) => d.isElgato);
              setSelectedAudioInputId(preferredIn?.deviceId ?? '');
              setMicConfig({ ...DEFAULT_MIC_CONFIG });
              setSelectedAudioOutputId('default');
              setCaptureProfile((prev) => ({ ...prev, audioDelayMs: 0 }));
              setAudioQuality({ ...DEFAULT_AUDIO_QUALITY_CONFIG });
            }}
          />
        )}

        {activeTab === 'gallery' && (
          <MediaGalleryView
            items={galleryItems}
            outputDir={recordingConfig.outputDir}
            onRenameItem={handleRenameGalleryItem}
            onUpdateTrim={handleUpdateGalleryTrim}
            onAddTrimmedClip={handleAddGalleryItem}
            onDeleteItem={handleDeleteGalleryItem}
            onOpenStudio={() => setActiveTab('studio')}
          />
        )}
          </Suspense>
        )}
      </main>

      {shortcutsModalOpen && (
        <Suspense fallback={null}>
          <ShortcutsModal
            open={shortcutsModalOpen}
            onClose={() => setShortcutsModalOpen(false)}
            hotkeyBindings={hotkeyBindings}
            onUpdateHotkey={(action, binding) =>
              setHotkeyBindings((prev) => ({ ...prev, [action]: binding }))
            }
            onApplyPreset={handleApplyHotkeyPreset}
            onResetHotkeys={() => {
              setHotkeyBindings({ ...DEFAULT_HOTKEY_BINDINGS });
              showHotkeyNotice('Atalhos redefinidos para o padrão CapiView (OBS)');
            }}
          />
        </Suspense>
      )}

      {backupModalOpen && (
        <Suspense fallback={null}>
          <SettingsBackupModal
            open={backupModalOpen}
            onClose={() => setBackupModalOpen(false)}
            getCurrentSnapshot={getCurrentSettingsSnapshot}
            onSaveAllNow={handleSaveAllSettingsNow}
            onApplyBackup={handleApplySettingsBackup}
            lastSavedAt={lastBackupSavedAt}
          />
        </Suspense>
      )}
    </div>
  );
}
