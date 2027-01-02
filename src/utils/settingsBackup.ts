import { sanitizeMonitorAudio, type MonitorAudioConfig } from './monitorAudio';
import { migrateStudioEnhancements } from './studioLogic';
import type {
  AudioLimiterConfig,
  AudioQualityConfig,
  CaptureProfile,
  ConsoleGameProfile,
  FacecamConfig,
  FrameGenConfig,
  HotkeyBindings,
  ImageAdjustmentConfig,
  MicInputConfig,
  RecordingConfig,
  StudioEnhancementsConfig,
  VideoCropConfig,
  VideoFitMode,
} from '../types/studio';
import { sanitizeTranslationConfig, type TranslationConfig } from './gameTranslation';
import {
  DEFAULT_AUDIO_LIMITER_CONFIG,
  DEFAULT_AUDIO_QUALITY_CONFIG,
  DEFAULT_CAPTURE_PROFILE,
  DEFAULT_CONSOLE_PROFILES,
  DEFAULT_FACECAM_CONFIG,
  DEFAULT_FRAME_GEN_CONFIG,
  DEFAULT_HOTKEY_BINDINGS,
  DEFAULT_IMAGE_CONFIG,
  DEFAULT_MIC_CONFIG,
  DEFAULT_RECORDING_CONFIG,
  DEFAULT_STUDIO_ENHANCEMENTS,
  DEFAULT_VIDEO_CROP_CONFIG,
} from './defaultState';

export const CAPIVIEW_BACKUP_SCHEMA = 'capiview.settings.backup';
/** v2: sem transmissão/sobreposições. Backups v1 continuam abrindo (essas seções são ignoradas). */
export const CAPIVIEW_BACKUP_VERSION = 2;

export type BackupCategoryId = 'recording' | 'audio' | 'studio';

export const ALL_BACKUP_CATEGORIES: BackupCategoryId[] = [
  'recording',
  'audio',
  'studio',
];

export interface RecordingBackupSection {
  recordingConfig: RecordingConfig;
}

export interface AudioBackupSection {
  hdmiGain: number;
  hdmiMuted: boolean;
  hdmiMonitor: boolean;
  selectedAudioInputId: string;
  selectedAudioOutputId: string;
  micConfig: MicInputConfig;
  audioQuality: AudioQualityConfig;
  audioLimiterConfig: AudioLimiterConfig;
  /** Modo Noite e equalizador do som do monitor (backups antigos não têm). */
  monitorAudio?: MonitorAudioConfig;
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
  facecamConfig: FacecamConfig;
  hotkeyBindings: HotkeyBindings;
  perfOverlayVisible: boolean;
  /** Tradução de jogos: glossário pessoal, estilo da legenda, região e frequência. */
  translationConfig?: TranslationConfig;
}

export interface CapiViewSettingsSnapshot {
  recording?: RecordingBackupSection;
  audio?: AudioBackupSection;
  studio?: StudioBackupSection;
}

export interface CapiViewBackupFile {
  schema: typeof CAPIVIEW_BACKUP_SCHEMA;
  version: number;
  app: 'CapiView';
  exportedAt: string;
  categories: BackupCategoryId[];
  settings: CapiViewSettingsSnapshot;
}

export interface ParsedBackupSummary {
  exportedAt: string;
  version: number;
  availableCategories: BackupCategoryId[];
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
  exportedAt?: string;
}): CapiViewBackupFile {
  const selected = (params.categories && params.categories.length > 0
    ? params.categories
    : ALL_BACKUP_CATEGORIES
  ).filter((cat, idx, arr) => ALL_BACKUP_CATEGORIES.includes(cat) && arr.indexOf(cat) === idx);

  const settings: CapiViewSettingsSnapshot = {};

  if (selected.includes('recording')) {
    settings.recording = {
      recordingConfig: { ...params.snapshot.recording.recordingConfig },
    };
  }

  if (selected.includes('audio')) {
    settings.audio = {
      ...params.snapshot.audio,
      micConfig: { ...params.snapshot.audio.micConfig },
      audioQuality: { ...params.snapshot.audio.audioQuality },
      audioLimiterConfig: { ...params.snapshot.audio.audioLimiterConfig },
      ...(params.snapshot.audio.monitorAudio
        ? { monitorAudio: { ...params.snapshot.audio.monitorAudio } }
        : {}),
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
      facecamConfig: { ...params.snapshot.studio.facecamConfig },
      hotkeyBindings: { ...params.snapshot.studio.hotkeyBindings },
      ...(params.snapshot.studio.translationConfig
        ? { translationConfig: { ...params.snapshot.studio.translationConfig } }
        : {}),
    };
  }

  return {
    schema: CAPIVIEW_BACKUP_SCHEMA,
    version: CAPIVIEW_BACKUP_VERSION,
    app: 'CapiView',
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    categories: selected,
    settings,
  };
}

