import type {
  AudioLimiterConfig,
  AudioQualityConfig,
  CaptureProfile,
  ChatAlertConfig,
  ConsoleGameProfile,
  DonationGoalConfig,
  FacecamConfig,
  FrameGenConfig,
  HotkeyBindings,
  ImageAdjustmentConfig,
  MicInputConfig,
  RecordingConfig,
  ShareAudioConfig,
  StreamBroadcastConfig,
  StreamerAlertEvent,
  StreamPlatformConfig,
  StudioEnhancementsConfig,
  TextOverlay,
  VideoCropConfig,
  VideoFitMode,
} from '../types/studio';
import {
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
} from './defaultState';

export const CAPIVIEW_BACKUP_SCHEMA = 'capiview.settings.backup';
export const CAPIVIEW_BACKUP_VERSION = 1;

export type BackupCategoryId = 'overlays' | 'streaming' | 'audio' | 'studio';

export const ALL_BACKUP_CATEGORIES: BackupCategoryId[] = [
  'overlays',
  'streaming',
  'audio',
  'studio',
];

export interface OverlaysBackupSection {
  overlays: TextOverlay[];
  overlaysHidden: boolean;
  donationGoal: DonationGoalConfig;
  chatAlertConfig: ChatAlertConfig;
  streamerAlerts: StreamerAlertEvent[];
  facecamConfig: FacecamConfig;
}

export interface StreamingBackupSection {
  streamPlatforms: StreamPlatformConfig[];
  streamBroadcastConfig: StreamBroadcastConfig;
  recordingConfig: RecordingConfig;
}

export interface AudioBackupSection {
  hdmiGain: number;
  hdmiMuted: boolean;
  hdmiMonitor: boolean;
  selectedAudioInputId: string;
  selectedAudioOutputId: string;
  micConfig: MicInputConfig;
  shareConfig: ShareAudioConfig;
  audioQuality: AudioQualityConfig;
  audioLimiterConfig: AudioLimiterConfig;
  audioDelayMs: number;
}

export interface StudioBackupSection {
  captureProfile: CaptureProfile;
  fitMode: VideoFitMode;
  hdrEnabled: boolean;
  imageConfig: ImageAdjustmentConfig;
  frameGenConfig: FrameGenConfig;
  studioEnhancements: StudioEnhancementsConfig;
  consoleProfiles: ConsoleGameProfile[];
  activeConsoleProfileId: string | null;
  cropConfig: VideoCropConfig;
  hotkeyBindings: HotkeyBindings;
  telemetrySidebarOpen: boolean;
  perfOverlayVisible: boolean;
}

export interface CapiViewSettingsSnapshot {
  overlays?: OverlaysBackupSection;
  streaming?: StreamingBackupSection;
  audio?: AudioBackupSection;
  studio?: StudioBackupSection;
}

export interface CapiViewBackupFile {
  schema: typeof CAPIVIEW_BACKUP_SCHEMA;
  version: number;
  app: 'CapiView';
  exportedAt: string;
  includesSecrets: boolean;
  categories: BackupCategoryId[];
  settings: CapiViewSettingsSnapshot;
}

export interface ParsedBackupSummary {
  exportedAt: string;
  version: number;
  includesSecrets: boolean;
  availableCategories: BackupCategoryId[];
  overlayCount: number;
  configuredPlatformCount: number;
  enabledPlatformCount: number;
  hasCustomAudio: boolean;
  consoleProfileCount: number;
}

