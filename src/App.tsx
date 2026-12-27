import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { checkForUpdate, RELEASES_PAGE, type UpdateInfo } from './utils/updateCheck';
import { PreviewCanvas } from './components/PreviewCanvas';
import { StatusBar } from './components/StatusBar';
import { useFreeStorage } from './hooks/useFreeStorage';
import { describeAudioFormat, formatSignalShort } from './utils/headerStatus';
import { HeaderReadout, TopBar } from './components/TopBar';
import { useDebouncedValue } from './hooks/useDebouncedValue';
import { useSystemPerformance } from './hooks/useSystemPerformance';
import { useAppUpdater } from './hooks/useAppUpdater';
import AppVersionBadge from './components/AppVersionBadge';
import { describeInstallError, formatVersion } from './utils/appUpdate';
import {
  canSaveToDisk,
  describeSavedFolder,
  fileToAssetUrl,
  listMediaFiles,
  renameMediaFile,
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
  type TranslationConfig,
} from './utils/gameTranslation';

const AudioSettingsView = lazy(() =>
  import('./components/AudioSettingsView').then((m) => ({ default: m.AudioSettingsView }))
);
const MediaGalleryView = lazy(() =>
  import('./components/MediaGalleryView').then((m) => ({ default: m.MediaGalleryView }))
);
const RecordingView = lazy(() =>
  import('./components/RecordingView').then((m) => ({ default: m.RecordingView }))
);
const SettingsView = lazy(() => import('./components/SettingsView'));
const ShortcutsModal = lazy(() =>
  import('./components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal }))
);
const SettingsBackupModal = lazy(() =>
  import('./components/SettingsBackupModal').then((m) => ({ default: m.SettingsBackupModal }))
);
import type {
  AudioHardwareCapabilities,
  AudioInputDevice,
  AudioLimiterConfig,
  AudioOutputDevice,
  AudioQualityConfig,
  CaptureProfile,
  ConsoleGameProfile,
  FilterPresetId,
  FacecamConfig,
  FrameGenConfig,
  GalleryMediaItem,
  HotkeyActionId,
  HotkeyBindings,
  HotkeyPresetId,
  ImageAdjustmentConfig,
  MicInputConfig,
  NavTab,
  RecordingConfig,
  RecordingSession,
  StudioEnhancementsConfig,
  StudioInspectorTab,
  StudioQuickActions,
  VideoCropConfig,
  VideoFitMode,
} from './types/studio';
import {
  DEFAULT_AUDIO_CAPABILITIES,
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
  FILTER_PRESETS,
  HOTKEY_PRESETS,
  IMAGE_PRESET_OPTIONS,
} from './utils/defaultState';
import {
  buildRecordingFileName,
  detectHdrCompatibility,
  estimateRecordingSizeMb,
  evaluateAudioCapturePlan,
  isElgatoAudioDevice,
  isLoopbackAudioInput,
  isVirtualAudioCableDevice,
  matchHotkeyEvent,
  normalizeAudioCapabilities,
  resolveFilterPresetPatch,
  snapRefreshRateHz,
  validateRecordingConfig,
  migrateFrameGenConfig,
  migrateStudioEnhancements,
  type SignalInfo,
} from './utils/studioLogic';
import {
  sanitizeHotkeyBindings,
  type BackupCategoryId,
  type CapiViewBackupFile,
  type CapiViewSettingsSnapshot,
} from './utils/settingsBackup';
import { getInvoke, getTauriInternals, isTauriApp } from './utils/tauri';

const STORAGE_KEYS = {
  captureProfile: 'pulsecast.captureProfile.v1',
  recording: 'pulsecast.recording.v2',
  fitMode: 'pulsecast.fitMode.v2',
  audioOutput: 'pulsecast.audioOutput.v1',
  audioInput: 'pulsecast.audioInput.v1',
  micConfig: 'pulsecast.micConfig.v1',
  hdrEnabled: 'pulsecast.hdrEnabled.v1',
  imageConfig: 'pulsecast.imageConfig.v1',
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

/** Chaves de versões antigas (transmissão e sobreposições). Removidas ao abrir, inclusive as Stream Keys. */
const LEGACY_STORAGE_KEYS = [
  'pulsecast.overlays.v2',
  'pulsecast.donationGoal.v1',
  'pulsecast.chatAlertConfig.v1',
  'pulsecast.streamerAlerts.v1',
  'pulsecast.streamPlatforms.v1',
  'pulsecast.streamBroadcast.v1',
];

function removeLegacyStreamSettings() {
  try {
    for (const key of LEGACY_STORAGE_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Ignora: armazenamento indisponível
  }
}

function loadSaved<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// Gravações pendentes no localStorage: no máximo uma rodada a cada 300 ms (limita o custo de
// serializar a cada mudança, ex.: arrastar um slider) e uma gravação final ao esconder/fechar a janela.
const pendingPersistWrites = new Map<string, () => void>();
let persistTimer: number | null = null;

function flushPendingPersist() {
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer);
    persistTimer = null;
  }
  const writers = [...pendingPersistWrites.values()];
  pendingPersistWrites.clear();
  for (const write of writers) write();
}

/** Descarta o que estava pendente para estas chaves (acabaram de ser gravadas direto). */
function discardPendingPersist(keys: string[]) {
  for (const key of keys) pendingPersistWrites.delete(key);
  if (pendingPersistWrites.size === 0 && persistTimer !== null) {
    window.clearTimeout(persistTimer);
    persistTimer = null;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPendingPersist);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingPersist();
  });
}