function sanitizeRecordingSection(raw: unknown): RecordingBackupSection | undefined {
  if (!isPlainObject(raw)) return undefined;
  return {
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
    audioQuality: isPlainObject(raw.audioQuality)
      ? { ...DEFAULT_AUDIO_QUALITY_CONFIG, ...(raw.audioQuality as Partial<AudioQualityConfig>) }
      : { ...DEFAULT_AUDIO_QUALITY_CONFIG },
    audioLimiterConfig: isPlainObject(raw.audioLimiterConfig)
      ? {
          ...DEFAULT_AUDIO_LIMITER_CONFIG,
          ...(raw.audioLimiterConfig as Partial<AudioLimiterConfig>),
        }
      : { ...DEFAULT_AUDIO_LIMITER_CONFIG },
    monitorAudio: sanitizeMonitorAudio(raw.monitorAudio),
    audioDelayMs: delayMs,
  };
}

/** Junta os atalhos salvos aos padrões, ignorando ações que não existem mais (transmissão, cenas, sobreposições). */
export function sanitizeHotkeyBindings(raw: unknown): HotkeyBindings {
  const merged: HotkeyBindings = { ...DEFAULT_HOTKEY_BINDINGS };
  if (!isPlainObject(raw)) return merged;
  for (const id of Object.keys(DEFAULT_HOTKEY_BINDINGS) as Array<keyof HotkeyBindings>) {
    const value = raw[id];
    if (typeof value === 'string') merged[id] = value;
  }
  return merged;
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
          ...migrateStudioEnhancements(raw.studioEnhancements as Partial<StudioEnhancementsConfig>),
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
    facecamConfig: isPlainObject(raw.facecamConfig)
      ? { ...DEFAULT_FACECAM_CONFIG, ...(raw.facecamConfig as Partial<FacecamConfig>) }
      : { ...DEFAULT_FACECAM_CONFIG },
    hotkeyBindings: sanitizeHotkeyBindings(raw.hotkeyBindings),
    ...(isPlainObject(raw.translationConfig)
      ? { translationConfig: sanitizeTranslationConfig(raw.translationConfig) }
      : {}),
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
  // Backups antigos (v1) guardavam a gravação na seção "streaming" e a facecam em "overlays":
  // aproveitamos só essas duas partes; plataformas, chaves e sobreposições são descartadas.
  const legacyStreaming = isPlainObject(rawSettings.streaming) ? rawSettings.streaming : null;
  const legacyOverlays = isPlainObject(rawSettings.overlays) ? rawSettings.overlays : null;
  const recording = sanitizeRecordingSection(rawSettings.recording ?? legacyStreaming);
  const audio = sanitizeAudioSection(rawSettings.audio);
  const rawStudio = isPlainObject(rawSettings.studio)
    ? {
        ...(legacyOverlays?.facecamConfig ? { facecamConfig: legacyOverlays.facecamConfig } : {}),
        ...rawSettings.studio,
      }
    : rawSettings.studio;
  const studio = sanitizeStudioSection(rawStudio);

  const availableCategories: BackupCategoryId[] = [];
  if (recording) availableCategories.push('recording');
  if (audio) availableCategories.push('audio');
  if (studio) availableCategories.push('studio');

  if (availableCategories.length === 0) {
    return {
      ok: false,
      error: 'O arquivo de backup não contém nenhuma seção de configurações válida.',
    };
  }

  const exportedAt =
    typeof parsed.exportedAt === 'string' && parsed.exportedAt.trim()
      ? parsed.exportedAt
      : new Date().toISOString();

  const backup: CapiViewBackupFile = {
    schema: CAPIVIEW_BACKUP_SCHEMA,
    version,
    app: 'CapiView',
    exportedAt,
    categories: availableCategories,
    settings: {
      ...(recording ? { recording } : {}),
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
      availableCategories,
      hasCustomAudio: Boolean(audio),
      consoleProfileCount: studio?.consoleProfiles.length ?? 0,
    },
  };
}