export interface ParseBackupResult {
  ok: boolean;
  error?: string;
  backup?: CapiViewBackupFile;
  summary?: ParsedBackupSummary;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function buildBackupFileName(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  return `CapiView_Backup_${y}-${m}-${d}_${hh}-${mm}.json`;
}

export function createSettingsBackupFile(params: {
  snapshot: Required<CapiViewSettingsSnapshot>;
  categories?: BackupCategoryId[];
  includeSecrets?: boolean;
  exportedAt?: string;
}): CapiViewBackupFile {
  const includeSecrets = params.includeSecrets ?? true;
  const selected = (params.categories && params.categories.length > 0
    ? params.categories
    : ALL_BACKUP_CATEGORIES
  ).filter((cat, idx, arr) => ALL_BACKUP_CATEGORIES.includes(cat) && arr.indexOf(cat) === idx);

  const settings: CapiViewSettingsSnapshot = {};

  if (selected.includes('overlays')) {
    settings.overlays = {
      overlays: params.snapshot.overlays.overlays.map((item) => ({ ...item })),
      overlaysHidden: Boolean(params.snapshot.overlays.overlaysHidden),
      donationGoal: { ...params.snapshot.overlays.donationGoal },
      chatAlertConfig: { ...params.snapshot.overlays.chatAlertConfig },
      streamerAlerts: params.snapshot.overlays.streamerAlerts.map((item) => ({ ...item })),
      facecamConfig: { ...params.snapshot.overlays.facecamConfig },
    };
  }

  if (selected.includes('streaming')) {
    settings.streaming = {
      streamPlatforms: params.snapshot.streaming.streamPlatforms.map((platform) =>
        includeSecrets
          ? { ...platform }
          : {
              ...platform,
              streamKey: '',
              accessToken: '',
              clientId: '',
            }
      ),
      streamBroadcastConfig: { ...params.snapshot.streaming.streamBroadcastConfig },
      recordingConfig: { ...params.snapshot.streaming.recordingConfig },
    };
  }

  if (selected.includes('audio')) {
    settings.audio = {
      ...params.snapshot.audio,
      micConfig: { ...params.snapshot.audio.micConfig },
      shareConfig: { ...params.snapshot.audio.shareConfig },
      audioQuality: { ...params.snapshot.audio.audioQuality },
      audioLimiterConfig: { ...params.snapshot.audio.audioLimiterConfig },
    };
  }

  if (selected.includes('studio')) {
    settings.studio = {
      ...params.snapshot.studio,
      captureProfile: { ...params.snapshot.studio.captureProfile },
      imageConfig: { ...params.snapshot.studio.imageConfig },
      frameGenConfig: { ...params.snapshot.studio.frameGenConfig },
      studioEnhancements: { ...params.snapshot.studio.studioEnhancements },
      consoleProfiles: params.snapshot.studio.consoleProfiles.map((p) => ({
        ...p,
        captureProfile: { ...p.captureProfile },
        imageConfig: { ...p.imageConfig },
        cropConfig: { ...p.cropConfig },
      })),
      cropConfig: { ...params.snapshot.studio.cropConfig },
      hotkeyBindings: { ...params.snapshot.studio.hotkeyBindings },
    };
  }

  return {
    schema: CAPIVIEW_BACKUP_SCHEMA,
    version: CAPIVIEW_BACKUP_VERSION,
    app: 'CapiView',
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    includesSecrets: includeSecrets && selected.includes('streaming'),
    categories: selected,
    settings,
  };
}

function sanitizeOverlaysSection(raw: unknown): OverlaysBackupSection | undefined {
  if (!isPlainObject(raw)) return undefined;
  const rawOverlays = Array.isArray(raw.overlays)
    ? raw.overlays
        .filter((item): item is Record<string, unknown> => isPlainObject(item))
        .map((item, idx) => ({
          ...DEFAULT_OVERLAYS[0],
          ...item,
          id: typeof item.id === 'string' && item.id.trim() ? item.id : `ov-imported-${idx + 1}`,
          label: typeof item.label === 'string' ? item.label : `Camada ${idx + 1}`,
          text: typeof item.text === 'string' ? item.text : '',
          visible: typeof item.visible === 'boolean' ? item.visible : true,
        }))
    : DEFAULT_OVERLAYS;

  const rawAlerts = Array.isArray(raw.streamerAlerts)
    ? raw.streamerAlerts.filter((item): item is StreamerAlertEvent => isPlainObject(item))
    : DEFAULT_STREAMER_ALERTS;

  return {
    overlays: rawOverlays,
    overlaysHidden: typeof raw.overlaysHidden === 'boolean' ? raw.overlaysHidden : true,
    donationGoal: isPlainObject(raw.donationGoal)
      ? { ...DEFAULT_DONATION_GOAL, ...(raw.donationGoal as Partial<DonationGoalConfig>) }
      : { ...DEFAULT_DONATION_GOAL },
    chatAlertConfig: isPlainObject(raw.chatAlertConfig)
      ? { ...DEFAULT_CHAT_ALERT_CONFIG, ...(raw.chatAlertConfig as Partial<ChatAlertConfig>) }
      : { ...DEFAULT_CHAT_ALERT_CONFIG },
    streamerAlerts: rawAlerts,
    facecamConfig: isPlainObject(raw.facecamConfig)
      ? { ...DEFAULT_FACECAM_CONFIG, ...(raw.facecamConfig as Partial<FacecamConfig>) }
      : { ...DEFAULT_FACECAM_CONFIG },
  };
}

function sanitizeStreamingSection(raw: unknown): StreamingBackupSection | undefined {
  if (!isPlainObject(raw)) return undefined;
  const rawPlatforms = Array.isArray(raw.streamPlatforms) ? raw.streamPlatforms : [];
  const mergedPlatforms = DEFAULT_STREAM_PLATFORMS.map((def) => {
    const match = rawPlatforms.find(
      (item): item is Partial<StreamPlatformConfig> => isPlainObject(item) && item.id === def.id
    );
    return match ? { ...def, ...match, id: def.id } : { ...def };
  });

  return {
    streamPlatforms: mergedPlatforms,
    streamBroadcastConfig: isPlainObject(raw.streamBroadcastConfig)
      ? {
          ...DEFAULT_STREAM_BROADCAST_CONFIG,
          ...(raw.streamBroadcastConfig as Partial<StreamBroadcastConfig>),
        }
      : { ...DEFAULT_STREAM_BROADCAST_CONFIG },
    recordingConfig: isPlainObject(raw.recordingConfig)
      ? { ...DEFAULT_RECORDING_CONFIG, ...(raw.recordingConfig as Partial<RecordingConfig>) }
      : { ...DEFAULT_RECORDING_CONFIG },
  };
}

function sanitizeAudioSection(raw: unknown): AudioBackupSection | undefined {
  if (!isPlainObject(raw)) return undefined;
  const gain = typeof raw.hdmiGain === 'number' && Number.isFinite(raw.hdmiGain)
    ? Math.min(150, Math.max(0, Math.round(raw.hdmiGain)))
    : 90;
  const delayMs = typeof raw.audioDelayMs === 'number' && Number.isFinite(raw.audioDelayMs)
    ? Math.min(500, Math.max(-200, Math.round(raw.audioDelayMs)))
    : DEFAULT_CAPTURE_PROFILE.audioDelayMs;
  const rawShare = isPlainObject(raw.shareConfig) ? raw.shareConfig : {};
  const audioInputId = typeof raw.selectedAudioInputId === 'string' ? raw.selectedAudioInputId : '';

  return {
    hdmiGain: gain,
    hdmiMuted: typeof raw.hdmiMuted === 'boolean' ? raw.hdmiMuted : false,
    hdmiMonitor: typeof raw.hdmiMonitor === 'boolean' ? raw.hdmiMonitor : true,
    selectedAudioInputId:
      audioInputId === 'default' || audioInputId === 'communications' ? '' : audioInputId,
    selectedAudioOutputId:
      typeof raw.selectedAudioOutputId === 'string' && raw.selectedAudioOutputId.trim()
        ? raw.selectedAudioOutputId
        : 'default',
    micConfig: isPlainObject(raw.micConfig)
      ? { ...DEFAULT_MIC_CONFIG, ...(raw.micConfig as Partial<MicInputConfig>) }
      : { ...DEFAULT_MIC_CONFIG },
    shareConfig: {
      enabled: Boolean(rawShare.enabled),
      mode: rawShare.mode === 'teamspeak' ? 'teamspeak' : 'stream',
      outputId: typeof rawShare.outputId === 'string' ? rawShare.outputId : '',
      gain:
        typeof rawShare.gain === 'number' && Number.isFinite(rawShare.gain)
          ? Math.min(150, Math.max(0, Math.round(rawShare.gain)))
          : 85,
    },
    audioQuality: isPlainObject(raw.audioQuality)
      ? { ...DEFAULT_AUDIO_QUALITY_CONFIG, ...(raw.audioQuality as Partial<AudioQualityConfig>) }
      : { ...DEFAULT_AUDIO_QUALITY_CONFIG },
    audioLimiterConfig: isPlainObject(raw.audioLimiterConfig)
      ? {
          ...DEFAULT_AUDIO_LIMITER_CONFIG,
          ...(raw.audioLimiterConfig as Partial<AudioLimiterConfig>),
        }
      : { ...DEFAULT_AUDIO_LIMITER_CONFIG },
    audioDelayMs: delayMs,
  };
}

function sanitizeStudioSection(raw: unknown): StudioBackupSection | undefined {
  if (!isPlainObject(raw)) return undefined;
  const rawConsoleProfiles = Array.isArray(raw.consoleProfiles)
    ? raw.consoleProfiles.filter((item): item is ConsoleGameProfile => isPlainObject(item))
    : DEFAULT_CONSOLE_PROFILES;

  return {
    captureProfile: isPlainObject(raw.captureProfile)
      ? { ...DEFAULT_CAPTURE_PROFILE, ...(raw.captureProfile as Partial<CaptureProfile>) }
      : { ...DEFAULT_CAPTURE_PROFILE },
    fitMode: raw.fitMode === 'contain' ? 'contain' : 'cover',
    hdrEnabled: typeof raw.hdrEnabled === 'boolean' ? raw.hdrEnabled : false,
    imageConfig: isPlainObject(raw.imageConfig)
      ? { ...DEFAULT_IMAGE_CONFIG, ...(raw.imageConfig as Partial<ImageAdjustmentConfig>) }
      : { ...DEFAULT_IMAGE_CONFIG },
    frameGenConfig: isPlainObject(raw.frameGenConfig)
      ? { ...DEFAULT_FRAME_GEN_CONFIG, ...(raw.frameGenConfig as Partial<FrameGenConfig>) }
      : { ...DEFAULT_FRAME_GEN_CONFIG },
    studioEnhancements: isPlainObject(raw.studioEnhancements)
      ? {
          ...DEFAULT_STUDIO_ENHANCEMENTS,
          ...(raw.studioEnhancements as Partial<StudioEnhancementsConfig>),
        }
      : { ...DEFAULT_STUDIO_ENHANCEMENTS },
    consoleProfiles:
      rawConsoleProfiles.length > 0 ? rawConsoleProfiles : DEFAULT_CONSOLE_PROFILES,
    activeConsoleProfileId:
      typeof raw.activeConsoleProfileId === 'string' || raw.activeConsoleProfileId === null
        ? raw.activeConsoleProfileId
        : DEFAULT_CONSOLE_PROFILES[0].id,
    cropConfig: isPlainObject(raw.cropConfig)
      ? { ...DEFAULT_VIDEO_CROP_CONFIG, ...(raw.cropConfig as Partial<VideoCropConfig>) }
      : { ...DEFAULT_VIDEO_CROP_CONFIG },
    hotkeyBindings: isPlainObject(raw.hotkeyBindings)
      ? { ...DEFAULT_HOTKEY_BINDINGS, ...(raw.hotkeyBindings as Partial<HotkeyBindings>) }
      : { ...DEFAULT_HOTKEY_BINDINGS },
    telemetrySidebarOpen:
      typeof raw.telemetrySidebarOpen === 'boolean' ? raw.telemetrySidebarOpen : true,
    perfOverlayVisible:
      typeof raw.perfOverlayVisible === 'boolean' ? raw.perfOverlayVisible : true,
  };
}

export function parseSettingsBackup(rawText: string): ParseBackupResult {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: 'O arquivo selecionado está vazio.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'Arquivo JSON inválido ou corrompido. Selecione um backup exportado pelo CapiView.',
    };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Formato de backup não reconhecido.' };
  }

  if (parsed.schema !== CAPIVIEW_BACKUP_SCHEMA || !isPlainObject(parsed.settings)) {
    return {
      ok: false,
      error: 'Este arquivo JSON não é um backup válido de configurações do CapiView.',
    };
  }

  const version = typeof parsed.version === 'number' ? parsed.version : 1;
  if (version > CAPIVIEW_BACKUP_VERSION) {
    return {
      ok: false,
      error: `Este backup foi criado em uma versão mais nova do CapiView (v${version}). Atualize o aplicativo antes de importar.`,
    };
  }

  const rawSettings = parsed.settings;
  const overlays = sanitizeOverlaysSection(rawSettings.overlays);
  const streaming = sanitizeStreamingSection(rawSettings.streaming);
  const audio = sanitizeAudioSection(rawSettings.audio);
  const studio = sanitizeStudioSection(rawSettings.studio);

  const availableCategories: BackupCategoryId[] = [];
  if (overlays) availableCategories.push('overlays');
  if (streaming) availableCategories.push('streaming');
  if (audio) availableCategories.push('audio');
  if (studio) availableCategories.push('studio');

  if (availableCategories.length === 0) {
    return {
      ok: false,
      error: 'O arquivo de backup não contém nenhuma seção de configurações válida.',
    };
  }

  const configuredPlatformCount = streaming
    ? streaming.streamPlatforms.filter((p) => p.streamKey.trim().length > 0).length
    : 0;
  const enabledPlatformCount = streaming
    ? streaming.streamPlatforms.filter((p) => p.enabled).length
    : 0;

  const exportedAt =
    typeof parsed.exportedAt === 'string' && parsed.exportedAt.trim()
      ? parsed.exportedAt
      : new Date().toISOString();

  const backup: CapiViewBackupFile = {
    schema: CAPIVIEW_BACKUP_SCHEMA,
    version,
    app: 'CapiView',
    exportedAt,
    includesSecrets: Boolean(parsed.includesSecrets) || configuredPlatformCount > 0,
    categories: availableCategories,
    settings: {
      ...(overlays ? { overlays } : {}),
      ...(streaming ? { streaming } : {}),
      ...(audio ? { audio } : {}),
      ...(studio ? { studio } : {}),
    },
  };

  return {
    ok: true,
    backup,
    summary: {
      exportedAt,
      version,
      includesSecrets: backup.includesSecrets,
      availableCategories,
      overlayCount: overlays?.overlays.length ?? 0,
      configuredPlatformCount,
      enabledPlatformCount,
      hasCustomAudio: Boolean(audio),
      consoleProfileCount: studio?.consoleProfiles.length ?? 0,
    },
  };
}