function usePersistToStorage<T>(key: string, value: T) {
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    pendingPersistWrites.set(key, () => {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Ignora erro de quota
      }
    });
    if (persistTimer === null) {
      persistTimer = window.setTimeout(flushPendingPersist, 300);
    }
  }, [key, value]);
}

function ViewLoadingFallback() {
  return (
    <div className="flex-1 flex items-center justify-center bg-[#0d121e] text-xs font-mono text-zinc-500">
      Carregando módulo...
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('studio');

  // Ao fechar o app, grava o que ainda estiver pendente no localStorage
  useEffect(() => flushPendingPersist, []);

  // Se a janela recarregou no meio de uma gravação, fecha os arquivos que ficaram abertos no app
  useEffect(() => {
    void getInvoke()?.('close_orphan_media')?.catch(() => undefined);
  }, []);

  // Apaga do navegador as configurações antigas de transmissão e sobreposições (inclui Stream Keys)
  useEffect(() => {
    removeLegacyStreamSettings();
  }, []);

  const [captureProfile, setCaptureProfile] = useState<CaptureProfile>(() =>
    loadSaved(STORAGE_KEYS.captureProfile, DEFAULT_CAPTURE_PROFILE)
  );
  const [recordingConfig, setRecordingConfig] = useState<RecordingConfig>(() =>
    loadSaved(STORAGE_KEYS.recording, DEFAULT_RECORDING_CONFIG)
  );

  const [appError, setAppError] = useState<string | null>(null);

  // Gravação Local & Sinal da Placa
  const [hasCaptureSignal, setHasCaptureSignal] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDurationSec, setRecordingDurationSec] = useState(0);
  // Início da gravação em ms: a duração salva sai daqui, não do contador de segundos (que muda a cada 1 s)
  const recordingStartedAtRef = useRef<number | null>(null);
  const [recordingSessions, setRecordingSessions] = useState<RecordingSession[]>([]);
  const [hasDirectoryHandle, setHasDirectoryHandle] = useState(false);
  const directoryHandleRef = useRef<FileSystemDirectoryHandle | null>(null);

  // Mixer de Áudio, Entradas USB, Microfone & Saídas disponíveis
  const [hdmiGain, setHdmiGain] = useState<number>(() =>
    loadSaved<number>(STORAGE_KEYS.hdmiGain, 90)
  );
  const [hdmiMuted, setHdmiMuted] = useState(false);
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

  const isTauriEnv =
    typeof window !== 'undefined' &&
    isTauriApp();

  // Taxa de quadros do monitor, sinal da placa e HDR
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
  const [measuredSourceFps, setMeasuredSourceFps] = useState(0);
  const [perfOverlayVisible, setPerfOverlayVisible] = useState<boolean>(() =>
    loadSaved<boolean>(STORAGE_KEYS.perfOverlay, true)
  );
  const [availableUpdate, setAvailableUpdate] = useState<UpdateInfo | null>(null);
  const [frameGenConfig, setFrameGenConfig] = useState<FrameGenConfig>(() => ({
    ...DEFAULT_FRAME_GEN_CONFIG,
    ...migrateFrameGenConfig(loadSaved<Partial<FrameGenConfig>>(STORAGE_KEYS.frameGen, {})),
  }));
  // A tradução sempre começa desligada ao abrir o app (é um recurso pesado); as demais opções ficam salvas.
  const [translationConfig, setTranslationConfig] = useState<TranslationConfig>(() => ({
    ...sanitizeTranslationConfig(loadSaved<unknown>(STORAGE_KEYS.translation, {})),
    enabled: false,
  }));
  const translationGrabberRef = useRef<TranslationFrameGrabber | null>(null);
  // Lidos no momento de cada leitura da tradução, sem recriar o laço a cada mudança
  const translationVisibleRef = useRef({ studio: true, recording: false });
  const translationShouldRead = useCallback(
    () =>
      translationVisibleRef.current.recording ||
      (!document.hidden && translationVisibleRef.current.studio),
    []
  );
  useGameTranslation(translationConfig, translationGrabberRef, translationShouldRead);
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
  const [audioLimiterConfig, setAudioLimiterConfig] = useState<AudioLimiterConfig>(() => ({
    ...DEFAULT_AUDIO_LIMITER_CONFIG,
    ...loadSaved<Partial<AudioLimiterConfig>>(STORAGE_KEYS.audioLimiter, {}),
  }));
  const [hotkeyBindings, setHotkeyBindings] = useState<HotkeyBindings>(() =>
    sanitizeHotkeyBindings(loadSaved<unknown>(STORAGE_KEYS.hotkeyBindings, {}))
  );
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
  usePersistToStorage(STORAGE_KEYS.perfOverlay, perfOverlayVisible);
  usePersistToStorage(STORAGE_KEYS.frameGen, frameGenConfig);
  usePersistToStorage(STORAGE_KEYS.translation, translationConfig);
  usePersistToStorage(STORAGE_KEYS.studioEnhancements, studioEnhancements);
  usePersistToStorage(STORAGE_KEYS.hdmiGain, hdmiGain);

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

      const tauriInternals = getTauriInternals();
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

  translationVisibleRef.current = { studio: activeTab === 'studio', recording: isRecording };

  // CPU/RAM do host alimentam o cabeçalho em todas as abas; o loop de FPS só roda onde o resultado é visto (Captura e Configurações)
  const { metrics: perfMetrics, cpuHistory } = useSystemPerformance(
    activeTab === 'studio' || activeTab === 'settings',
    effectiveFps,
    monitorFps,
    true
  );

  // O campo da pasta é digitado tecla a tecla: espaço livre e Galeria só consultam o disco quando o caminho assenta
  const settledOutputDir = useDebouncedValue(recordingConfig.outputDir, 700);
  const freeStorageBytes = useFreeStorage(settledOutputDir, isRecording ? 10000 : 30000);

  const finalizeRecordingSession = useCallback(
    (blob?: Blob) => {
      const startedAt = recordingStartedAtRef.current;
      recordingStartedAtRef.current = null;
      const duration = Math.max(1, startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0);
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
                // O arquivo já está no disco: passa a apontar para ele e solta o vídeo da memória
                const assetUrl = fileToAssetUrl(joinDiskPath(saved.dir, saved.fileName));
                setRecordingSessions((prev) =>
                  prev.map((s) =>
                    s.id === sessionId
                      ? { ...s, fileName: saved.fileName, outputDir: saved.dir, downloadUrl: assetUrl }
                      : s
                  )
                );
                setGalleryItems((prev) =>
                  prev.map((g) =>
                    g.id === `gal-${sessionId}`
                      ? { ...g, fileName: saved.fileName, outputDir: saved.dir, url: assetUrl }
                      : g
                  )
                );
                if (downloadUrl) URL.revokeObjectURL(downloadUrl);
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
      recordingConfig.bitrateKbps,
      recordingConfig.filenamePattern,
      recordingConfig.format,
      recordingConfig.outputDir,
      audioQuality,
      audioCapabilities,
      showHotkeyNotice,
    ]
  );

  /** Alterna a gravação. Devolve `false` quando a configuração é inválida e nada começou. */
  const handleToggleRecording = useCallback((): boolean => {
    setAppError(null);
    if (isRecording) {
      // O gravador do Estúdio (sempre montado, mesmo escondido em outra aba) fecha a sessão
      // ao parar e já entrega o arquivo: fechar aqui também criaria uma sessão duplicada.
      setIsRecording(false);
      return true;
    }

    const check = validateRecordingConfig(recordingConfig);
    if (!check.valid) {
      setAppError(check.error ?? 'Configuração de gravação inválida.');
      setActiveTab('recording');
      return false;
    }

    setRecordingDurationSec(0);
    recordingStartedAtRef.current = Date.now();
    setIsRecording(true);
    return true;
  }, [isRecording, recordingConfig]);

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
    setActiveTab('settings');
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
    void listMediaFiles(settledOutputDir).then((files) => {
      if (cancelled || !files) return;
      setGalleryItems((prev) =>
        mergeDiskMedia(prev, files, getHiddenGalleryKeys(), fileToAssetUrl)
      );
    });
    return () => {
      cancelled = true;
    };
  }, [settledOutputDir, getHiddenGalleryKeys]);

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
                  // Arquivo no disco (da pasta ou capturado nesta sessão): o endereço acompanha o novo nome.
                  // Só fica como está o que existe apenas em memória (blob:/data:).
                  url:
                    !diskPath || item.url.startsWith('blob:') || item.url.startsWith('data:')
                      ? item.url
                      : fileToAssetUrl(joinDiskPath(item.outputDir, fileName)),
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
          // Só avisa quando a gravação mudou de fato: com a configuração inválida o erro já aparece na aba Gravação
          if (handleToggleRecording()) {
            showHotkeyNotice(
              isRecording ? 'Atalho: Gravação finalizada' : 'Atalho: Gravação iniciada'
            );
          }
          break;
        case 'takeScreenshot':
          studioActionsRef.current?.takeScreenshot();
          showHotkeyNotice('Atalho: Screenshot capturado na Galeria');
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
        case 'toggleInspectorSidebar':
          setActiveTab((prev) => {
            const next = prev === 'settings' ? 'studio' : 'settings';
            showHotkeyNotice(
              next === 'settings' ? 'Atalho: Configurações abertas' : 'Atalho: Voltou para a Captura USB'
            );
            return next;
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
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcutsModalOpen,
    hotkeyBindings,
    hasCaptureSignal,
    handleToggleRecording,
    isRecording,
    showHotkeyNotice,
  ]);

  const appUpdater = useAppUpdater(isRecording);

  // Plano B do auto-update: só consulta o GitHub quando o atualizador do app não conseguiu verificar
  // (evita duas verificações e dois avisos para a mesma versão).
  useEffect(() => {
    const build = Number(
      (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_BUILD_NUMBER
    );
    if (!isTauriEnv || appUpdater.state.kind !== 'error' || !Number.isFinite(build) || build <= 0) return;
    let cancelled = false;
    checkForUpdate(build)
      .then((info) => {
        if (!cancelled && info) setAvailableUpdate(info);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isTauriEnv, appUpdater.state.kind]);

  // Depois de uma atualização, avisa uma vez qual versão o app passou a usar
  useEffect(() => {
    if (appUpdater.updatedFrom && appUpdater.version) {
      showHotkeyNotice(
        `CapiView atualizado: ${formatVersion(appUpdater.updatedFrom)} → ${formatVersion(appUpdater.version)}`
      );
    }
  }, [appUpdater.updatedFrom, appUpdater.version, showHotkeyNotice]);

  const handleOpenUpdate = useCallback(() => {
    const invoke = getInvoke();
    void invoke?.('open_release_page', { url: availableUpdate?.url ?? RELEASES_PAGE })?.catch(
      () => undefined
    );
  }, [availableUpdate]);

  const handleSelectTab = useCallback((tab: NavTab) => {
    setAppError(null);
    setActiveTab(tab);
  }, []);

  const handleOpenBackupModal = useCallback(() => {
    setBackupModalOpen(true);
  }, []);

  const getCurrentSettingsSnapshot = useCallback((): Required<CapiViewSettingsSnapshot> => {
    return {
      recording: {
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
        facecamConfig,
        hotkeyBindings,
        perfOverlayVisible,
        translationConfig,
      },
    };
  }, [
    facecamConfig,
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
    perfOverlayVisible,
    translationConfig,
  ]);

  const handleSaveAllSettingsNow = useCallback(() => {
    const nowIso = new Date().toISOString();
    const pairs: Array<[string, unknown]> = [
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
      [STORAGE_KEYS.perfOverlay, perfOverlayVisible],
      [STORAGE_KEYS.translation, translationConfig],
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
    discardPendingPersist(pairs.map(([key]) => key));
    setLastBackupSavedAt(nowIso);
    return nowIso;
  }, [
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
    perfOverlayVisible,
    frameGenConfig,
    studioEnhancements,
    hdmiGain,
    translationConfig,
  ]);

  const handleApplySettingsBackup = useCallback(
    (backup: CapiViewBackupFile, categories: BackupCategoryId[]) => {
      const { settings } = backup;
      if (categories.includes('recording') && settings.recording) {
        setRecordingConfig(settings.recording.recordingConfig);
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
        setFacecamConfig(settings.studio.facecamConfig);
        setHotkeyBindings(sanitizeHotkeyBindings(settings.studio.hotkeyBindings));
        setPerfOverlayVisible(settings.studio.perfOverlayVisible);
        if (settings.studio.translationConfig) {
          // Restaura glossário, estilo, região e frequência; ligar ou desligar continua sendo escolha de agora
          const restored = settings.studio.translationConfig;
          setTranslationConfig((prev) => ({ ...restored, enabled: prev.enabled }));
        }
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

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#0d121e] text-zinc-100 ${
        // A janela nunca rola: o cabeçalho e o rodapé ficam fixos e só o conteúdo de cada aba rola.
        activeTab === 'studio' ? 'lg:h-screen lg:overflow-hidden' : 'h-screen overflow-hidden'
      }`}
    >
      <TopBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        galleryCount={galleryItems.length}
        readout={
          (
            <HeaderReadout
              hasSignal={hasCaptureSignal}
              fps={measuredSourceFps > 0 ? measuredSourceFps : Math.round(signalInfo?.fps ?? 0)}
              cpuPercent={
                perfMetrics.source === 'host' && perfMetrics.timestampMs > 0
                  ? Math.round(perfMetrics.cpuPercent * 10) / 10
                  : null
              }
              signalLabel={
                signalInfo
                  ? formatSignalShort(
                      signalInfo.height,
                      measuredSourceFps > 0 ? measuredSourceFps : signalInfo.fps ?? 0
                    )
                  : ''
              }
              signalSize={signalInfo ? `${signalInfo.width}x${signalInfo.height}` : ''}
            />
          )
        }
      />

      {(appUpdater.state.kind === 'available' || appUpdater.state.kind === 'installing') &&
      !appUpdater.installFailed &&
      !appUpdater.bannerDismissed ? (
        <div
          role="status"
          data-testid="update-banner"
          className="fixed bottom-11 right-4 z-50 flex items-center gap-3 px-3.5 py-2.5 rounded-lg bg-[#141c2c]/95 border border-sky-400/40 text-xs text-sky-100 shadow-lg backdrop-blur-md"
        >
          <span>
            {appUpdater.state.kind === 'installing'
              ? 'Baixando e instalando… o CapiView reinicia sozinho.'
              : isRecording
              ? `Versão ${formatVersion(appUpdater.state.version)} disponível. Instale depois da gravação.`
              : `Nova versão disponível (${formatVersion(appUpdater.state.version)})`}
          </span>
          {appUpdater.state.kind !== 'installing' && (
            <button
              type="button"
              data-testid="update-install-btn"
              disabled={isRecording}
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
            className="fixed bottom-11 right-4 z-50 flex items-center gap-3 px-3.5 py-2.5 rounded-lg bg-[#141c2c]/95 border border-sky-400/40 text-xs text-sky-100 shadow-lg backdrop-blur-md"
          >
            <span>
              {appUpdater.installFailed
                ? `Não foi possível atualizar sozinho. ${
                    appUpdater.installError
                      ? describeInstallError(appUpdater.installError)
                      : 'Tente de novo ou baixe a nova versão manualmente.'
                  }`
                : `Nova versão disponível (${availableUpdate?.tag ?? ''})`}
            </span>
            {appUpdater.installFailed && appUpdater.state.kind === 'available' && !isRecording && (
              <button
                type="button"
                data-testid="update-retry-btn"
                onClick={appUpdater.install}
                className="px-2.5 py-1 rounded-md border border-sky-400/60 text-sky-100 font-semibold cursor-pointer"
              >
                Tentar de novo
              </button>
            )}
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
          className="fixed bottom-11 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg bg-[#141c2c]/95 border border-amber-400/35 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md pointer-events-none"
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
              ? 'w-full flex-1 min-h-0 flex flex-col lg:flex-row bg-[#0b111c]'
              : 'fixed bottom-0 right-0 w-4 h-4 -z-50 opacity-[0.001] pointer-events-none overflow-hidden'
          }
        >
          <div className="flex-1 min-w-0 min-h-0 flex flex-col">
            <PreviewCanvas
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
              hdrEnabled={hdrEnabled}
              hdrSupport={hdrSupport}
              imageConfig={imageConfig}
              frameGenConfig={frameGenConfig}
              translationStyle={translationConfig.subtitleStyle}
              translationGrabberRef={translationGrabberRef}
              enhancements={studioEnhancements}
              isStudioTabActive={activeTab === 'studio'}
              perfMetrics={perfMetrics}
              perfOverlayVisible={perfOverlayVisible}
              galleryCount={galleryItems.length}
              recordingDurationSec={recordingDurationSec}
              onOpenGallery={() => handleSelectTab('gallery')}
              onOpenColorSettings={() => {
                setStudioInspectorTab('color');
                handleSelectTab('settings');
              }}
              onMeasuredSourceFps={setMeasuredSourceFps}
              onChangeFitMode={setFitMode}
              onChangeImageConfig={setImageConfig}
              onUpdateEnhancements={(patch) =>
                setStudioEnhancements((prev) => ({ ...prev, ...patch }))
              }
              onChangeHdmiGain={setHdmiGain}
              onToggleHdmiMute={() => setHdmiMuted((v) => !v)}
              onToggleRecording={handleToggleRecording}
              onRecordingBlob={finalizeRecordingSession}
              onAudioCaptureStatus={setAudioInputStatus}
              audioQuality={audioQuality}
              audioCapabilities={audioCapabilities}
              onAudioCapabilitiesDetected={setAudioCapabilities}
              onSignalChange={setHasCaptureSignal}
              onSignalInfo={setSignalInfo}
              micConfig={micConfig}
              onMicStatus={setMicStatus}
              cropConfig={cropConfig}
              facecamConfig={facecamConfig}
              audioLimiterConfig={audioLimiterConfig}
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
            />
          </div>

        </div>

        {activeTab !== 'studio' && (
          <div
            data-testid="tab-scroll-area"
            className="flex-1 min-h-0 flex flex-col overflow-y-auto"
          >
          <Suspense fallback={<ViewLoadingFallback />}>
        {activeTab === 'settings' && (
          <SettingsView

            activeTab={studioInspectorTab}
            onSelectTab={setStudioInspectorTab}
            translationConfig={translationConfig}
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
            metrics={perfMetrics}
            cpuHistory={cpuHistory}
            sourceFps={effectiveFps}
            signalInfo={signalInfo}
            monitorFps={monitorFps}
            isRecording={isRecording}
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
            onOpenBackup={handleOpenBackupModal}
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
              setRecordingSessions((prev) => {
                const target = prev.find((s) => s.id === id);
                if (target?.downloadUrl?.startsWith('blob:')) URL.revokeObjectURL(target.downloadUrl);
                return prev.filter((s) => s.id !== id);
              })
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
          </div>
        )}
      </main>

      <StatusBar
        hasSignal={hasCaptureSignal}
        isRecording={isRecording}
        recordingDurationSec={recordingDurationSec}
        freeStorageBytes={freeStorageBytes}
        audioLabel={describeAudioFormat(audioQuality, audioCapabilities)}
        versionSlot={<AppVersionBadge updater={appUpdater} busy={isRecording} />}
      />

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
