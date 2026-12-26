import { drawTranslationBoxes } from '../utils/translationRenderer';
import { DEFAULT_SUBTITLE_STYLE, type SubtitleStyle, type TranslationBox } from '../utils/gameTranslation';
import type { TranslationFrameGrabber } from '../hooks/useGameTranslation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hasVideoFrameCounter, readSourceFrames } from '../utils/sourceFrames';
import { canSkipPreviewDraw } from '../utils/previewDraw';
import { drawStandbyScreen } from '../utils/standbyScreen';
import { drawFacecamPip } from '../utils/facecamPip';
import { buildDiagnosticReport, copyTextToClipboard } from '../utils/diagnostics';
import { playShutterSound } from '../utils/shutter';
import {
  DEFAULT_SIGNAL_TIMING,
  INITIAL_SIGNAL_HEALTH,
  meanLuma,
  nextSignalHealth,
  type SignalHealth,
  type SignalHealthState,
} from '../utils/signalHealth';
import { FrameGenRenderer } from '../utils/frameGenRenderer';
import {
  canSaveToDisk,
  describeSavedFolder,
  fileToAssetUrl,
  saveMediaBlob,
} from '../utils/mediaSave';
import { joinDiskPath } from '../utils/mediaLibrary';
import { hasAudioMeterListeners, publishAudioMeterLevels } from '../utils/audioMeterStore';
import {
  AlertTriangle,
  Check,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { FullscreenOsdDock } from './FullscreenOsdDock';
import { StudioPerfOverlay } from './StudioPerfOverlay';
import { StudioTopBar, type CaptureDeviceOption } from './StudioTopBar';
import type {
  AudioHardwareCapabilities,
  AudioLimiterConfig,
  AudioQualityConfig,
  CaptureProfile,
  ConsoleGameProfile,
  FilterPresetId,
  FacecamConfig,
  FrameGenConfig,
  GalleryMediaItem,
  HotkeyBindings,
  ImageAdjustmentConfig,
  ImagePresetId,
  MicInputConfig,
  RecordingConfig,
  StudioEnhancementsConfig,
  StudioQuickActions,
  SystemPerformanceMetrics,
  VideoCropConfig,
  VideoFitMode,
} from '../types/studio';
import {
  DEFAULT_HOTKEY_BINDINGS,
  FILTER_PRESETS,
  IMAGE_PRESET_OPTIONS,
  INITIAL_AUDIO_METER_LEVELS,
} from '../utils/defaultState';
import {
  buildCanvasFilterString,
  buildImageFilterPipeline,
  buildRecordingFileName,
  computeAudioMeterLevel,
  computeCroppedSourceRect,
  computeMasterMixLevel,
  detectNativeDisplayResolution,
  evaluateAudioCapturePlan,
  evaluateFrameGenPlan,
  formatAudioSampleRate,
  formatCaptureDeviceLabel,
  isCaptureVideoDevice,
  formatChannelLayoutLabel,
  getRequestedChannelCount,
  normalizeAudioCapabilities,
  idealCaptureSize,
  readSignalInfo,
  resolveCanvasDimensions,
  resolvePreferredCaptureDeviceId,
  resolveSafeCaptureAudioInput,
  signalCanvasDimensions,
  type SignalInfo,
} from '../utils/studioLogic';
import { getInvoke } from '../utils/tauri';

interface PreviewCanvasProps {
  /** Caixas com a tradução do texto do jogo (espaço lógico 1280x720). */
  translationBoxes?: TranslationBox[];
  /** Cores, transparência e tamanho da legenda da tradução. */
  translationStyle?: SubtitleStyle;
  /** Recebe a função que captura um recorte da imagem da placa para o OCR. */
  translationGrabberRef?: { current: TranslationFrameGrabber | null };
  captureProfile: CaptureProfile;
  effectiveFps: number;
  monitorFps: number;
  isRecording: boolean;
  recordingConfig: RecordingConfig;
  fitMode: VideoFitMode;
  hdmiGain: number;
  hdmiMuted: boolean;
  hdmiMonitor: boolean;
  audioDelayMs: number;
  selectedAudioInputId: string;
  audioOutputId: string;
  hdrEnabled: boolean;
  hdrSupport: { supported: boolean; label: string };
  imageConfig: ImageAdjustmentConfig;
  frameGenConfig: FrameGenConfig;
  enhancements: StudioEnhancementsConfig;
  onChangeFitMode: (mode: VideoFitMode) => void;
  onChangeImageConfig: (next: ImageAdjustmentConfig) => void;
  onUpdateEnhancements: (patch: Partial<StudioEnhancementsConfig>) => void;
  onChangeHdmiGain: (val: number) => void;
  onToggleHdmiMute: () => void;
  onToggleRecording: () => void;
  onRecordingBlob: (blob: Blob) => void;
  onAudioCaptureStatus: (status: string | null) => void;
  audioQuality: AudioQualityConfig;
  audioCapabilities: AudioHardwareCapabilities;
  onAudioCapabilitiesDetected?: (caps: AudioHardwareCapabilities) => void;
  micConfig: MicInputConfig;
  onMicStatus?: (status: string | null) => void;
  isStudioTabActive?: boolean;
  perfMetrics?: SystemPerformanceMetrics;
  perfOverlayVisible?: boolean;
  telemetrySidebarOpen?: boolean;
  onToggleTelemetrySidebar?: () => void;
  onSignalChange?: (hasSignal: boolean) => void;
  /** Tamanho e FPS reais que a placa entrega (null se não informou). */
  onSignalInfo?: (info: SignalInfo | null) => void;
  cropConfig: VideoCropConfig;
  facecamConfig: FacecamConfig;
  audioLimiterConfig: AudioLimiterConfig;
  onVideoDevicesDetected?: (devices: Array<{ deviceId: string; label: string }>) => void;
  onFacecamStatus?: (status: string | null) => void;
  onGalleryItemCaptured?: (item: GalleryMediaItem) => void;
  studioActionsRef?: React.MutableRefObject<StudioQuickActions | null>;
  hotkeyBindings?: HotkeyBindings;
  consoleProfiles?: ConsoleGameProfile[];
  activeConsoleProfileId?: string | null;
  onApplyFilterPreset?: (presetId: FilterPresetId) => void;
  onApplyConsoleProfile?: (profileId: string) => void;
  onOpenProPresetManager?: () => void;
}

type DeviceOption = CaptureDeviceOption;

/** Tempo com o mouse parado, em tela cheia, até o ponteiro sumir. */
const FULLSCREEN_CURSOR_IDLE_MS = 2500;

export const PreviewCanvas: React.FC<PreviewCanvasProps> = ({
  translationBoxes,
  translationStyle,
  translationGrabberRef,
  captureProfile,
  effectiveFps,
  monitorFps,
  isRecording,
  recordingConfig,
  fitMode,
  hdmiGain,
  hdmiMuted,
  hdmiMonitor,
  audioDelayMs,
  selectedAudioInputId,
  audioOutputId,
  hdrEnabled,
  hdrSupport,
  imageConfig,
  frameGenConfig,
  enhancements,
  onChangeFitMode,
  onChangeImageConfig,
  onUpdateEnhancements,
  onChangeHdmiGain,
  onToggleHdmiMute,
  onToggleRecording,
  onRecordingBlob,
  onAudioCaptureStatus,
  audioQuality,
  audioCapabilities,
  onAudioCapabilitiesDetected,
  micConfig,
  onMicStatus,
  isStudioTabActive = true,
  perfMetrics,
  perfOverlayVisible = false,
  telemetrySidebarOpen = false,
  onToggleTelemetrySidebar,
  onSignalChange,
  onSignalInfo,
  cropConfig,
  facecamConfig,
  audioLimiterConfig,
  onVideoDevicesDetected,
  onFacecamStatus,
  onGalleryItemCaptured,
  studioActionsRef,
  hotkeyBindings = DEFAULT_HOTKEY_BINDINGS,
  consoleProfiles = [],
  activeConsoleProfileId = null,
  onApplyFilterPreset,
  onApplyConsoleProfile,
  onOpenProPresetManager,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const micConfigRef = useRef(micConfig);
  micConfigRef.current = micConfig;
  const drawFrameRef = useRef<((timeMs: number) => void) | null>(null);
  const lastDrawMsRef = useRef<number>(0);
  /** Marcado a cada render do React: a interface mudou e o canvas precisa ser redesenhado. */
  const drawDirtyRef = useRef<boolean>(true);
  useEffect(() => {
    drawDirtyRef.current = true;
  });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const facecamVideoRef = useRef<HTMLVideoElement | null>(null);
  const facecamStreamRef = useRef<MediaStream | null>(null);
  const facecamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const monitorAudioRef = useRef<HTMLAudioElement | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const micLimiterNodeRef = useRef<DynamicsCompressorNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const delayNodeRef = useRef<DelayNode | null>(null);
  const hdmiLimiterNodeRef = useRef<DynamicsCompressorNode | null>(null);
  const hdmiAnalyserRef = useRef<AnalyserNode | null>(null);
  const destAudioStreamRef = useRef<MediaStream | null>(null);
  const fallbackAudioStreamRef = useRef<MediaStream | null>(null);
  const recordDestStreamRef = useRef<MediaStream | null>(null);
  const recordAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const replayRecorderRef = useRef<MediaRecorder | null>(null);
  const replayInitChunkRef = useRef<Blob | null>(null);
  const replayRollingChunksRef = useRef<Blob[]>([]);
  const replayMimeRef = useRef<string>('video/webm');
  const capyLogoImgRef = useRef<HTMLImageElement | null>(null);
  const sourceCountRef = useRef(0);
  const sourceCountLastTimeRef = useRef(-1);
  const frameGenRendererRef = useRef(new FrameGenRenderer());
  useEffect(() => {
    const renderer = frameGenRendererRef.current;
    return () => renderer.dispose();
  }, []);
  const hudTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [hasSignal, setHasSignal] = useState(false);
  const [measuredSourceFps, setMeasuredSourceFps] = useState(0);
  const [signalHealth, setSignalHealth] = useState<SignalHealth>('ok');
  useEffect(() => {
    if (!hasSignal) {
      sourceCountRef.current = 0;
      setMeasuredSourceFps(0);
      setSignalHealth('ok');
      return;
    }
    let last = performance.now();
    sourceCountRef.current = 0;
    let healthState: SignalHealthState = INITIAL_SIGNAL_HEALTH;
    const probe = document.createElement('canvas');
    probe.width = 32;
    probe.height = 18;
    const probeCtx = probe.getContext('2d', { willReadFrequently: true });
    const sampleLuma = (): number | null => {
      const video = videoRef.current;
      if (!probeCtx || !video || video.videoWidth === 0) return null;
      try {
        probeCtx.drawImage(video, 0, 0, probe.width, probe.height);
        return meanLuma(probeCtx.getImageData(0, 0, probe.width, probe.height).data);
      } catch {
        return null;
      }
    };
    const id = window.setInterval(() => {
      const now = performance.now();
      const fps = Math.round((sourceCountRef.current * 1000) / Math.max(1, now - last));
      setMeasuredSourceFps(fps);
      sourceCountRef.current = 0;
      last = now;
      // Janela minimizada ou em segundo plano: o navegador segura os quadros e isso não é perda de sinal
      if (document.hidden) return;
      const timing = {
        ...DEFAULT_SIGNAL_TIMING,
        ...((window as unknown as { __capiviewSignalTiming?: Partial<typeof DEFAULT_SIGNAL_TIMING> })
          .__capiviewSignalTiming ?? {}),
      };
      healthState = nextSignalHealth(healthState, { fps, luma: fps > 0 ? sampleLuma() : null }, timing);
      setSignalHealth(healthState.health);
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasSignal]);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [devices, setDevices] = useState<DeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [deviceStatus, setDeviceStatus] = useState<string | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [lastFileName, setLastFileName] = useState<string>('');
  const [stageToast, setStageToast] = useState<string | null>(null);
  const selectedDeviceIdRef = useRef<string>('');
  const devicesRef = useRef<DeviceOption[]>([]);
  const forceStandbyRedrawRef = useRef<boolean>(true);
  const cropConfigRef = useRef<VideoCropConfig>(cropConfig);
  const facecamConfigRef = useRef<FacecamConfig>(facecamConfig);
  const audioLimiterConfigRef = useRef<AudioLimiterConfig>(audioLimiterConfig);
  const facecamActiveRef = useRef<boolean>(false);

  useEffect(() => {
    selectedDeviceIdRef.current = selectedDeviceId;
  }, [selectedDeviceId]);

  useEffect(() => {
    devicesRef.current = devices;
  }, [devices]);

  useEffect(() => {
    cropConfigRef.current = cropConfig;
    forceStandbyRedrawRef.current = true;
  }, [cropConfig]);

  useEffect(() => {
    facecamConfigRef.current = facecamConfig;
    forceStandbyRedrawRef.current = true;
  }, [facecamConfig]);

  useEffect(() => {
    audioLimiterConfigRef.current = audioLimiterConfig;
    const ctx = audioCtxRef.current;
    const applyLimiterParams = (node: DynamicsCompressorNode | null, active: boolean) => {
      if (!node || !ctx) return;
      const now = ctx.currentTime;
      if (active) {
        node.threshold.setTargetAtTime(audioLimiterConfig.thresholdDb, now, 0.02);
        node.knee.setTargetAtTime(6, now, 0.02);
        node.ratio.setTargetAtTime(12, now, 0.02);
        node.attack.setTargetAtTime(0.003, now, 0.02);
        node.release.setTargetAtTime(0.15, now, 0.02);
      } else {
        node.threshold.setTargetAtTime(0, now, 0.02);
        node.knee.setTargetAtTime(0, now, 0.02);
        node.ratio.setTargetAtTime(1, now, 0.02);
      }
    };
    applyLimiterParams(hdmiLimiterNodeRef.current, audioLimiterConfig.enabled);
    applyLimiterParams(
      micLimiterNodeRef.current,
      audioLimiterConfig.enabled && audioLimiterConfig.applyToMic
    );
  }, [audioLimiterConfig]);

  useEffect(() => {
    forceStandbyRedrawRef.current = true;
  }, [
    deviceStatus,
    imageConfig,
    enhancements,
    hasSignal,
    isStudioTabActive,
  ]);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showFullscreenHud, setShowFullscreenHud] = useState(true);
  // Em tela cheia o ponteiro some depois de um tempo parado e volta assim que o mouse se mexe
  const [cursorHidden, setCursorHidden] = useState(false);
  const cursorTimerRef = useRef<number | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const scheduleCursorHide = useCallback(() => {
    if (cursorTimerRef.current) window.clearTimeout(cursorTimerRef.current);
    cursorTimerRef.current = window.setTimeout(() => setCursorHidden(true), FULLSCREEN_CURSOR_IDLE_MS);
  }, []);
  const handleStagePointerMove = useCallback(
    (event: React.MouseEvent) => {
      // O navegador dispara "mousemove" falsos quando a tela muda sob um mouse parado: só vale se moveu de verdade
      const last = lastPointerRef.current;
      lastPointerRef.current = { x: event.clientX, y: event.clientY };
      if (last && Math.abs(last.x - event.clientX) < 2 && Math.abs(last.y - event.clientY) < 2) return;
      setCursorHidden(false);
      scheduleCursorHide();
    },
    [scheduleCursorHide]
  );
  const handleStagePointerDown = useCallback(() => {
    setCursorHidden(false);
    scheduleCursorHide();
  }, [scheduleCursorHide]);
  useEffect(() => {
    if (!isFullscreen) {
      if (cursorTimerRef.current) window.clearTimeout(cursorTimerRef.current);
      cursorTimerRef.current = null;
      lastPointerRef.current = null;
      setCursorHidden(false);
      return;
    }
    scheduleCursorHide();
    return () => {
      if (cursorTimerRef.current) window.clearTimeout(cursorTimerRef.current);
    };
  }, [isFullscreen, scheduleCursorHide]);
  const [nativeDisplay, setNativeDisplay] = useState(() =>
    detectNativeDisplayResolution(
      typeof window !== 'undefined' ? window.screen.width : 1920,
      typeof window !== 'undefined' ? window.screen.height : 1080,
      typeof window !== 'undefined' ? window.devicePixelRatio : 1
    )
  );

  // Atualiza automaticamente se o usuário mudar de monitor ou alterar DPI/escala
  useEffect(() => {
    const syncDisplay = () => {
      setNativeDisplay(
        detectNativeDisplayResolution(
          window.screen.width,
          window.screen.height,
          window.devicePixelRatio
        )
      );
    };
    window.addEventListener('resize', syncDisplay);
    return () => window.removeEventListener('resize', syncDisplay);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      forceStandbyRedrawRef.current = true;
    };
    img.src = '/assets/aistudio/image_3f451ef9.png';
    capyLogoImgRef.current = img;
  }, []);

  const [signalInfo, setSignalInfo] = useState<SignalInfo | null>(null);

  // Opção automática: o canvas (preview, print e gravação) tem o tamanho do sinal da placa,
  // não o do monitor. Sem sinal conhecido ainda, usa o tamanho do monitor como antes.
  const canvasDims = useMemo(() => {
    if (captureProfile.resolution === 'native' && signalInfo) {
      return signalCanvasDimensions(signalInfo);
    }
    if (isFullscreen || captureProfile.resolution === 'native') {
      return { width: nativeDisplay.width, height: nativeDisplay.height };
    }
    return resolveCanvasDimensions(captureProfile.resolution, nativeDisplay);
  }, [isFullscreen, captureProfile.resolution, nativeDisplay, signalInfo]);

  const captureResolutionRef = useRef(captureProfile.resolution);
  useEffect(() => {
    captureResolutionRef.current = captureProfile.resolution;
  }, [captureProfile.resolution]);

  const frameGenPlan = useMemo(
    () => evaluateFrameGenPlan(frameGenConfig, effectiveFps, monitorFps),
    [frameGenConfig, effectiveFps, monitorFps]
  );

  const [fullscreenPresetsOpen, setFullscreenPresetsOpen] = useState(false);

  const imageFilterPipeline = useMemo(
    () =>
      buildImageFilterPipeline({
        sharpness: enhancements.sharpness,
        antiAliasing: enhancements.antiAliasing,
        clarityBoost: enhancements.clarityBoost,
      }),
    [enhancements.sharpness, enhancements.antiAliasing, enhancements.clarityBoost]
  );

  const combinedCanvasFilter = useMemo(() => {
    const baseFilter = buildCanvasFilterString({
      brightness: imageConfig.brightness,
      contrast: imageConfig.contrast + imageFilterPipeline.clarityContrastDeltaPct,
      saturate: imageConfig.saturate + imageFilterPipeline.claritySaturateDeltaPct,
    });
    const sharpFilter = imageFilterPipeline.useSvgFilter ? 'url(#capiview-sharpen)' : '';
    if (baseFilter === 'none') return sharpFilter || 'none';
    return sharpFilter ? `${baseFilter} ${sharpFilter}` : baseFilter;
  }, [
    imageConfig.brightness,
    imageConfig.contrast,
    imageConfig.saturate,
    imageFilterPipeline.clarityContrastDeltaPct,
    imageFilterPipeline.claritySaturateDeltaPct,
    imageFilterPipeline.useSvgFilter,
  ]);

  const combinedCanvasFilterRef = useRef<string>(combinedCanvasFilter);
  const isStudioTabActiveRef = useRef<boolean>(isStudioTabActive);
  const isRecordingRef = useRef<boolean>(isRecording);

  useEffect(() => {
    combinedCanvasFilterRef.current = combinedCanvasFilter;
  }, [combinedCanvasFilter]);

  useEffect(() => {
    isStudioTabActiveRef.current = isStudioTabActive;
  }, [isStudioTabActive]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  const activeCaptureDeviceLabel = useMemo(() => {
    const selected = devices.find((d) => d.deviceId === selectedDeviceId);
    return selected?.label || devices[0]?.label || 'Placa de Captura USB';
  }, [devices, selectedDeviceId]);

  const [shutterFlashKey, setShutterFlashKey] = useState(0);

  const showToast = useCallback((msg: string) => {
    setStageToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setStageToast(null);
    }, 2600);
  }, []);

  const applyAudioElementSink = useCallback(
    async (el: HTMLAudioElement | null, sinkId: string) => {
      const audioEl = el as
        | (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
        | null;
      if (!audioEl) return;
      if (
        sinkId &&
        sinkId !== 'default' &&
        !sinkId.startsWith('tauri:') &&
        typeof audioEl.setSinkId === 'function'
      ) {
        try {
          await audioEl.setSinkId(sinkId);
        } catch {
          // Fallback silencioso caso o navegador bloqueie alteração dinâmica de sink
        }
      }
    },
    []
  );

  // Atualiza ganho, mudo, sincronia e a saída de áudio em tempo real sem duplicar som
  useEffect(() => {
    const shouldPlayMonitor = hdmiMonitor && !hdmiMuted && hasSignal;
    const targetMonitorGain = shouldPlayMonitor
      ? Math.min(1.5, Math.max(0, hdmiGain / 100))
      : 0;

    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(
        targetMonitorGain,
        audioCtxRef.current.currentTime,
        0.015
      );
    }
    if (delayNodeRef.current && audioCtxRef.current) {
      const delaySec = Math.min(0.5, Math.max(0, audioDelayMs) / 1000);
      delayNodeRef.current.delayTime.setTargetAtTime(
        delaySec,
        audioCtxRef.current.currentTime,
        0.02
      );
    }
    if (monitorAudioRef.current) {
      monitorAudioRef.current.muted = !shouldPlayMonitor;
      monitorAudioRef.current.volume = 1;
      if (
        shouldPlayMonitor &&
        monitorAudioRef.current.srcObject &&
        monitorAudioRef.current.paused
      ) {
        monitorAudioRef.current.play().catch(() => undefined);
      }
    }
    applyAudioElementSink(monitorAudioRef.current, audioOutputId);
  }, [
    hdmiMonitor,
    hdmiMuted,
    hdmiGain,
    audioDelayMs,
    audioOutputId,
    hasSignal,
    applyAudioElementSink,
  ]);

  const translationBoxesRef = useRef<TranslationBox[]>([]);
  translationBoxesRef.current = translationBoxes ?? [];
  const translationStyleRef = useRef<SubtitleStyle>(DEFAULT_SUBTITLE_STYLE);
  translationStyleRef.current = translationStyle ?? DEFAULT_SUBTITLE_STYLE;

  // Entrega ao hook de tradução uma função que recorta a imagem da placa (já com o corte do usuário) em RGBA.
  useEffect(() => {
    if (!translationGrabberRef) return;
    const offscreen = document.createElement('canvas');
    translationGrabberRef.current = (region) => {
      const vid = videoRef.current;
      if (!vid || vid.readyState < 2 || !hasSignalRef.current) return null;
      const srcW = vid.videoWidth;
      const srcH = vid.videoHeight;
      if (!srcW || !srcH) return null;
      const crop = computeCroppedSourceRect(srcW, srcH, cropConfigRef.current);
      const sx = crop.sx + region.x * crop.sw;
      const sy = crop.sy + region.y * crop.sh;
      const sw = region.w * crop.sw;
      const sh = region.h * crop.sh;
      const outW = Math.max(16, Math.min(1920, Math.round(sw)));
      const outH = Math.max(16, Math.round((sh * outW) / sw));
      if (offscreen.width !== outW) offscreen.width = outW;
      if (offscreen.height !== outH) offscreen.height = outH;
      const octx = offscreen.getContext('2d', { willReadFrequently: true });
      if (!octx) return null;
      octx.drawImage(vid, sx, sy, sw, sh, 0, 0, outW, outH);
      const image = octx.getImageData(0, 0, outW, outH);
      return { data: image.data, width: outW, height: outH };
    };
    return () => {
      translationGrabberRef.current = null;
    };
  }, [translationGrabberRef]);
  const hasSignalRef = useRef(hasSignal);
  const effectiveFpsRef = useRef(effectiveFps);
  const deviceStatusRef = useRef(deviceStatus);
  const imageConfigRef = useRef(imageConfig);
  const frameGenConfigRef = useRef(frameGenConfig);
  const enhancementsRef = useRef(enhancements);

  useEffect(() => {
    hasSignalRef.current = hasSignal;
    onSignalChange?.(hasSignal);
  }, [hasSignal, onSignalChange]);

  useEffect(() => {
    effectiveFpsRef.current = effectiveFps;
  }, [effectiveFps]);

  useEffect(() => {
    deviceStatusRef.current = deviceStatus;
  }, [deviceStatus]);

  useEffect(() => {
    imageConfigRef.current = imageConfig;
  }, [imageConfig]);

  useEffect(() => {
    frameGenConfigRef.current = frameGenConfig;
  }, [frameGenConfig]);

  useEffect(() => {
    enhancementsRef.current = enhancements;
  }, [enhancements]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const applyImagePreset = useCallback(
    (presetId: Exclude<ImagePresetId, 'custom'>) => {
      const found = IMAGE_PRESET_OPTIONS.find((p) => p.id === presetId);
      if (!found) return;
      onChangeImageConfig({
        preset: found.id,
        brightness: found.brightness,
        contrast: found.contrast,
        saturate: found.saturate,
      });
    },
    [onChangeImageConfig]
  );

  const wakeFullscreenHud = useCallback(() => {
    setShowFullscreenHud(true);
    if (hudTimerRef.current) {
      window.clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = window.setTimeout(() => {
      setShowFullscreenHud(false);
    }, 3200);
  }, []);

  const enterFullscreen = useCallback(async () => {
    setIsFullscreen(true);
    setFullscreenPresetsOpen(false);
    wakeFullscreenHud();
    const el = stageContainerRef.current;
    if (el && el.requestFullscreen && !document.fullscreenElement) {
      try {
        await el.requestFullscreen();
      } catch {
        // Fallback CSS fixed inset-0 permanece ativo
      }
    }
  }, [wakeFullscreenHud]);

  const exitFullscreen = useCallback(async () => {
    setIsFullscreen(false);
    setFullscreenPresetsOpen(false);
    if (hudTimerRef.current) {
      window.clearTimeout(hudTimerRef.current);
    }
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignora erro ao sair
      }
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen || document.fullscreenElement) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [isFullscreen, enterFullscreen, exitFullscreen]);

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) {
        wakeFullscreenHud();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isStudioTabActive && !isFullscreen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable) ||
        Boolean(target?.closest('[data-hotkey-capture="true"]'));
      if (e.key === 'Escape' && isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false);
      } else if (
        !isTyping &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.key === 'f' || e.key === 'F')
      ) {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, [isFullscreen, isStudioTabActive, toggleFullscreen, wakeFullscreenHud]);

  const stopMicPipeline = useCallback(() => {
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micGainNodeRef.current) {
      try {
        micGainNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      micGainNodeRef.current = null;
    }
    if (micLimiterNodeRef.current) {
      try {
        micLimiterNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      micLimiterNodeRef.current = null;
    }
    micAnalyserRef.current = null;
  }, []);

  const stopAudioPipeline = useCallback(() => {
    stopMicPipeline();
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    gainNodeRef.current = null;
    delayNodeRef.current = null;
    hdmiLimiterNodeRef.current = null;
    hdmiAnalyserRef.current = null;
    destAudioStreamRef.current = null;
    fallbackAudioStreamRef.current = null;
    recordDestStreamRef.current = null;
    recordAudioDestRef.current = null;
    if (monitorAudioRef.current) {
      monitorAudioRef.current.srcObject = null;
    }
    publishAudioMeterLevels(INITIAL_AUDIO_METER_LEVELS);
  }, [stopMicPipeline]);

  const stopPhysicalStream = useCallback(() => {
    if (videoStreamRef.current) {
      videoStreamRef.current.getTracks().forEach((track) => track.stop());
      videoStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setHasSignal(false);
    stopAudioPipeline();
    onAudioCaptureStatus(null);
  }, [stopAudioPipeline, onAudioCaptureStatus]);

  const scanCaptureDevices = useCallback(
    async (options?: {
      unlockLabels?: boolean;
      preferredLabel?: string;
    }): Promise<string> => {
      if (!navigator.mediaDevices?.enumerateDevices) {
        setDeviceStatus('API MediaDevices indisponível neste navegador.');
        return '';
      }
      try {
        let list = await navigator.mediaDevices.enumerateDevices();
        let rawVideoInputs = list.filter((d) => d.kind === 'videoinput');

        // Em ambiente Desktop Tauri, busca nomes nativos de hardware (UVC) via Rust
        let tauriVideoNames: string[] = [];
        const tauriInvoke = getInvoke();
        if (tauriInvoke && rawVideoInputs.some((d) => !d.label?.trim())) {
          try {
            const inventory = await tauriInvoke<{
              video_devices?: Array<{ name?: string }>;
            }>('list_capture_devices');
            tauriVideoNames = (inventory?.video_devices ?? [])
              .map((v) => v.name?.trim() ?? '')
              .filter(Boolean);
          } catch {
            // Segue com enumeração do navegador
          }
        }

        // Quando o navegador oculta os nomes reais por falta de permissão,
        // solicita um breve acesso de vídeo para desbloquear os nomes das placas
        if (
          options?.unlockLabels &&
          rawVideoInputs.length > 0 &&
          rawVideoInputs.every((d) => !d.label?.trim()) &&
          tauriVideoNames.length === 0 &&
          navigator.mediaDevices.getUserMedia
        ) {
          try {
            const probeStream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
            probeStream.getTracks().forEach((t) => t.stop());
            list = await navigator.mediaDevices.enumerateDevices();
            rawVideoInputs = list.filter((d) => d.kind === 'videoinput');
          } catch {
            // Permissão recusada ou dispositivo ocupado — mantém enumeração atual
          }
        }

        const videoInputs: DeviceOption[] = rawVideoInputs.map((d, idx) => {
          const rawLabel = d.label?.trim() || tauriVideoNames[idx] || '';
          return {
            deviceId: d.deviceId,
            label: formatCaptureDeviceLabel(rawLabel, idx),
          };
        });

        devicesRef.current = videoInputs;
        setDevices(videoInputs);
        onVideoDevicesDetected?.(videoInputs);
        if (videoInputs.length > 0) {
          const preferred = resolvePreferredCaptureDeviceId(
            videoInputs,
            selectedDeviceIdRef.current,
            options?.preferredLabel
          );
          setSelectedDeviceId(preferred);
          return preferred;
        }
        return '';
      } catch {
        setDeviceStatus('Não foi possível listar dispositivos de captura USB/UVC.');
        return '';
      }
    },
    [onVideoDevicesDetected]
  );

  // Parâmetros do monitor lidos no momento do uso: mexer no volume/atraso não
  // recria a captura de áudio nem reassina o listener de devicechange.
  const monitorParamsRef = useRef({ hdmiMonitor, hdmiMuted, hdmiGain, audioDelayMs, audioOutputId });
  monitorParamsRef.current = { hdmiMonitor, hdmiMuted, hdmiGain, audioDelayMs, audioOutputId };

  // Captura dedicada da faixa de áudio UAC 48kHz apenas da placa de captura (bloqueia loopback do PC)
  const startUsbAudioCapture = useCallback(
    async (explicitAudioId?: string, videoGroupId?: string) => {
      stopAudioPipeline();
      if (!navigator.mediaDevices?.getUserMedia) return;

      let targetAudioId: string | null = null;
      let matchReason: string = 'none';
      try {
        if (navigator.mediaDevices.enumerateDevices) {
          const allDevs = await navigator.mediaDevices.enumerateDevices();
          const audioIns = allDevs
            .filter((d) => d.kind === 'audioinput')
            .map((d) => ({
              deviceId: d.deviceId,
              label: d.label || '',
              groupId: d.groupId || '',
            }));
          const safeMatch = resolveSafeCaptureAudioInput(audioIns, {
            explicitDeviceId: explicitAudioId ?? selectedAudioInputId,
            videoGroupId,
          });
          targetAudioId = safeMatch.deviceId;
          matchReason = safeMatch.reason;
        }
      } catch {
        targetAudioId = null;
        matchReason = 'none';
      }

      // Nunca cai para o dispositivo padrão / Mixagem Estéreo do PC para não duplicar YouTube ou lives
      if (!targetAudioId) {
        onAudioCaptureStatus(
          matchReason === 'blocked_loopback'
            ? 'Proteção anti-retorno: entrada de mixagem/padrão do PC bloqueada para evitar áudio duplicado. Selecione a placa de captura em Configurações de Som.'
            : 'Nenhuma entrada de áudio da placa de captura detectada — áudio do PC não capturado para evitar eco ou duplicação.'
        );
        return;
      }

      const zeroLatencyActive = Boolean(audioQuality.zeroLatencyMode);
      // Áudio da placa sempre cru: eco, ruído e ganho automático do navegador
      // alterariam o som do jogo. O microfone tem seu próprio caminho.
      const requestedCh = getRequestedChannelCount(
        audioQuality.channelLayout,
        audioCapabilities.probed ? audioCapabilities.maxChannels : 8
      );
      const rawAudioOpts = {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: requestedCh },
        sampleRate: { ideal: audioQuality.sampleRateHz },
        sampleSize: { ideal: audioQuality.bitDepth },
        latency: { ideal: zeroLatencyActive ? 0.004 : 0.02 },
      } as MediaTrackConstraints;

      const safeStereoFallbackOpts = {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
        sampleRate: { ideal: 48000 },
        latency: { ideal: zeroLatencyActive ? 0.004 : 0.02 },
      } as MediaTrackConstraints;

      let aStream: MediaStream | null = null;
      try {
        aStream = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: { ...rawAudioOpts, deviceId: { exact: targetAudioId } },
        });
      } catch {
        try {
          aStream = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: { ...safeStereoFallbackOpts, deviceId: { exact: targetAudioId } },
          });
        } catch {
          aStream = null;
        }
      }

      if (!aStream || aStream.getAudioTracks().length === 0) {
        onAudioCaptureStatus(
          'Vídeo ativo sem áudio UAC — selecione a entrada da placa nas Configurações de Som.'
        );
        return;
      }

      audioStreamRef.current = aStream;
      const primaryTrack = aStream.getAudioTracks()[0];
      const trackLabel = primaryTrack?.label || 'Áudio USB/HDMI';
      const trackCaps =
        typeof primaryTrack?.getCapabilities === 'function'
          ? (primaryTrack.getCapabilities() as MediaTrackCapabilities & {
              channelCount?: { max?: number };
              sampleRate?: { max?: number };
              sampleSize?: { max?: number };
            })
          : undefined;
      const trackSettings =
        typeof primaryTrack?.getSettings === 'function'
          ? primaryTrack.getSettings()
          : undefined;

      const detectedCaps = normalizeAudioCapabilities({
        deviceLabel: trackLabel,
        maxChannels: trackCaps?.channelCount?.max ?? trackSettings?.channelCount ?? 2,
        activeChannels: trackSettings?.channelCount ?? 2,
        maxSampleRateHz: trackCaps?.sampleRate?.max ?? trackSettings?.sampleRate ?? 48000,
        activeSampleRateHz: trackSettings?.sampleRate ?? 48000,
        maxSampleSizeBits: trackCaps?.sampleSize?.max ?? trackSettings?.sampleSize ?? 16,
        source: 'browser',
      });
      onAudioCapabilitiesDetected?.(detectedCaps);

      onAudioCaptureStatus(
        `Capturando: ${trackLabel} (${formatChannelLayoutLabel(detectedCaps.activeChannels)} · ${formatAudioSampleRate(detectedCaps.activeSampleRateHz)})${zeroLatencyActive ? ' · Latência Zero (Bypass Direto)' : ''}`
      );

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const targetCtxRate = Math.min(
          192000,
          Math.max(48000, detectedCaps.activeSampleRateHz || audioQuality.sampleRateHz)
        );
        let ctx: AudioContext;
        try {
          ctx = new AudioCtx({
            sampleRate: targetCtxRate,
            latencyHint: zeroLatencyActive ? 0 : 'interactive',
          });
        } catch {
          try {
            ctx = new AudioCtx({ sampleRate: targetCtxRate, latencyHint: 'interactive' });
          } catch {
            ctx = new AudioCtx({ sampleRate: 48000, latencyHint: 'interactive' });
          }
        }
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        const source = ctx.createMediaStreamSource(aStream);
        const hdmiAnalyser = ctx.createAnalyser();
        hdmiAnalyser.fftSize = 256;
        hdmiAnalyser.smoothingTimeConstant = zeroLatencyActive ? 0.5 : 0.65;

        const gain = ctx.createGain();
        const dest = ctx.createMediaStreamDestination();
        const recordDest = ctx.createMediaStreamDestination();
        const captureRecordGain = ctx.createGain();
        captureRecordGain.gain.value = 1;

        // Preserva canais Surround discretos (5.1 / 7.1) na gravação quando a placa suporta
        const activeMultich = Math.min(
          ctx.destination.maxChannelCount || 8,
          Math.max(2, detectedCaps.activeChannels)
        );
        if (activeMultich > 2) {
          captureRecordGain.channelCount = activeMultich;
          captureRecordGain.channelCountMode = 'explicit';
          captureRecordGain.channelInterpretation = 'discrete';
          recordDest.channelCount = activeMultich;
          recordDest.channelCountMode = 'explicit';
          recordDest.channelInterpretation = 'discrete';
        }
        if (audioQuality.headphoneDownmixStereo) {
          dest.channelCount = 2;
          dest.channelCountMode = 'explicit';
          dest.channelInterpretation = 'speakers';
        } else if (activeMultich > 2) {
          dest.channelCount = activeMultich;
          dest.channelCountMode = 'explicit';
          dest.channelInterpretation = 'discrete';
        }

        const shouldPlayMonitor = monitorParamsRef.current.hdmiMonitor && !monitorParamsRef.current.hdmiMuted;
        gain.gain.value = shouldPlayMonitor ? Math.min(1.5, Math.max(0, monitorParamsRef.current.hdmiGain / 100)) : 0;

        let delay: DelayNode | null = null;
        let limiter: DynamicsCompressorNode | null = null;

        if (zeroLatencyActive) {
          // Modo Latência Zero: bypass total de DelayNode e lookahead do DynamicsCompressorNode
          source.connect(hdmiAnalyser);
          source.connect(gain);
          gain.connect(dest);
          source.connect(captureRecordGain);
          captureRecordGain.connect(recordDest);
        } else {
          delay = ctx.createDelay(1.0);
          if (activeMultich > 2) {
            delay.channelCount = activeMultich;
            delay.channelCountMode = 'explicit';
            delay.channelInterpretation = 'discrete';
          }
          delay.delayTime.value = Math.min(0.5, Math.max(0, monitorParamsRef.current.audioDelayMs) / 1000);

          limiter = ctx.createDynamicsCompressor();
          const limCfg = audioLimiterConfigRef.current;
          if (limCfg.enabled) {
            limiter.threshold.value = limCfg.thresholdDb;
            limiter.knee.value = 6;
            limiter.ratio.value = 12;
            limiter.attack.value = 0.003;
            limiter.release.value = 0.15;
          } else {
            limiter.threshold.value = 0;
            limiter.knee.value = 0;
            limiter.ratio.value = 1;
          }

          source.connect(delay);
          delay.connect(limiter);
          limiter.connect(hdmiAnalyser);
          limiter.connect(gain);
          gain.connect(dest);
          limiter.connect(captureRecordGain);
          captureRecordGain.connect(recordDest);
        }

        audioCtxRef.current = ctx;
        gainNodeRef.current = gain;
        delayNodeRef.current = delay;
        hdmiLimiterNodeRef.current = limiter;
        hdmiAnalyserRef.current = hdmiAnalyser;
        destAudioStreamRef.current = dest.stream;
        recordDestStreamRef.current = recordDest.stream;
        recordAudioDestRef.current = recordDest;

        if (monitorAudioRef.current) {
          monitorAudioRef.current.srcObject = dest.stream;
          monitorAudioRef.current.muted = !shouldPlayMonitor;
          monitorAudioRef.current.volume = 1;
          await applyAudioElementSink(monitorAudioRef.current, monitorParamsRef.current.audioOutputId);
          if (shouldPlayMonitor) {
            await monitorAudioRef.current.play().catch(() => undefined);
          }
        }
      } catch {
        const shouldPlayMonitor = monitorParamsRef.current.hdmiMonitor && !monitorParamsRef.current.hdmiMuted;
        destAudioStreamRef.current = aStream;
        fallbackAudioStreamRef.current = aStream;
        if (monitorAudioRef.current) {
          monitorAudioRef.current.srcObject = aStream;
          monitorAudioRef.current.muted = !shouldPlayMonitor;
          monitorAudioRef.current.volume = Math.min(1, Math.max(0, monitorParamsRef.current.hdmiGain / 100));
          await applyAudioElementSink(monitorAudioRef.current, monitorParamsRef.current.audioOutputId);
          if (shouldPlayMonitor) {
            await monitorAudioRef.current.play().catch(() => undefined);
          }
        }
      }
    },
    [
      stopAudioPipeline,
      selectedAudioInputId,
      audioQuality.channelLayout,
      audioQuality.sampleRateHz,
      audioQuality.bitDepth,
      audioQuality.headphoneDownmixStereo,
      audioQuality.zeroLatencyMode,
      audioCapabilities.probed,
      audioCapabilities.maxChannels,
      applyAudioElementSink,
      onAudioCaptureStatus,
      onAudioCapabilitiesDetected,
    ]
  );

  // Mixa entrada de microfone opcional apenas na gravação (sem eco no fone)
  useEffect(() => {
    if (!micConfig.enabled || !navigator.mediaDevices?.getUserMedia) {
      stopMicPipeline();
      onMicStatus?.(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const mStream = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: {
            deviceId: micConfig.deviceId ? { exact: micConfig.deviceId } : undefined,
            echoCancellation: micConfig.noiseSuppression,
            noiseSuppression: micConfig.noiseSuppression,
            autoGainControl: micConfig.noiseSuppression,
          },
        });
        if (cancelled) {
          mStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stopMicPipeline();
        micStreamRef.current = mStream;
        const label = mStream.getAudioTracks()[0]?.label || 'Microfone';
        onMicStatus?.(`Ativo: ${label}`);

        if (audioCtxRef.current) {
          const ctx = audioCtxRef.current;
          const micSource = ctx.createMediaStreamSource(mStream);
          const micLimiter = ctx.createDynamicsCompressor();
          const limCfg = audioLimiterConfigRef.current;
          if (limCfg.enabled && limCfg.applyToMic) {
            micLimiter.threshold.value = limCfg.thresholdDb;
            micLimiter.knee.value = 6;
            micLimiter.ratio.value = 12;
            micLimiter.attack.value = 0.003;
            micLimiter.release.value = 0.15;
          } else {
            micLimiter.threshold.value = 0;
            micLimiter.knee.value = 0;
            micLimiter.ratio.value = 1;
          }
          const micAnalyser = ctx.createAnalyser();
          micAnalyser.fftSize = 256;
          micAnalyser.smoothingTimeConstant = 0.65;

          const micGain = ctx.createGain();
          micGain.gain.value = micConfig.muted ? 0 : Math.min(1.5, Math.max(0, micConfig.gain / 100));
          micSource.connect(micGain);
          micGain.connect(micLimiter);
          micLimiter.connect(micAnalyser);
          if (recordAudioDestRef.current) {
            micLimiter.connect(recordAudioDestRef.current);
          }
          micGainNodeRef.current = micGain;
          micLimiterNodeRef.current = micLimiter;
          micAnalyserRef.current = micAnalyser;
        }
      } catch {
        if (!cancelled) {
          onMicStatus?.('Permissão de microfone recusada ou dispositivo indisponível.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    micConfig.enabled,
    micConfig.deviceId,
    micConfig.noiseSuppression,
    stopMicPipeline,
    onMicStatus,
  ]);

  useEffect(() => {
    if (micGainNodeRef.current && audioCtxRef.current) {
      const target =
        micConfig.enabled && !micConfig.muted
          ? Math.min(1.5, Math.max(0, micConfig.gain / 100))
          : 0;
      micGainNodeRef.current.gain.setTargetAtTime(
        target,
        audioCtxRef.current.currentTime,
        0.015
      );
    }
  }, [micConfig.enabled, micConfig.muted, micConfig.gain]);

  // Medidor de Áudio (VU Meter) em tempo real — roda apenas quando há sinal HDMI ou Mic ativo
  useEffect(() => {
    if (!hasSignal && !micConfig.enabled) {
      publishAudioMeterLevels(INITIAL_AUDIO_METER_LEVELS);
      return;
    }

    const hdmiBuf = new Float32Array(256);
    const micBuf = new Float32Array(256);

    const timer = window.setInterval(() => {
      // Sem nenhuma barra de áudio na tela (painel fechado, outra aba), não há o que medir
      if (document.hidden || !hasAudioMeterListeners()) return;
      const hdmiAn = hdmiAnalyserRef.current;
      const micAn = micAnalyserRef.current;
      if (!hdmiAn && !micAn) {
        publishAudioMeterLevels(INITIAL_AUDIO_METER_LEVELS);
        return;
      }

      let hdmiRes = { rmsPct: 0, peakPct: 0, db: -60, clipping: false };
      if (hdmiAn && !hdmiMuted) {
        hdmiAn.getFloatTimeDomainData(hdmiBuf);
        hdmiRes = computeAudioMeterLevel(hdmiBuf);
      }
      let micRes = { rmsPct: 0, peakPct: 0, db: -60, clipping: false };
      if (micAn && micConfig.enabled && !micConfig.muted) {
        micAn.getFloatTimeDomainData(micBuf);
        micRes = computeAudioMeterLevel(micBuf);
      }

      const masterRes = computeMasterMixLevel({
        hdmiPeakPct: hdmiRes.peakPct,
        hdmiDb: hdmiRes.db,
        hdmiMuted,
        micPeakPct: micRes.peakPct,
        micDb: micRes.db,
        micActive: micConfig.enabled,
        micMuted: micConfig.muted,
      });

      const hdmiRed = hdmiLimiterNodeRef.current ? Math.abs(hdmiLimiterNodeRef.current.reduction || 0) : 0;
      const micRed = micLimiterNodeRef.current ? Math.abs(micLimiterNodeRef.current.reduction || 0) : 0;

      publishAudioMeterLevels({
        hdmiPeakPct: hdmiRes.peakPct,
        hdmiRmsPct: hdmiRes.rmsPct,
        hdmiDb: hdmiRes.db,
        hdmiClipping: hdmiRes.clipping,
        micPeakPct: micRes.peakPct,
        micRmsPct: micRes.rmsPct,
        micDb: micRes.db,
        micClipping: micRes.clipping,
        masterPeakPct: masterRes.masterPeakPct,
        masterDb: masterRes.masterDb,
        masterClipping: masterRes.masterClipping,
        limiterReductionDb: Number(Math.max(hdmiRed, micRed).toFixed(1)),
        active: true,
      });
    }, 85);

    return () => window.clearInterval(timer);
  }, [hasSignal, hdmiMuted, micConfig.enabled, micConfig.muted]);

  // Câmera Picture-in-Picture (Facecam) independente da placa de captura
  useEffect(() => {
    const stopFacecam = () => {
      if (facecamStreamRef.current) {
        facecamStreamRef.current.getTracks().forEach((t) => t.stop());
        facecamStreamRef.current = null;
      }
      if (facecamVideoRef.current) {
        facecamVideoRef.current.srcObject = null;
      }
      facecamActiveRef.current = false;
    };

    if (!facecamConfig.enabled || !navigator.mediaDevices?.getUserMedia) {
      stopFacecam();
      onFacecamStatus?.(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: facecamConfig.deviceId ? { exact: facecamConfig.deviceId } : undefined,
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
          audio: false,
        });
        if (cancelled) {
          camStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stopFacecam();
        facecamStreamRef.current = camStream;
        if (facecamVideoRef.current) {
          facecamVideoRef.current.srcObject = camStream;
          facecamVideoRef.current.muted = true;
          await facecamVideoRef.current.play().catch(() => undefined);
        }
        facecamActiveRef.current = true;
        forceStandbyRedrawRef.current = true;
        const camLabel = formatCaptureDeviceLabel(
          camStream.getVideoTracks()[0]?.label || '',
          0
        );
        onFacecamStatus?.(`Facecam ativa: ${camLabel}`);
      } catch {
        if (!cancelled) {
          stopFacecam();
          onFacecamStatus?.(
            'Webcam indisponível ou permissão negada — prévia de posicionamento exibida no palco.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      stopFacecam();
    };
  }, [facecamConfig.enabled, facecamConfig.deviceId, onFacecamStatus]);

  const startPhysicalCapture = useCallback(
    async (deviceId?: string): Promise<{ connected: boolean; label: string }> => {
      setDeviceStatus(null);
      stopPhysicalStream();

      if (!navigator.mediaDevices?.getUserMedia) {
        setDeviceStatus('Captura de vídeo USB não suportada neste ambiente.');
        return { connected: false, label: '' };
      }

      try {
        // Pede à placa o tamanho escolhido (ou Full HD no automático), não o do monitor.
        const { width: idealW, height: idealH } = idealCaptureSize(
          captureResolutionRef.current
        );
        const vStream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            width: { ideal: idealW },
            height: { ideal: idealH },
            frameRate: { ideal: effectiveFpsRef.current },
          },
          audio: false,
        });

        videoStreamRef.current = vStream;
        const primaryVideoTrack = vStream.getVideoTracks()[0];
        const trackLabel = primaryVideoTrack?.label
          ? formatCaptureDeviceLabel(primaryVideoTrack.label, 0)
          : '';
        const actualDeviceId =
          primaryVideoTrack?.getSettings?.().deviceId || deviceId || '';
        const videoGroupId = primaryVideoTrack?.getSettings?.().groupId || '';
        const reportedSignal = readSignalInfo(primaryVideoTrack?.getSettings?.());
        setSignalInfo(reportedSignal);
        onSignalInfo?.(reportedSignal);

        if (primaryVideoTrack) {
          primaryVideoTrack.onended = () => {
            if (videoStreamRef.current === vStream) {
              setHasSignal(false);
              setDeviceStatus(
                'Sinal da placa perdido — clique em Forçar Reconexão para restabelecer o vídeo.'
              );
            }
          };
        }

        if (videoRef.current) {
          videoRef.current.srcObject = vStream;
          videoRef.current.muted = true;
          await videoRef.current.play();
        }
        setHasSignal(true);
        setDeviceStatus(null);

        // Atualiza imediatamente o nome real da placa conectada na lista
        if (actualDeviceId && trackLabel) {
          setSelectedDeviceId(actualDeviceId);
          setDevices((prev) => {
            const exists = prev.some((d) => d.deviceId === actualDeviceId);
            if (exists) {
              return prev.map((d) =>
                d.deviceId === actualDeviceId ? { ...d, label: trackLabel } : d
              );
            }
            return [{ deviceId: actualDeviceId, label: trackLabel }, ...prev];
          });
        }

        await scanCaptureDevices({
          unlockLabels: false,
          preferredLabel: trackLabel || undefined,
        });
        await startUsbAudioCapture(
          selectedAudioInputId || undefined,
          videoGroupId || undefined
        );
        return { connected: true, label: trackLabel || 'Placa de captura' };
      } catch {
        setHasSignal(false);
        setDeviceStatus(
          'Aguardando sinal da placa de captura — conecte via USB/HDMI ou clique em Forçar Reconexão.'
        );
        return { connected: false, label: '' };
      }
    },
    [
      stopPhysicalStream,
      onSignalInfo,
      scanCaptureDevices,
      startUsbAudioCapture,
      selectedAudioInputId,
    ]
  );

  const autoConnectAllowedRef = useRef(true);
  const autoConnectBusyRef = useRef(false);

  // Reinicia completamente o stream UVC/UAC para recuperar imagem travada ou tela preta
  const forceReconnectCapture = useCallback(async () => {
    if (isReconnecting) return;
    setIsReconnecting(true);
    autoConnectAllowedRef.current = true;
    autoConnectBusyRef.current = true;
    const previousLabel =
      devicesRef.current.find((d) => d.deviceId === selectedDeviceIdRef.current)
        ?.label || '';
    showToast('Reiniciando conexão com a placa de captura...');

    try {
      stopPhysicalStream();
      // Aguarda a liberação limpa do driver USB/UVC antes de reabrir a captura
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      const targetId = await scanCaptureDevices({
        unlockLabels: true,
        preferredLabel: previousLabel || undefined,
      });
      const result = await startPhysicalCapture(targetId || undefined);
      if (result.connected) {
        showToast(`Placa reconectada: ${result.label}`);
      } else {
        showToast('Sem sinal da placa — verifique o cabo USB/HDMI.');
      }
    } finally {
      autoConnectBusyRef.current = false;
      setIsReconnecting(false);
    }
  }, [isReconnecting, showToast, stopPhysicalStream, scanCaptureDevices, startPhysicalCapture]);

  // Alterna a conexão pelo botão, atalho ou barra da tela cheia. Desconectar à mão desliga a
  // conexão automática até a próxima conexão manual.
  const toggleCaptureConnection = useCallback(() => {
    if (hasSignal) {
      autoConnectAllowedRef.current = false;
      stopPhysicalStream();
    } else {
      autoConnectAllowedRef.current = true;
      void startPhysicalCapture(selectedDeviceId || undefined);
    }
  }, [hasSignal, stopPhysicalStream, startPhysicalCapture, selectedDeviceId]);

  // Conexão automática: quando uma placa de captura é identificada (ao abrir o app ou ao plugá-la),
  // o app conecta sozinho e mostra o vídeo. Só tenta uma vez por evento, sem laços de reconexão.
  const autoConnectCaptureCard = useCallback(
    async (deviceId: string) => {
      if (!deviceId || !autoConnectAllowedRef.current || autoConnectBusyRef.current) return;
      if (hasSignalRef.current) return;
      const device = devicesRef.current.find((d) => d.deviceId === deviceId);
      if (!device || !isCaptureVideoDevice(device.label)) return;
      autoConnectBusyRef.current = true;
      try {
        const result = await startPhysicalCapture(deviceId);
        if (result.connected) showToast(`Placa conectada: ${result.label}`);
      } finally {
        autoConnectBusyRef.current = false;
      }
    },
    [startPhysicalCapture, showToast]
  );

  // Atualiza a lista quando uma placa USB/HDMI é plugada ou removida e conecta sozinho se for uma placa de captura
  useEffect(() => {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.addEventListener) return;
    const handleDeviceChange = () => {
      void scanCaptureDevices({ unlockLabels: false }).then((id) => {
        // Placa removida: rearma a conexão automática para a próxima vez que for plugada,
        // mesmo que o usuário tenha desconectado à mão antes.
        if (!devicesRef.current.some((d) => isCaptureVideoDevice(d.label))) {
          autoConnectAllowedRef.current = true;
        }
        if (id) void autoConnectCaptureCard(id);
      });
    };
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [scanCaptureDevices, autoConnectCaptureCard]);

  // Ao abrir o app, lista as placas e conecta sozinho se houver uma placa de captura
  const initializedRef = useRef(false);
  const stopPhysicalStreamRef = useRef(stopPhysicalStream);
  useEffect(() => {
    stopPhysicalStreamRef.current = stopPhysicalStream;
  }, [stopPhysicalStream]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    void scanCaptureDevices({ unlockLabels: false }).then((id) => {
      if (id) void autoConnectCaptureCard(id);
    });
  }, [scanCaptureDevices, autoConnectCaptureCard]);

  useEffect(() => {
    return () => {
      stopPhysicalStreamRef.current();
    };
  }, []);

  // Garante retomada do vídeo da facecam ao voltar para a aba Captura USB
  useEffect(() => {
    if (!isStudioTabActive) return;
    if (facecamActiveRef.current && facecamVideoRef.current?.srcObject) {
      if (facecamVideoRef.current.paused) {
        facecamVideoRef.current.play().catch(() => undefined);
      }
      forceStandbyRedrawRef.current = true;
    }
  }, [isStudioTabActive]);

  // Troca entrada de áudio USB ao vivo se o usuário mudar o dispositivo no Mixer
  const prevAudioInputRef = useRef(selectedAudioInputId);
  useEffect(() => {
    if (prevAudioInputRef.current === selectedAudioInputId) return;
    prevAudioInputRef.current = selectedAudioInputId;
    if (hasSignal) {
      const videoGroupId =
        videoStreamRef.current?.getVideoTracks?.()[0]?.getSettings?.().groupId || '';
      startUsbAudioCapture(selectedAudioInputId || undefined, videoGroupId || undefined);
    }
  }, [selectedAudioInputId, hasSignal, startUsbAudioCapture]);

  // Reconfigura o pipeline de áudio ao vivo ao alternar Modo Latência Zero com placa conectada
  const prevZeroLatencyRef = useRef(audioQuality.zeroLatencyMode);
  useEffect(() => {
    if (prevZeroLatencyRef.current === audioQuality.zeroLatencyMode) return;
    prevZeroLatencyRef.current = audioQuality.zeroLatencyMode;
    if (hasSignal) {
      const videoGroupId =
        videoStreamRef.current?.getVideoTracks?.()[0]?.getSettings?.().groupId || '';
      startUsbAudioCapture(selectedAudioInputId || undefined, videoGroupId || undefined);
    }
  }, [audioQuality.zeroLatencyMode, hasSignal, selectedAudioInputId, startUsbAudioCapture]);

  // Loop de renderização da captura USB + legendas da tradução + HDR P3
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    if (hdrEnabled && hdrSupport.supported) {
      try {
        ctx = canvas.getContext('2d', {
          alpha: false,
          desynchronized: true,
          colorSpace: 'display-p3',
        });
      } catch {
        ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
      }
    }
    if (!ctx) {
      try {
        ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
      } catch {
        ctx = canvas.getContext('2d');
      }
    }
    if (!ctx) return;

    let rafId = 0;

    const drawFrame = (timeMs: number) => {
      const isLiveVideo =
        hasSignalRef.current && videoRef.current && videoRef.current.readyState >= 2;

      if (!isLiveVideo) {
        if ((!isStudioTabActiveRef.current || document.hidden) && !isRecordingRef.current) {
          return;
        }
        if (!forceStandbyRedrawRef.current && timeMs - lastDrawMsRef.current < 1000) {
          return;
        }
        forceStandbyRedrawRef.current = false;
      } else if (videoRef.current) {
        // Só o preview: sem quadro novo da fonte e sem mudança de interface, redesenhar produz
        // exatamente a mesma imagem. Gravação, replay, Frame Gen e facecam seguem sem pular.
        const vid = videoRef.current;
        const reading = readSourceFrames(vid, sourceCountLastTimeRef.current);
        if (
          canSkipPreviewDraw({
            isRecording: isRecordingRef.current,
            replayEnabled: enhancementsRef.current.instantReplayEnabled,
            frameGenEnabled: frameGenConfigRef.current.enabled,
            facecamEnabled: facecamConfigRef.current.enabled,
            hasFrameCounter: hasVideoFrameCounter(vid),
            newSourceFrames: reading.frames,
            dirty: drawDirtyRef.current,
            msSinceLastDraw: timeMs - lastDrawMsRef.current,
          })
        ) {
          return;
        }
      }
      drawDirtyRef.current = false;
      lastDrawMsRef.current = timeMs;

      const w = canvas.width;
      const h = canvas.height;
      const scaleX = w / 1280;
      const scaleY = h / 720;

      ctx.setTransform(1, 0, 0, 1, 0, 0);

      if (isLiveVideo && videoRef.current) {
        const vid = videoRef.current;
        const fg = frameGenConfigRef.current;
        const enh = enhancementsRef.current;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = isRecordingRef.current ? 'high' : 'medium';

        const combinedFilter = combinedCanvasFilterRef.current;

        ctx.save();
        if (enh.mirrorHorizontal) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        if ('filter' in ctx) {
          ctx.filter = combinedFilter;
        }

        const sourceReading = readSourceFrames(vid, sourceCountLastTimeRef.current);
        if (sourceReading.frames > 0) {
          sourceCountLastTimeRef.current = sourceReading.id;
          sourceCountRef.current += sourceReading.frames;
        }
        const srcW = vid.videoWidth || w;
        const srcH = vid.videoHeight || h;
        const cropRect = computeCroppedSourceRect(srcW, srcH, cropConfigRef.current);

        if (fg.enabled) {
          frameGenRendererRef.current.draw(
            ctx,
            vid,
            cropRect,
            w,
            h,
            timeMs,
            fg,
            effectiveFpsRef.current
          );
        } else {
          ctx.drawImage(
            vid,
            cropRect.sx,
            cropRect.sy,
            cropRect.sw,
            cropRect.sh,
            0,
            0,
            w,
            h
          );
        }

        if ('filter' in ctx) {
          ctx.filter = 'none';
        }
        ctx.restore();
        ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      } else {
        drawStandbyScreen(ctx, w, h, scaleX, scaleY, {
          logo: capyLogoImgRef.current,
          statusText: deviceStatusRef.current,
          presetLabel:
            IMAGE_PRESET_OPTIONS.find((p) => p.id === imageConfigRef.current.preset)?.label ??
            'Personalizado',
          filterLabel:
            FILTER_PRESETS.find((p) => p.id === enhancementsRef.current.filterPreset)?.label ??
            'VANILLA',
          sharpness: enhancementsRef.current.sharpness,
        });
      }

      // Tradução do texto do jogo      // Tradução do texto do jogo (OCR + tradução offline)
      const translationToDraw = translationBoxesRef.current;
      if (translationToDraw.length > 0) {
        drawTranslationBoxes(ctx, translationToDraw, translationStyleRef.current);
      }

      // Picture-in-Picture da Facecam (com cantos arredondados, espelho e borda)
      const camCfg = facecamConfigRef.current;
      if (camCfg.enabled) {
        const camVid = facecamVideoRef.current;
        const hasLiveCam = Boolean(
          facecamActiveRef.current && camVid && camVid.readyState >= 2
        );
        drawFacecamPip(ctx, scaleX, scaleY, camCfg, camVid, hasLiveCam, facecamCanvasRef);
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);

    };

    drawFrameRef.current = drawFrame;

    const renderFrame = (timeMs: number) => {
      rafId = requestAnimationFrame(renderFrame);
      drawFrame(timeMs);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      drawFrameRef.current = null;
    };
  }, [
    captureProfile.pixelFormat,
    canvasDims.width,
    canvasDims.height,
    hdrEnabled,
    hdrSupport.supported,
  ]);

  // Clock Web Worker sem throttling para manter 60 fps constantes mesmo quando o CapiView
  // fica atrás de um jogo em tela cheia durante a gravação.
  useEffect(() => {
    if (!isRecording) return;
    const targetFps = Math.min(120, Math.max(30, effectiveFpsRef.current || 60));
    const intervalMs = Math.max(8, Math.floor(1000 / targetFps));
    const minGapMs = Math.max(7, 1000 / targetFps - 2);

    const onTick = () => {
      const now = performance.now();
      if (now - lastDrawMsRef.current >= minGapMs) {
        drawFrameRef.current?.(now);
      }
    };

    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    let fallbackTimer: number | null = null;

    try {
      const workerCode = `
        let timer = null;
        self.onmessage = (e) => {
          if (e.data && e.data.type === 'start') {
            if (timer) clearInterval(timer);
            const ms = Math.max(8, Math.min(66, Number(e.data.intervalMs) || 16));
            timer = setInterval(() => self.postMessage(0), ms);
          } else if (e.data && e.data.type === 'stop') {
            if (timer) { clearInterval(timer); timer = null; }
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      worker.onmessage = onTick;
      worker.postMessage({ type: 'start', intervalMs });
    } catch {
      fallbackTimer = window.setInterval(onTick, intervalMs);
    }

    return () => {
      if (worker) {
        try {
          worker.postMessage({ type: 'stop' });
          worker.terminate();
        } catch {
          // ignore
        }
      }
      if (workerUrl) {
        URL.revokeObjectURL(workerUrl);
      }
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer);
      }
    };
  }, [isRecording]);

  const recordedUrlRef = useRef<string | null>(null);
  // Sempre a versão mais recente: o fim da gravação (onstop) acontece muito depois de ela começar
  const onRecordingBlobRef = useRef(onRecordingBlob);
  onRecordingBlobRef.current = onRecordingBlob;

  useEffect(() => {
    if (!isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') return;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') return;

    try {
      const videoStream = canvas.captureStream(effectiveFps);
      const combinedTracks = [...videoStream.getVideoTracks()];
      const audioTracks =
        recordDestStreamRef.current?.getAudioTracks() ??
        destAudioStreamRef.current?.getAudioTracks() ??
        [];
      if (audioTracks.length > 0) {
        combinedTracks.push(audioTracks[0]);
      }
      const stream = new MediaStream(combinedTracks);

      const audioPlan = evaluateAudioCapturePlan(
        audioQuality,
        audioCapabilities,
        recordingConfig.format
      );
      const preferredMime =
        recordingConfig.format === 'mp4' &&
        !audioPlan.isLosslessCodec &&
        MediaRecorder.isTypeSupported('video/mp4;codecs=avc1,mp4a.40.2')
          ? 'video/mp4;codecs=avc1,mp4a.40.2'
          : recordingConfig.format === 'mp4' &&
            MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')
          ? 'video/mp4;codecs=avc1'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
          ? 'video/webm;codecs=vp9,opus'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm';

      const targetAudioBps = Math.min(
        510000,
        Math.max(128000, audioPlan.estimatedAudioBitrateKbps * 1000)
      );
      const recorder = new MediaRecorder(stream, {
        mimeType: preferredMime,
        audioBitsPerSecond: targetAudioBps,
        videoBitsPerSecond: recordingConfig.bitrateKbps * 1000,
      });
      recordedChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: preferredMime });
        if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
        // O captureStream do canvas não precisa mais produzir quadros (o áudio é compartilhado: fica)
        videoStream.getVideoTracks().forEach((t) => t.stop());
        // No app instalado o arquivo já vai para o disco: não mantém uma cópia do vídeo na memória
        const url = canSaveToDisk() ? null : URL.createObjectURL(blob);
        recordedUrlRef.current = url;
        setRecordedUrl(url);
        setLastFileName(
          buildRecordingFileName(
            recordingConfig.filenamePattern,
            recordingConfig.format
          )
        );
        onRecordingBlobRef.current(blob);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
    } catch {
      setDeviceStatus('Gravação local via navegador indisponível neste ambiente.');
    }
  }, [
    isRecording,
    effectiveFps,
    recordingConfig.format,
    recordingConfig.filenamePattern,
    recordingConfig.bitrateKbps,
    audioQuality,
    audioCapabilities,
  ]);

  // Buffer circular de Replay Instantâneo
  useEffect(() => {
    const stopReplay = () => {
      if (replayRecorderRef.current && replayRecorderRef.current.state !== 'inactive') {
        try {
          replayRecorderRef.current.stream.getVideoTracks().forEach((t) => t.stop());
          replayRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      replayRecorderRef.current = null;
      replayInitChunkRef.current = null;
      replayRollingChunksRef.current = [];
    };

    if (!enhancements.instantReplayEnabled) {
      stopReplay();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') return;

    stopReplay();
    try {
      const videoStream = canvas.captureStream(Math.min(60, effectiveFps));
      const tracks = [...videoStream.getVideoTracks()];
      const audioTrack =
        recordDestStreamRef.current?.getAudioTracks()[0] ??
        destAudioStreamRef.current?.getAudioTracks()[0];
      if (audioTrack) tracks.push(audioTrack);
      const stream = new MediaStream(tracks);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      replayMimeRef.current = mime;

      const recorder = new MediaRecorder(stream, { mimeType: mime });
      const maxChunks = enhancements.instantReplaySec;
      recorder.ondataavailable = (evt) => {
        if (evt.data.size <= 0) return;
        if (!replayInitChunkRef.current) {
          replayInitChunkRef.current = evt.data;
          return;
        }
        replayRollingChunksRef.current.push(evt.data);
        if (replayRollingChunksRef.current.length > maxChunks) {
          replayRollingChunksRef.current.shift();
        }
      };
      recorder.start(1000);
      replayRecorderRef.current = recorder;
    } catch {
      // Silencioso caso o ambiente bloqueie segundo MediaRecorder
    }

    return () => {
      stopReplay();
    };
  }, [enhancements.instantReplayEnabled, enhancements.instantReplaySec, effectiveFps]);

  const handleTakeScreenshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Aviso imediato de que o print foi tirado: borda iluminada + som de câmera
    setShutterFlashKey((k) => k + 1);
    playShutterSound();
    try {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const fileName = `CapiView_Screenshot_${stamp}.png`;
      const width = canvas.width;
      const height = canvas.height;

      const addToGallery = (savedFileName: string, dir: string, url: string, sizeBytes: number) => {
        onGalleryItemCaptured?.({
          id: `shot-${Date.now()}-${Math.round(Math.random() * 1000)}`,
          kind: 'screenshot',
          fileName: savedFileName,
          outputDir: dir,
          mimeType: 'image/png',
          sizeMb: Number((Math.max(1024, sizeBytes) / (1024 * 1024)).toFixed(2)),
          width,
          height,
          createdAtMs: Date.now(),
          url,
        });
      };
      const downloadBlobInBrowser = (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        // A Galeria do navegador continua mostrando a imagem: a URL fica até o item sair da lista
        addToGallery(fileName, recordingConfig.outputDir, url, blob.size);
        showToast('Screenshot PNG salvo na Galeria');
      };

      // Um único PNG, codificado fora do caminho síncrono (toBlob), sem Base64 na memória
      canvas.toBlob((blob) => {
        if (!blob) {
          showToast('Não foi possível salvar o screenshot');
          return;
        }
        if (!canSaveToDisk()) {
          downloadBlobInBrowser(blob);
          return;
        }
        // App instalado: grava em Vídeos\CapiView (a mesma pasta das gravações)
        saveMediaBlob(fileName, blob, recordingConfig.outputDir)
          .then((saved) => {
            if (!saved) {
              downloadBlobInBrowser(blob);
              return;
            }
            addToGallery(
              saved.fileName,
              saved.dir,
              fileToAssetUrl(joinDiskPath(saved.dir, saved.fileName)),
              blob.size
            );
            showToast(`Screenshot salvo em ${describeSavedFolder(saved.dir)}`);
          })
          .catch(() => showToast('Não foi possível salvar o screenshot na pasta de vídeos'));
      }, 'image/png');
    } catch {
      showToast('Não foi possível salvar o screenshot');
    }
  }, [showToast, onGalleryItemCaptured, recordingConfig.outputDir]);

  const handleSaveInstantReplay = useCallback(() => {
    const parts: Blob[] = [];
    if (replayInitChunkRef.current) parts.push(replayInitChunkRef.current);
    parts.push(...replayRollingChunksRef.current);
    if (parts.length === 0) {
      showToast('Buffer do Replay aquecendo — aguarde 2 segundos');
      return;
    }
    const blob = new Blob(parts, { type: replayMimeRef.current });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const fileName = `CapiView_Replay_${enhancements.instantReplaySec}s_${stamp}.webm`;
    const durationSec = Math.max(
      1,
      replayRollingChunksRef.current.length || enhancements.instantReplaySec
    );
    const finish = (savedFileName: string, dir: string, message: string, onDisk = false) => {
      // Arquivo no disco: a Galeria usa o arquivo e a cópia em memória é solta
      const itemUrl = onDisk ? fileToAssetUrl(joinDiskPath(dir, savedFileName)) : url;
      if (onDisk) window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      if (onGalleryItemCaptured) {
        onGalleryItemCaptured({
          id: `replay-${Date.now()}-${Math.round(Math.random() * 1000)}`,
          kind: 'replay_clip',
          fileName: savedFileName,
          outputDir: dir,
          mimeType: replayMimeRef.current,
          sizeMb: Number((blob.size / (1024 * 1024)).toFixed(2)),
          durationSec,
          createdAtMs: Date.now(),
          url: itemUrl,
        });
      } else {
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
      showToast(message);
    };
    const downloadInBrowser = () => {
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      finish(
        fileName,
        recordingConfig.outputDir,
        `Clipe de ${enhancements.instantReplaySec}s salvo na Galeria`
      );
    };

    if (!canSaveToDisk()) {
      downloadInBrowser();
      return;
    }
    // App instalado: grava em Vídeos\CapiView (a mesma pasta das gravações)
    saveMediaBlob(fileName, blob, recordingConfig.outputDir)
      .then((saved) => {
        if (!saved) {
          downloadInBrowser();
          return;
        }
        finish(
          saved.fileName,
          saved.dir,
          `Clipe de ${enhancements.instantReplaySec}s salvo em ${describeSavedFolder(saved.dir)}`,
          true
        );
      })
      .catch(() => showToast('Não foi possível salvar o clipe na pasta de vídeos'));
  }, [
    enhancements.instantReplaySec,
    showToast,
    onGalleryItemCaptured,
    recordingConfig.outputDir,
  ]);

  // Expõe ações rápidas para Atalhos Globais de Teclado (Hotkeys)
  useEffect(() => {
    if (!studioActionsRef) return;
    studioActionsRef.current = {
      toggleCaptureConnection,
      takeScreenshot: handleTakeScreenshot,
      saveReplayClip: handleSaveInstantReplay,
      forceReconnect: () => {
        void forceReconnectCapture();
      },
      toggleFullscreen,
    };
    return () => {
      studioActionsRef.current = null;
    };
  }, [
    studioActionsRef,
    toggleCaptureConnection,
    handleTakeScreenshot,
    handleSaveInstantReplay,
    forceReconnectCapture,
    toggleFullscreen,
  ]);

  const handleCopyDiagnostics = useCallback(async () => {
    let appVersion: string | null = null;
    try {
      const v = await getInvoke()?.('get_app_version');
      if (typeof v === 'string') appVersion = v;
    } catch {
      appVersion = null;
    }
    const device = devices.find((d) => d.deviceId === selectedDeviceId);
    const report = buildDiagnosticReport({
      appVersion,
      deviceLabel: device?.label ?? null,
      deviceCount: devices.length,
      signalWidth: signalInfo?.width ?? null,
      signalHeight: signalInfo?.height ?? null,
      signalFps: signalInfo?.fps ? Math.round(signalInfo.fps) : null,
      measuredFps: measuredSourceFps,
      targetFps: effectiveFps,
      monitorFps,
      canvasWidth: canvasDims.width,
      canvasHeight: canvasDims.height,
      health: signalHealth,
      connected: hasSignal,
      frameGenEnabled: frameGenConfig.enabled,
      recording: isRecording,
      userAgent: navigator.userAgent,
      generatedAt: new Date(),
    });
    const ok = await copyTextToClipboard(report);
    showToast(ok ? 'Diagnóstico copiado. Cole na conversa de suporte.' : 'Não consegui copiar o diagnóstico.');
  }, [
    devices,
    selectedDeviceId,
    signalInfo,
    measuredSourceFps,
    effectiveFps,
    monitorFps,
    canvasDims,
    signalHealth,
    hasSignal,
    frameGenConfig.enabled,
    isRecording,
    showToast,
  ]);

  return (
    <section
      aria-label="Monitor da Placa de Captura"
      className="flex-1 min-h-0 flex flex-col bg-black"
    >
      {/* Filtro SVG GPU para suavização de bordas + Nitidez Adaptativa */}
      <svg className="sr-only" aria-hidden="true">
        <defs>
          <filter id="capiview-sharpen">
            {imageFilterPipeline.blurStdDeviation > 0 ? (
              <>
                <feGaussianBlur
                  in="SourceGraphic"
                  stdDeviation={imageFilterPipeline.blurStdDeviation}
                  result="aaSmooth"
                />
                <feConvolveMatrix
                  in="aaSmooth"
                  order="3"
                  kernelMatrix={imageFilterPipeline.sharpenKernel}
                  preserveAlpha="true"
                />
              </>
            ) : (
              <feConvolveMatrix
                order="3"
                kernelMatrix={imageFilterPipeline.sharpenKernel}
                preserveAlpha="true"
              />
            )}
          </filter>
        </defs>
      </svg>

      <StudioTopBar
        applyImagePreset={applyImagePreset}
        canvasDims={canvasDims}
        devices={devices}
        effectiveFps={effectiveFps}
        enhancements={enhancements}
        fitMode={fitMode}
        forceReconnectCapture={forceReconnectCapture}
        frameGenConfig={frameGenConfig}
        frameGenPlan={frameGenPlan}
        handleSaveInstantReplay={handleSaveInstantReplay}
        handleTakeScreenshot={handleTakeScreenshot}
        hasSignal={hasSignal}
        hdrEnabled={hdrEnabled}
        hdrSupport={hdrSupport}
        hotkeyBindings={hotkeyBindings}
        imageConfig={imageConfig}
        isReconnecting={isReconnecting}
        lastFileName={lastFileName}
        measuredSourceFps={measuredSourceFps}
        onChangeFitMode={onChangeFitMode}
        onToggleTelemetrySidebar={onToggleTelemetrySidebar}
        onUpdateEnhancements={onUpdateEnhancements}
        recordedUrl={recordedUrl}
        recordingConfig={recordingConfig}
        scanCaptureDevices={scanCaptureDevices}
        selectedDeviceId={selectedDeviceId}
        setSelectedDeviceId={setSelectedDeviceId}
        signalInfo={signalInfo}
        startPhysicalCapture={startPhysicalCapture}
        telemetrySidebarOpen={telemetrySidebarOpen}
        toggleCaptureConnection={toggleCaptureConnection}
        toggleFullscreen={toggleFullscreen}
        onCopyDiagnostics={handleCopyDiagnostics}
      />
      {/* Vídeo mudo dentro da viewport (opacidade mínima 0.01 evita pausa/throttling do decodificador no Chromium) */}
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className="fixed top-0 left-0 w-2 h-2 opacity-[0.01] pointer-events-none -z-50"
      />
      <video
        ref={facecamVideoRef}
        autoPlay
        muted
        playsInline
        className="fixed top-0 left-0 w-2 h-2 opacity-[0.01] pointer-events-none -z-50"
      />
      <audio ref={monitorAudioRef} autoPlay playsInline className="hidden" />

      {/* Palco de vídeo edge-to-edge */}
      <div
        ref={stageContainerRef}
        onMouseMove={
          isFullscreen
            ? (event) => {
                wakeFullscreenHud();
                handleStagePointerMove(event);
              }
            : undefined
        }
        onMouseDown={isFullscreen ? handleStagePointerDown : undefined}
        onDoubleClick={toggleFullscreen}
        data-cursor-hidden={isFullscreen && cursorHidden ? 'true' : undefined}
        className={
          isFullscreen
            ? `fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden${
                cursorHidden ? ' capiview-cursor-hidden' : ''
              }`
            : 'relative w-full flex-1 min-h-[380px] flex items-center justify-center overflow-hidden bg-black'
        }
      >
        <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
          <canvas
            ref={canvasRef}
            data-testid="broadcast-preview-canvas"
            width={canvasDims.width}
            height={canvasDims.height}
            className={`w-full h-full block ${
              fitMode === 'contain' ? 'object-contain' : 'object-cover'
            } cursor-default`}
          />
        </div>

        {/* Grade de enquadramento (Regra dos Terços) opcional */}
        {enhancements.showSafeGrid && (
          <div
            aria-hidden="true"
            data-testid="canvas-safe-grid"
            className="pointer-events-none absolute inset-0 z-10 grid grid-cols-3 grid-rows-3"
          >
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="border border-white/[0.12]" />
            ))}
          </div>
        )}

        {/* Indicador pulsante na borda durante gravação */}
        {isRecording && (
          <div
            aria-hidden="true"
            data-testid="recording-pulse-border"
            className="pointer-events-none absolute inset-0 z-10 border-2 border-rose-500 shadow-[inset_0_0_24px_rgba(244,63,94,0.42)] animate-pulse"
          />
        )}

        {/* Aviso discreto quando a placa está conectada mas sem imagem útil */}
        {hasSignal && signalHealth !== 'ok' && (
          <div
            role="status"
            data-testid="signal-health-notice"
            data-health={signalHealth}
            className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-950/90 border border-amber-500/40 text-xs text-amber-200 shadow-lg"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>
              {signalHealth === 'frozen'
                ? 'A placa não está enviando imagem nova. Verifique o cabo USB/HDMI ou use Forçar reconexão.'
                : 'A imagem está totalmente preta há bastante tempo. Pode ser só uma tela de carregamento; se não for, confira se o console está ligado e o cabo HDMI.'}
            </span>
          </div>
        )}

        {/* Efeito de print: a key reinicia a animação a cada print */}
        {shutterFlashKey > 0 && (
          <div
            key={shutterFlashKey}
            aria-hidden="true"
            data-testid="screenshot-flash"
            className="capiview-shutter-flash pointer-events-none absolute inset-0 z-40"
          />
        )}

        {/* Toast discreto de ação (Screenshot / Clipe Replay) */}
        {stageToast && (
          <div
            role="status"
            data-testid="studio-stage-toast"
            className="pointer-events-none absolute bottom-4 left-4 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-950/90 border border-emerald-500/40 text-xs font-medium text-emerald-200 backdrop-blur-md shadow-lg"
          >
            <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            <span>{stageToast}</span>
          </div>
        )}

        {perfOverlayVisible && perfMetrics && (
          <StudioPerfOverlay
            perfMetrics={perfMetrics}
            effectiveFps={effectiveFps}
            monitorFps={monitorFps}
            hasSignal={hasSignal}
            isRecording={isRecording}
            frameGenEnabled={frameGenConfig.enabled}
            frameGenMultiplier={frameGenPlan.effectiveMultiplier}
            frameGenOutputFps={frameGenPlan.outputFps}
            measuredSourceFps={measuredSourceFps}
          />
        )}

        {/* Controle discreto de volume no canto inferior direito (modo janela) */}
        {!isFullscreen && (
          <div
            data-testid="fullscreen-volume-control"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="group absolute bottom-4 right-4 z-20 flex items-center gap-0 hover:gap-2.5 focus-within:gap-2.5 px-2.5 py-2 rounded-lg bg-zinc-950/65 hover:bg-zinc-950/90 focus-within:bg-zinc-950/90 backdrop-blur-md border border-white/10 opacity-60 hover:opacity-100 focus-within:opacity-100 transition-all duration-200"
          >
            <button
              type="button"
              onClick={onToggleHdmiMute}
              aria-label={hdmiMuted ? 'Ativar som da captura' : 'Silenciar som da captura'}
              title="Volume da captura (passe o mouse para ajustar)"
              className={`p-0.5 rounded transition-colors cursor-pointer ${
                hdmiMuted ? 'text-rose-400' : 'text-zinc-200 hover:text-white'
              }`}
            >
              {hdmiMuted || hdmiGain === 0 ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <div className="w-0 overflow-hidden opacity-0 group-hover:w-32 group-hover:opacity-100 group-focus-within:w-32 group-focus-within:opacity-100 transition-all duration-200 flex items-center gap-2 shrink-0">
              <input
                type="range"
                aria-label="Volume rápido da captura"
                min={0}
                max={100}
                value={hdmiMuted ? 0 : hdmiGain}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (hdmiMuted && next > 0) onToggleHdmiMute();
                  onChangeHdmiGain(next);
                }}
                className="w-24 accent-sky-400 cursor-pointer"
              />
              <span className="text-[11px] font-mono tabular-nums text-zinc-300 w-7 text-right">
                {hdmiMuted ? '0%' : `${hdmiGain}%`}
              </span>
            </div>
          </div>
        )}

        {/* Barra flutuante estilo player + menu de Predefinições em Tela Cheia */}
        {isFullscreen && (
          <FullscreenOsdDock
            visible={showFullscreenHud}
            presetsMenuOpen={fullscreenPresetsOpen}
            onTogglePresetsMenu={() => {
              setFullscreenPresetsOpen((open) => {
                const next = !open;
                if (next) {
                  if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
                  setShowFullscreenHud(true);
                } else {
                  wakeFullscreenHud();
                }
                return next;
              });
            }}
            onClosePresetsMenu={() => {
              setFullscreenPresetsOpen(false);
              wakeFullscreenHud();
            }}
            onKeepAwake={() => {
              if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
              setShowFullscreenHud(true);
            }}
            onAllowAutoHide={wakeFullscreenHud}
            deviceLabel={activeCaptureDeviceLabel}
            resolutionText={`${canvasDims.width}×${canvasDims.height}`}
            effectiveFps={effectiveFps}
            hasSignal={hasSignal}
            isReconnecting={isReconnecting}
            isRecording={isRecording}
            fitMode={fitMode}
            hdmiGain={hdmiGain}
            hdmiMuted={hdmiMuted}
            activeFilterPreset={enhancements.filterPreset}
            consoleProfiles={consoleProfiles}
            activeConsoleProfileId={activeConsoleProfileId}
            hotkeyBindings={hotkeyBindings}
            onSelectFilterPreset={(presetId) => {
              if (onApplyFilterPreset) {
                onApplyFilterPreset(presetId);
              } else {
                onUpdateEnhancements({ filterPreset: presetId });
                const meta = FILTER_PRESETS.find((p) => p.id === presetId);
                if (meta) {
                  showToast(`Predefinição ativa: ${meta.label}`);
                }
              }
            }}
            onSelectConsoleProfile={(profileId) => {
              onApplyConsoleProfile?.(profileId);
            }}
            onOpenProPresetManager={() => {
              void exitFullscreen();
              onOpenProPresetManager?.();
            }}
            onToggleCaptureConnection={toggleCaptureConnection}
            onForceReconnect={() => {
              void forceReconnectCapture();
            }}
            onTakeScreenshot={handleTakeScreenshot}
            onSaveReplayClip={handleSaveInstantReplay}
            onToggleRecording={onToggleRecording}
            onChangeFitMode={onChangeFitMode}
            onToggleHdmiMute={onToggleHdmiMute}
            onChangeHdmiGain={onChangeHdmiGain}
            onExitFullscreen={() => {
              void exitFullscreen();
            }}
          />
        )}
      </div>
    </section>
  );
};
