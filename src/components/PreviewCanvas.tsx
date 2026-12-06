import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Cpu,
  Download,
  Expand,
  HardDrive,
  History,
  Maximize2,
  MonitorUp,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  RotateCcw,
  Save,
  Shrink,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FullscreenOsdDock } from './FullscreenOsdDock';
import type {
  AudioHardwareCapabilities,
  AudioLimiterConfig,
  AudioMeterLevels,
  AudioQualityConfig,
  CaptureProfile,
  CaptureTelemetry,
  ConsoleGameProfile,
  DlssFilterPresetId,
  FacecamConfig,
  FrameGenConfig,
  GalleryMediaItem,
  HotkeyBindings,
  ImageAdjustmentConfig,
  ImagePresetId,
  MicInputConfig,
  RecordingConfig,
  ScreenShareDisplaySurface,
  ScreenShareState,
  StreamerAlertType,
  StudioEnhancementsConfig,
  StudioQuickActions,
  SystemPerformanceMetrics,
  TextOverlay,
  VideoCropConfig,
  VideoFitMode,
} from '../types/studio';
import {
  DEFAULT_HOTKEY_BINDINGS,
  DLSS_FILTER_PRESETS,
  IMAGE_PRESET_OPTIONS,
  INITIAL_AUDIO_METER_LEVELS,
} from '../utils/defaultState';
import {
  buildCanvasFilterString,
  buildDlssFilterPipeline,
  buildRecordingFileName,
  buildScreenShareConstraints,
  clampOverlayPosition,
  classifyPerformanceLoad,
  computeAudioMeterLevel,
  computeCroppedSourceRect,
  computeFacecamRect,
  computeMasterMixLevel,
  computeScreenShareDrawRect,
  detectNativeDisplayResolution,
  evaluateAudioCapturePlan,
  evaluateFrameGenPlan,
  formatAudioSampleRate,
  formatCaptureDeviceLabel,
  formatChannelLayoutLabel,
  formatMemoryGb,
  formatScreenShareSourceLabel,
  getRequestedChannelCount,
  isSameAudioOutputDevice,
  mapPointerToCanvasPercent,
  normalizeAudioCapabilities,
  resolveCanvasDimensions,
  resolveOverlayTokens,
  resolvePreferredCaptureDeviceId,
  resolveSafeCaptureAudioInput,
} from '../utils/studioLogic';

interface PreviewCanvasProps {
  overlays: TextOverlay[];
  telemetry: CaptureTelemetry;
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
  shareEnabled: boolean;
  shareOutputId: string;
  shareGain: number;
  overlaysHidden: boolean;
  hdrEnabled: boolean;
  hdrSupport: { supported: boolean; label: string };
  imageConfig: ImageAdjustmentConfig;
  frameGenConfig: FrameGenConfig;
  enhancements: StudioEnhancementsConfig;
  activeBannerAlert?: {
    text: string;
    type: StreamerAlertType;
    expiresAtMs: number;
  } | null;
  onChangeFitMode: (mode: VideoFitMode) => void;
  onChangeImageConfig: (next: ImageAdjustmentConfig) => void;
  onUpdateEnhancements: (patch: Partial<StudioEnhancementsConfig>) => void;
  onChangeHdmiGain: (val: number) => void;
  onToggleHdmiMute: () => void;
  onToggleOverlaysHidden: () => void;
  onHideSingleOverlay: (id: string) => void;
  onMoveOverlay: (id: string, xPercent: number, yPercent: number) => void;
  onToggleRecording: () => void;
  onRecordingBlob: (blob: Blob) => void;
  onAudioCaptureStatus: (status: string | null) => void;
  audioQuality: AudioQualityConfig;
  audioCapabilities: AudioHardwareCapabilities;
  onAudioCapabilitiesDetected?: (caps: AudioHardwareCapabilities) => void;
  micConfig: MicInputConfig;
  onMicStatus?: (status: string | null) => void;
  isStudioTabActive?: boolean;
  broadcastStreamGetterRef?: React.MutableRefObject<((fps: number) => MediaStream | null) | null>;
  perfMetrics?: SystemPerformanceMetrics;
  perfOverlayVisible?: boolean;
  telemetrySidebarOpen?: boolean;
  onToggleTelemetrySidebar?: () => void;
  onSignalChange?: (hasSignal: boolean) => void;
  isStreamingLive?: boolean;
  cropConfig: VideoCropConfig;
  facecamConfig: FacecamConfig;
  audioLimiterConfig: AudioLimiterConfig;
  onAudioMeterLevels?: (levels: AudioMeterLevels) => void;
  onVideoDevicesDetected?: (devices: Array<{ deviceId: string; label: string }>) => void;
  onFacecamStatus?: (status: string | null) => void;
  onGalleryItemCaptured?: (item: GalleryMediaItem) => void;
  studioActionsRef?: React.MutableRefObject<StudioQuickActions | null>;
  hotkeyBindings?: HotkeyBindings;
  consoleProfiles?: ConsoleGameProfile[];
  activeConsoleProfileId?: string | null;
  onApplyDlssPreset?: (presetId: DlssFilterPresetId) => void;
  onApplyConsoleProfile?: (profileId: string) => void;
  onOpenProPresetManager?: () => void;
  screenShareState?: ScreenShareState;
  onScreenShareChange?: (patch: Partial<ScreenShareState>) => void;
}

interface DeviceOption {
  deviceId: string;
  label: string;
}

export const PreviewCanvas: React.FC<PreviewCanvasProps> = ({
  overlays,
  telemetry,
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
  shareEnabled,
  shareOutputId,
  shareGain,
  overlaysHidden,
  hdrEnabled,
  hdrSupport,
  imageConfig,
  frameGenConfig,
  enhancements,
  activeBannerAlert,
  onChangeFitMode,
  onChangeImageConfig,
  onUpdateEnhancements,
  onChangeHdmiGain,
  onToggleHdmiMute,
  onToggleOverlaysHidden,
  onHideSingleOverlay,
  onMoveOverlay,
  onToggleRecording,
  onRecordingBlob,
  onAudioCaptureStatus,
  audioQuality,
  audioCapabilities,
  onAudioCapabilitiesDetected,
  micConfig,
  onMicStatus,
  isStudioTabActive = true,
  broadcastStreamGetterRef,
  perfMetrics,
  perfOverlayVisible = false,
  telemetrySidebarOpen = false,
  onToggleTelemetrySidebar,
  onSignalChange,
  isStreamingLive = false,
  cropConfig,
  facecamConfig,
  audioLimiterConfig,
  onAudioMeterLevels,
  onVideoDevicesDetected,
  onFacecamStatus,
  onGalleryItemCaptured,
  studioActionsRef,
  hotkeyBindings = DEFAULT_HOTKEY_BINDINGS,
  consoleProfiles = [],
  activeConsoleProfileId = null,
  onApplyDlssPreset,
  onApplyConsoleProfile,
  onOpenProPresetManager,
  screenShareState,
  onScreenShareChange,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenShareActiveRef = useRef<boolean>(false);
  const screenAudioSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const facecamVideoRef = useRef<HTMLVideoElement | null>(null);
  const facecamStreamRef = useRef<MediaStream | null>(null);
  const facecamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const monitorAudioRef = useRef<HTMLAudioElement | null>(null);
  const shareAudioRef = useRef<HTMLAudioElement | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const micLimiterNodeRef = useRef<DynamicsCompressorNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const shareGainNodeRef = useRef<GainNode | null>(null);
  const delayNodeRef = useRef<DelayNode | null>(null);
  const hdmiLimiterNodeRef = useRef<DynamicsCompressorNode | null>(null);
  const hdmiAnalyserRef = useRef<AnalyserNode | null>(null);
  const destAudioStreamRef = useRef<MediaStream | null>(null);
  const shareDestStreamRef = useRef<MediaStream | null>(null);
  const broadcastDestStreamRef = useRef<MediaStream | null>(null);
  const broadcastAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const replayRecorderRef = useRef<MediaRecorder | null>(null);
  const replayInitChunkRef = useRef<Blob | null>(null);
  const replayRollingChunksRef = useRef<Blob[]>([]);
  const replayMimeRef = useRef<string>('video/webm');
  const prevFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const currFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const capyLogoImgRef = useRef<HTMLImageElement | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastVideoChangeMsRef = useRef<number>(0);
  const hasPrevFrameRef = useRef<boolean>(false);
  const hudTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [hasSignal, setHasSignal] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [devices, setDevices] = useState<DeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [deviceStatus, setDeviceStatus] = useState<string | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [lastFileName, setLastFileName] = useState<string>('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [stageToast, setStageToast] = useState<string | null>(null);
  const selectedDeviceIdRef = useRef<string>('');
  const devicesRef = useRef<DeviceOption[]>([]);
  const draggingIdRef = useRef<string | null>(null);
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
    draggingIdRef.current = draggingId;
    forceStandbyRedrawRef.current = true;
  }, [draggingId]);

  useEffect(() => {
    forceStandbyRedrawRef.current = true;
  }, [
    deviceStatus,
    imageConfig,
    enhancements,
    overlays,
    overlaysHidden,
    hasSignal,
    activeBannerAlert,
    isStudioTabActive,
  ]);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showFullscreenHud, setShowFullscreenHud] = useState(true);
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

  const canvasDims = useMemo(() => {
    if (isFullscreen || captureProfile.resolution === 'native') {
      return { width: nativeDisplay.width, height: nativeDisplay.height };
    }
    return resolveCanvasDimensions(captureProfile.resolution, nativeDisplay);
  }, [isFullscreen, captureProfile.resolution, nativeDisplay]);

  const frameGenPlan = useMemo(
    () => evaluateFrameGenPlan(frameGenConfig, effectiveFps, monitorFps),
    [frameGenConfig, effectiveFps, monitorFps]
  );

  const [fullscreenPresetsOpen, setFullscreenPresetsOpen] = useState(false);

  const dlssPipeline = useMemo(
    () =>
      buildDlssFilterPipeline({
        sharpness: enhancements.sharpness,
        antiAliasing: enhancements.antiAliasing,
        clarityBoost: enhancements.clarityBoost,
      }),
    [enhancements.sharpness, enhancements.antiAliasing, enhancements.clarityBoost]
  );

  const combinedCanvasFilter = useMemo(() => {
    const baseFilter = buildCanvasFilterString({
      brightness: imageConfig.brightness,
      contrast: imageConfig.contrast + dlssPipeline.clarityContrastDeltaPct,
      saturate: imageConfig.saturate + dlssPipeline.claritySaturateDeltaPct,
    });
    const sharpFilter = dlssPipeline.useSvgFilter ? 'url(#capiview-sharpen)' : '';
    if (baseFilter === 'none') return sharpFilter || 'none';
    return sharpFilter ? `${baseFilter} ${sharpFilter}` : baseFilter;
  }, [
    imageConfig.brightness,
    imageConfig.contrast,
    imageConfig.saturate,
    dlssPipeline.clarityContrastDeltaPct,
    dlssPipeline.claritySaturateDeltaPct,
    dlssPipeline.useSvgFilter,
  ]);

  const combinedCanvasFilterRef = useRef<string>(combinedCanvasFilter);
  const isStudioTabActiveRef = useRef<boolean>(isStudioTabActive);
  const isRecordingRef = useRef<boolean>(isRecording);
  const isStreamingLiveRef = useRef<boolean>(isStreamingLive);

  useEffect(() => {
    combinedCanvasFilterRef.current = combinedCanvasFilter;
  }, [combinedCanvasFilter]);

  useEffect(() => {
    isStudioTabActiveRef.current = isStudioTabActive;
  }, [isStudioTabActive]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    isStreamingLiveRef.current = isStreamingLive;
    if (isStreamingLive) {
      forceStandbyRedrawRef.current = true;
    }
  }, [isStreamingLive]);

  const activeCaptureDeviceLabel = useMemo(() => {
    const selected = devices.find((d) => d.deviceId === selectedDeviceId);
    return selected?.label || devices[0]?.label || 'Placa de Captura USB';
  }, [devices, selectedDeviceId]);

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

  // Atualiza ganho, mudo, sincronia e saídas (Principal + Saída 2) em tempo real sem duplicar som
  useEffect(() => {
    const shouldPlayMonitor = hdmiMonitor && !hdmiMuted && hasSignal;
    const targetMonitorGain = shouldPlayMonitor
      ? Math.min(1.5, Math.max(0, hdmiGain / 100))
      : 0;

    // Bloqueia reprodução simultânea na Saída 2 se ela apontar para o mesmo fone/caixa da Saída 1
    const shareBlockedBySameOutput =
      shareEnabled &&
      shouldPlayMonitor &&
      isSameAudioOutputDevice(audioOutputId, shareOutputId);
    const shouldPlayShare = shareEnabled && hasSignal && !shareBlockedBySameOutput;
    const targetShareGain = shouldPlayShare
      ? Math.min(1.5, Math.max(0, shareGain / 100))
      : 0;

    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(
        targetMonitorGain,
        audioCtxRef.current.currentTime,
        0.015
      );
    }
    if (shareGainNodeRef.current && audioCtxRef.current) {
      shareGainNodeRef.current.gain.setTargetAtTime(
        targetShareGain,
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
    if (shareAudioRef.current) {
      shareAudioRef.current.muted = !shouldPlayShare;
      shareAudioRef.current.volume = 1;
      if (
        shouldPlayShare &&
        shareAudioRef.current.srcObject &&
        shareAudioRef.current.paused
      ) {
        shareAudioRef.current.play().catch(() => undefined);
      }
    }
    applyAudioElementSink(monitorAudioRef.current, audioOutputId);
    applyAudioElementSink(shareAudioRef.current, shareOutputId);
  }, [
    hdmiMonitor,
    hdmiMuted,
    hdmiGain,
    audioDelayMs,
    audioOutputId,
    shareEnabled,
    shareOutputId,
    shareGain,
    hasSignal,
    applyAudioElementSink,
  ]);

  const overlaysRef = useRef(overlays);
  const telemetryRef = useRef(telemetry);
  const hasSignalRef = useRef(hasSignal);
  const overlaysHiddenRef = useRef(overlaysHidden);
  const effectiveFpsRef = useRef(effectiveFps);
  const deviceStatusRef = useRef(deviceStatus);
  const imageConfigRef = useRef(imageConfig);
  const frameGenConfigRef = useRef(frameGenConfig);
  const enhancementsRef = useRef(enhancements);
  const activeBannerAlertRef = useRef(activeBannerAlert);

  useEffect(() => {
    overlaysRef.current = overlays;
  }, [overlays]);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  useEffect(() => {
    hasSignalRef.current = hasSignal;
    onSignalChange?.(hasSignal);
  }, [hasSignal, onSignalChange]);

  useEffect(() => {
    overlaysHiddenRef.current = overlaysHidden;
  }, [overlaysHidden]);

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
    activeBannerAlertRef.current = activeBannerAlert;
  }, [activeBannerAlert]);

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

  useEffect(() => {
    if (!broadcastStreamGetterRef) return;
    broadcastStreamGetterRef.current = (targetFps: number) => {
      const canvas = canvasRef.current;
      if (!canvas || typeof canvas.captureStream !== 'function') return null;
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => undefined);
      }
      if (canvas.width <= 0 || canvas.height <= 0) {
        canvas.width = 1280;
        canvas.height = 720;
      }
      forceStandbyRedrawRef.current = true;
      const vStream = canvas.captureStream(targetFps);
      const tracks = [...vStream.getVideoTracks()];
      const audioTrack =
        broadcastDestStreamRef.current?.getAudioTracks()[0] ??
        shareDestStreamRef.current?.getAudioTracks()[0] ??
        destAudioStreamRef.current?.getAudioTracks()[0] ??
        screenStreamRef.current?.getAudioTracks()[0] ??
        micStreamRef.current?.getAudioTracks()[0];
      if (audioTrack && audioTrack.readyState === 'live' && audioTrack.enabled) {
        tracks.push(audioTrack);
      }
      return new MediaStream(tracks);
    };
    return () => {
      broadcastStreamGetterRef.current = null;
    };
  }, [broadcastStreamGetterRef]);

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
    shareGainNodeRef.current = null;
    delayNodeRef.current = null;
    hdmiLimiterNodeRef.current = null;
    hdmiAnalyserRef.current = null;
    destAudioStreamRef.current = null;
    shareDestStreamRef.current = null;
    broadcastDestStreamRef.current = null;
    broadcastAudioDestRef.current = null;
    if (monitorAudioRef.current) {
      monitorAudioRef.current.srcObject = null;
    }
    if (shareAudioRef.current) {
      shareAudioRef.current.srcObject = null;
    }
    onAudioMeterLevels?.(INITIAL_AUDIO_METER_LEVELS);
  }, [stopMicPipeline, onAudioMeterLevels]);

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
        const tauriInvoke = (
          window as unknown as {
            __TAURI_INTERNALS__?: { invoke?: <T>(cmd: string) => Promise<T> };
          }
        ).__TAURI_INTERNALS__?.invoke;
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

  // Atualiza automaticamente a lista quando uma placa USB/HDMI é conectada ou desconectada
  useEffect(() => {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.addEventListener) return;
    const handleDeviceChange = () => {
      void scanCaptureDevices({ unlockLabels: false });
    };
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [scanCaptureDevices]);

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
      const bypassBrowserDsp = zeroLatencyActive || audioQuality.directLpcmPassthrough;
      const requestedCh = getRequestedChannelCount(
        audioQuality.channelLayout,
        audioCapabilities.probed ? audioCapabilities.maxChannels : 8
      );
      const rawAudioOpts = {
        echoCancellation: !bypassBrowserDsp,
        noiseSuppression: !bypassBrowserDsp,
        autoGainControl: !bypassBrowserDsp,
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
        const shareGainNode = ctx.createGain();
        const dest = ctx.createMediaStreamDestination();
        const shareDest = ctx.createMediaStreamDestination();
        const broadcastDest = ctx.createMediaStreamDestination();
        const captureBroadcastGain = ctx.createGain();
        captureBroadcastGain.gain.value = 1;

        // Preserva canais Surround discretos (5.1 / 7.1) na gravação quando a placa suporta
        const activeMultich = Math.min(
          ctx.destination.maxChannelCount || 8,
          Math.max(2, detectedCaps.activeChannels)
        );
        if (activeMultich > 2) {
          captureBroadcastGain.channelCount = activeMultich;
          captureBroadcastGain.channelCountMode = 'explicit';
          captureBroadcastGain.channelInterpretation = 'discrete';
          broadcastDest.channelCount = activeMultich;
          broadcastDest.channelCountMode = 'explicit';
          broadcastDest.channelInterpretation = 'discrete';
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

        const shouldPlayMonitor = hdmiMonitor && !hdmiMuted;
        const shareBlockedBySameOutput =
          shareEnabled &&
          shouldPlayMonitor &&
          isSameAudioOutputDevice(audioOutputId, shareOutputId);
        const shouldPlayShare = shareEnabled && !shareBlockedBySameOutput;
        gain.gain.value = shouldPlayMonitor ? Math.min(1.5, Math.max(0, hdmiGain / 100)) : 0;
        shareGainNode.gain.value = shouldPlayShare
          ? Math.min(1.5, Math.max(0, shareGain / 100))
          : 0;

        let delay: DelayNode | null = null;
        let limiter: DynamicsCompressorNode | null = null;

        if (zeroLatencyActive) {
          // Modo Latência Zero: bypass total de DelayNode e lookahead do DynamicsCompressorNode
          source.connect(hdmiAnalyser);
          source.connect(gain);
          gain.connect(dest);
          source.connect(shareGainNode);
          shareGainNode.connect(shareDest);
          source.connect(captureBroadcastGain);
          captureBroadcastGain.connect(broadcastDest);
        } else {
          delay = ctx.createDelay(1.0);
          if (activeMultich > 2) {
            delay.channelCount = activeMultich;
            delay.channelCountMode = 'explicit';
            delay.channelInterpretation = 'discrete';
          }
          delay.delayTime.value = Math.min(0.5, Math.max(0, audioDelayMs) / 1000);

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
          limiter.connect(shareGainNode);
          shareGainNode.connect(shareDest);
          limiter.connect(captureBroadcastGain);
          captureBroadcastGain.connect(broadcastDest);
        }

        audioCtxRef.current = ctx;
        gainNodeRef.current = gain;
        shareGainNodeRef.current = shareGainNode;
        delayNodeRef.current = delay;
        hdmiLimiterNodeRef.current = limiter;
        hdmiAnalyserRef.current = hdmiAnalyser;
        destAudioStreamRef.current = dest.stream;
        shareDestStreamRef.current = shareDest.stream;
        broadcastDestStreamRef.current = broadcastDest.stream;
        broadcastAudioDestRef.current = broadcastDest;

        if (monitorAudioRef.current) {
          monitorAudioRef.current.srcObject = dest.stream;
          monitorAudioRef.current.muted = !shouldPlayMonitor;
          monitorAudioRef.current.volume = 1;
          await applyAudioElementSink(monitorAudioRef.current, audioOutputId);
          if (shouldPlayMonitor) {
            await monitorAudioRef.current.play().catch(() => undefined);
          }
        }
        if (shareAudioRef.current) {
          shareAudioRef.current.srcObject = shareDest.stream;
          shareAudioRef.current.muted = !shouldPlayShare;
          shareAudioRef.current.volume = 1;
          await applyAudioElementSink(shareAudioRef.current, shareOutputId);
          if (shouldPlayShare) {
            await shareAudioRef.current.play().catch(() => undefined);
          }
        }
      } catch {
        const shouldPlayMonitor = hdmiMonitor && !hdmiMuted;
        const shareBlockedBySameOutput =
          shareEnabled &&
          shouldPlayMonitor &&
          isSameAudioOutputDevice(audioOutputId, shareOutputId);
        const shouldPlayShare = shareEnabled && !shareBlockedBySameOutput;
        destAudioStreamRef.current = aStream;
        shareDestStreamRef.current = aStream;
        if (monitorAudioRef.current) {
          monitorAudioRef.current.srcObject = aStream;
          monitorAudioRef.current.muted = !shouldPlayMonitor;
          monitorAudioRef.current.volume = Math.min(1, Math.max(0, hdmiGain / 100));
          await applyAudioElementSink(monitorAudioRef.current, audioOutputId);
          if (shouldPlayMonitor) {
            await monitorAudioRef.current.play().catch(() => undefined);
          }
        }
        if (shareAudioRef.current) {
          shareAudioRef.current.srcObject = aStream;
          shareAudioRef.current.muted = !shouldPlayShare;
          shareAudioRef.current.volume = Math.min(1, Math.max(0, shareGain / 100));
          await applyAudioElementSink(shareAudioRef.current, shareOutputId);
          if (shouldPlayShare) {
            await shareAudioRef.current.play().catch(() => undefined);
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
      audioQuality.directLpcmPassthrough,
      audioQuality.headphoneDownmixStereo,
      audioQuality.zeroLatencyMode,
      audioCapabilities.probed,
      audioCapabilities.maxChannels,
      hdmiMonitor,
      hdmiMuted,
      hdmiGain,
      audioDelayMs,
      audioOutputId,
      shareEnabled,
      shareOutputId,
      shareGain,
      applyAudioElementSink,
      onAudioCaptureStatus,
      onAudioCapabilitiesDetected,
    ]
  );

  // Mixa entrada de microfone opcional apenas no fluxo de Saída 2 / Live / Gravação (sem eco no fone)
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
          if (broadcastAudioDestRef.current) {
            micLimiter.connect(broadcastAudioDestRef.current);
          } else if (shareGainNodeRef.current) {
            micLimiter.connect(shareGainNodeRef.current);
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
    if (!onAudioMeterLevels) return;
    if (!hasSignal && !micConfig.enabled) {
      onAudioMeterLevels(INITIAL_AUDIO_METER_LEVELS);
      return;
    }

    const hdmiBuf = new Float32Array(256);
    const micBuf = new Float32Array(256);

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const hdmiAn = hdmiAnalyserRef.current;
      const micAn = micAnalyserRef.current;
      if (!hdmiAn && !micAn) {
        onAudioMeterLevels(INITIAL_AUDIO_METER_LEVELS);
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

      onAudioMeterLevels({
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
  }, [hasSignal, hdmiMuted, micConfig.enabled, micConfig.muted, onAudioMeterLevels]);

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
        const idealW = Math.max(1920, nativeDisplay.width);
        const idealH = Math.max(1080, nativeDisplay.height);
        const vStream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            width: { ideal: idealW },
            height: { ideal: idealH },
            frameRate: { ideal: effectiveFps },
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
      nativeDisplay.width,
      nativeDisplay.height,
      effectiveFps,
      scanCaptureDevices,
      startUsbAudioCapture,
      selectedAudioInputId,
    ]
  );

  // Reinicia completamente o stream UVC/UAC para recuperar imagem travada ou tela preta
  const forceReconnectCapture = useCallback(async () => {
    if (isReconnecting) return;
    setIsReconnecting(true);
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
      setIsReconnecting(false);
    }
  }, [isReconnecting, showToast, stopPhysicalStream, scanCaptureDevices, startPhysicalCapture]);

  const stopScreenShare = useCallback(
    (notifyStatus?: string | null) => {
      if (screenAudioSourceRef.current) {
        try {
          screenAudioSourceRef.current.disconnect();
        } catch {
          // ignore
        }
        screenAudioSourceRef.current = null;
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => {
          t.onended = null;
          t.stop();
        });
        screenStreamRef.current = null;
      }
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = null;
      }
      const wasActive = screenShareActiveRef.current;
      screenShareActiveRef.current = false;
      forceStandbyRedrawRef.current = true;
      onScreenShareChange?.({
        active: false,
        sourceLabel: null,
        status: notifyStatus !== undefined ? notifyStatus : null,
      });
      if (wasActive && !notifyStatus) {
        showToast('Compartilhamento de tela encerrado.');
      }
    },
    [onScreenShareChange, showToast]
  );

  const startScreenShare = useCallback(
    async (options?: {
      displaySurface?: ScreenShareDisplaySurface;
      includeAudio?: boolean;
    }): Promise<boolean> => {
      const surface: ScreenShareDisplaySurface =
        options?.displaySurface ?? screenShareState?.displaySurface ?? 'window';
      const includeAudio =
        options?.includeAudio ?? screenShareState?.includeAudio ?? true;

      if (!navigator.mediaDevices?.getDisplayMedia) {
        onScreenShareChange?.({
          active: false,
          sourceLabel: null,
          status:
            'Compartilhamento de tela não suportado neste navegador. Use Chrome, Edge ou o app Desktop.',
        });
        return false;
      }

      try {
        const constraints = buildScreenShareConstraints(
          surface,
          includeAudio,
          effectiveFps
        );
        const displayStream = await navigator.mediaDevices.getDisplayMedia(constraints);

        // Encerra compartilhamento anterior antes de ativar o novo
        if (screenAudioSourceRef.current) {
          try {
            screenAudioSourceRef.current.disconnect();
          } catch {
            // ignore
          }
          screenAudioSourceRef.current = null;
        }
        if (screenStreamRef.current) {
          screenStreamRef.current.getTracks().forEach((t) => {
            t.onended = null;
            t.stop();
          });
        }

        screenStreamRef.current = displayStream;
        const videoTrack = displayStream.getVideoTracks()[0];
        const trackSettings = videoTrack?.getSettings?.() as
          | { displaySurface?: string }
          | undefined;
        const resolvedSurface =
          trackSettings?.displaySurface === 'monitor' ||
          trackSettings?.displaySurface === 'window' ||
          trackSettings?.displaySurface === 'browser'
            ? trackSettings.displaySurface
            : surface;
        const sourceLabel = formatScreenShareSourceLabel(
          resolvedSurface,
          videoTrack?.label
        );

        if (videoTrack) {
          videoTrack.onended = () => {
            if (screenStreamRef.current === displayStream) {
              stopScreenShare('Compartilhamento encerrado pelo sistema.');
            }
          };
        }

        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = displayStream;
          screenVideoRef.current.muted = true;
          await screenVideoRef.current.play().catch(() => undefined);
        }

        // Roteia áudio da janela/tela para a mixagem de live/gravação quando disponível
        const audioTrack = displayStream.getAudioTracks()[0];
        if (audioTrack && audioCtxRef.current && broadcastAudioDestRef.current) {
          try {
            const screenAudioOnly = new MediaStream([audioTrack]);
            const src = audioCtxRef.current.createMediaStreamSource(screenAudioOnly);
            src.connect(broadcastAudioDestRef.current);
            screenAudioSourceRef.current = src;
          } catch {
            // Prossegue com vídeo mesmo sem áudio da tela
          }
        }

        screenShareActiveRef.current = true;
        forceStandbyRedrawRef.current = true;
        onScreenShareChange?.({
          active: true,
          displaySurface: resolvedSurface,
          includeAudio,
          sourceLabel,
          status: `Compartilhando ao vivo: ${sourceLabel}`,
        });
        showToast(`Tela compartilhada: ${sourceLabel}`);
        return true;
      } catch (err) {
        const errName = err instanceof DOMException ? err.name : '';
        const statusMsg =
          errName === 'NotAllowedError'
            ? 'Seleção de tela cancelada ou permissão negada.'
            : 'Não foi possível iniciar o compartilhamento de tela neste ambiente.';
        onScreenShareChange?.({
          status: statusMsg,
        });
        return false;
      }
    },
    [
      screenShareState?.displaySurface,
      screenShareState?.includeAudio,
      effectiveFps,
      onScreenShareChange,
      stopScreenShare,
      showToast,
    ]
  );

  // Ao abrir o app, apenas lista as placas disponíveis e mantém o logo do CapiView até clicar em "Conectar Placa"
  const initializedRef = useRef(false);
  const stopPhysicalStreamRef = useRef(stopPhysicalStream);
  const stopScreenShareRef = useRef(stopScreenShare);
  useEffect(() => {
    stopPhysicalStreamRef.current = stopPhysicalStream;
  }, [stopPhysicalStream]);
  useEffect(() => {
    stopScreenShareRef.current = stopScreenShare;
  }, [stopScreenShare]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    void scanCaptureDevices({ unlockLabels: false });
  }, [scanCaptureDevices]);

  useEffect(() => {
    return () => {
      stopPhysicalStreamRef.current();
      stopScreenShareRef.current(null);
    };
  }, []);

  // Garante retomada do vídeo de compartilhamento/facecam ao voltar para a aba Captura USB
  useEffect(() => {
    if (!isStudioTabActive) return;
    if (screenShareActiveRef.current && screenVideoRef.current?.srcObject) {
      if (screenVideoRef.current.paused) {
        screenVideoRef.current.play().catch(() => undefined);
      }
      forceStandbyRedrawRef.current = true;
    }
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

  // Loop de renderização da captura USB + sobreposições opcionais + HDR P3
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
    let lastDraw = 0;

    const drawFrame = (timeMs: number) => {
      const isLiveScreen = Boolean(
        screenShareActiveRef.current &&
          screenVideoRef.current &&
          screenVideoRef.current.readyState >= 2
      );
      const isLiveVideo =
        hasSignalRef.current && videoRef.current && videoRef.current.readyState >= 2;

      if (!isLiveScreen && !isLiveVideo) {
        if (
          (!isStudioTabActiveRef.current || document.hidden) &&
          !isRecordingRef.current &&
          !isStreamingLiveRef.current
        ) {
          return;
        }
        const standbyIntervalMs =
          draggingIdRef.current || isStreamingLiveRef.current ? 33 : 1000;
        if (!forceStandbyRedrawRef.current && timeMs - lastDraw < standbyIntervalMs) {
          return;
        }
        forceStandbyRedrawRef.current = false;
      }
      lastDraw = timeMs;

      const w = canvas.width;
      const h = canvas.height;
      const scaleX = w / 1280;
      const scaleY = h / 720;

      ctx.setTransform(1, 0, 0, 1, 0, 0);

      if (isLiveScreen && screenVideoRef.current) {
        const sVid = screenVideoRef.current;
        if (sVid.paused && sVid.srcObject) {
          sVid.play().catch(() => undefined);
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'medium';
        if ('filter' in ctx) {
          ctx.filter = 'none';
        }
        ctx.fillStyle = '#06080D';
        ctx.fillRect(0, 0, w, h);
        const srcW = sVid.videoWidth || w;
        const srcH = sVid.videoHeight || h;
        const drawRect = computeScreenShareDrawRect(w, h, srcW, srcH);
        if (sVid.videoWidth > 0 && sVid.videoHeight > 0) {
          ctx.drawImage(sVid, drawRect.dx, drawRect.dy, drawRect.dw, drawRect.dh);
        }
        ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      } else if (isLiveVideo && videoRef.current) {
        const vid = videoRef.current;
        const fg = frameGenConfigRef.current;
        const enh = enhancementsRef.current;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'medium';

        // Durante live em modo baixa latência, ignora apenas o filtro SVG pesado (<feConvolveMatrix>)
        // mantendo brilho/contraste/saturação acelerados por GPU para cravar 60fps estáveis.
        const rawFilter = combinedCanvasFilterRef.current;
        const combinedFilter =
          isStreamingLiveRef.current && enh.lowLatencyMode && rawFilter.includes('url(#capiview-sharpen)')
            ? rawFilter.replace(/\s*url\(#capiview-sharpen\)/g, '').trim() || 'none'
            : rawFilter;

        ctx.save();
        if (enh.mirrorHorizontal) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        if ('filter' in ctx) {
          ctx.filter = combinedFilter;
        }

        const srcW = vid.videoWidth || w;
        const srcH = vid.videoHeight || h;
        const cropRect = computeCroppedSourceRect(srcW, srcH, cropConfigRef.current);

        if (fg.enabled) {
          if (!prevFrameCanvasRef.current) {
            prevFrameCanvasRef.current = document.createElement('canvas');
          }
          if (!currFrameCanvasRef.current) {
            currFrameCanvasRef.current = document.createElement('canvas');
          }
          const prevC = prevFrameCanvasRef.current;
          const currC = currFrameCanvasRef.current;
          if (prevC.width !== w || prevC.height !== h) {
            prevC.width = w;
            prevC.height = h;
            hasPrevFrameRef.current = false;
          }
          if (currC.width !== w || currC.height !== h) {
            currC.width = w;
            currC.height = h;
            hasPrevFrameRef.current = false;
          }

          const vidTime = vid.currentTime;
          if (vidTime !== lastVideoTimeRef.current) {
            const prevCtx = prevC.getContext('2d');
            const currCtx = currC.getContext('2d');
            if (prevCtx && currCtx) {
              if (lastVideoTimeRef.current >= 0) {
                prevCtx.clearRect(0, 0, w, h);
                prevCtx.drawImage(currC, 0, 0, w, h);
                hasPrevFrameRef.current = true;
              }
              currCtx.clearRect(0, 0, w, h);
              currCtx.drawImage(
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
            lastVideoTimeRef.current = vidTime;
            lastVideoChangeMsRef.current = timeMs;
            ctx.drawImage(currC, 0, 0, w, h);
          } else if (hasPrevFrameRef.current) {
            const intervalMs = 1000 / Math.max(15, effectiveFpsRef.current);
            const rawProgress = Math.min(
              0.88,
              Math.max(0.18, (timeMs - lastVideoChangeMsRef.current) / intervalMs)
            );
            const blendAlpha =
              fg.autoHudLock || fg.edgeProtection
                ? 0.42 + rawProgress * 0.5
                : rawProgress;
            ctx.drawImage(prevC, 0, 0, w, h);
            ctx.globalAlpha = blendAlpha;
            ctx.drawImage(currC, 0, 0, w, h);
            ctx.globalAlpha = 1;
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
        if ('filter' in ctx) {
          ctx.filter = 'none';
        }
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#090D14');
        grad.addColorStop(1, '#06080D');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

        const lw = 1280;
        const lh = 720;

        ctx.strokeStyle = 'rgba(245, 158, 11, 0.035)';
        ctx.lineWidth = 1;
        const step = 64;
        ctx.beginPath();
        for (let x = step; x < lw; x += step) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, lh);
        }
        for (let y = step; y < lh; y += step) {
          ctx.moveTo(0, y);
          ctx.lineTo(lw, y);
        }
        ctx.stroke();

        // Mascote Capivara CapiView no centro do palco em standby (recorte limpo sem botões inferiores)
        const capyImg = capyLogoImgRef.current;
        if (capyImg && capyImg.complete && capyImg.naturalWidth > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighten';
          const sx = Math.round(capyImg.naturalWidth * 0.24);
          const sy = Math.round(capyImg.naturalHeight * 0.06);
          const sw = Math.round(capyImg.naturalWidth * 0.52);
          const sh = Math.round(capyImg.naturalHeight * 0.55);
          const drawH = 152;
          const drawW = Math.round((sw / sh) * drawH);
          ctx.drawImage(
            capyImg,
            sx,
            sy,
            sw,
            sh,
            (lw - drawW) / 2,
            lh / 2 - 178,
            drawW,
            drawH
          );
          ctx.restore();
        }

        // Logotipo vetorial nítido CAPIVIEW (CAPI branco + VIEW âmbar-dourado)
        ctx.textBaseline = 'middle';
        ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
        const capiW = ctx.measureText('CAPI').width;
        const viewW = ctx.measureText('VIEW').width;
        const totalWordW = capiW + viewW;
        const startX = (lw - totalWordW) / 2;

        ctx.textAlign = 'left';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('CAPI', startX, lh / 2 - 2);

        const viewGrad = ctx.createLinearGradient(startX + capiW, 0, startX + totalWordW, 0);
        viewGrad.addColorStop(0, '#FDE047');
        viewGrad.addColorStop(0.55, '#F59E0B');
        viewGrad.addColorStop(1, '#F97316');
        ctx.fillStyle = viewGrad;
        ctx.fillText('VIEW', startX + capiW, lh / 2 - 2);

        // Tagline do emblema: CAPTURE · RECORD · STREAM
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(203, 213, 225, 0.82)';
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('C A P T U R E   •   R E C O R D   •   S T R E A M', lw / 2, lh / 2 + 23);

        // Arco/filete sutil verde-esmeralda para âmbar (assinatura CapiView)
        const accentGrad = ctx.createLinearGradient(lw / 2 - 84, 0, lw / 2 + 84, 0);
        accentGrad.addColorStop(0, 'rgba(34, 197, 94, 0)');
        accentGrad.addColorStop(0.32, '#22C55E');
        accentGrad.addColorStop(0.68, '#FACC15');
        accentGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.strokeStyle = accentGrad;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(lw / 2 - 84, lh / 2 + 40);
        ctx.quadraticCurveTo(lw / 2, lh / 2 + 33, lw / 2 + 84, lh / 2 + 40);
        ctx.stroke();

        ctx.fillStyle = 'rgba(161, 161, 170, 0.88)';
        ctx.font = '400 14px "DM Sans", sans-serif';
        ctx.fillText(
          deviceStatusRef.current ??
            'Conecte a placa de captura via USB/HDMI e clique em "Conectar Placa" acima.',
          lw / 2,
          lh / 2 + 64
        );

        const activePresetLabel =
          IMAGE_PRESET_OPTIONS.find((p) => p.id === imageConfigRef.current.preset)?.label ??
          'Personalizado';
        const activeDlssLabel =
          DLSS_FILTER_PRESETS.find((p) => p.id === enhancementsRef.current.dlssPreset)?.label ??
          'VANILLA';
        ctx.fillStyle = 'rgba(34, 211, 238, 0.88)';
        ctx.font = '500 12px "JetBrains Mono", monospace';
        ctx.fillText(
          `Filtro: ${activeDlssLabel} · Cor: ${activePresetLabel} · Nitidez ${enhancementsRef.current.sharpness}%`,
          lw / 2,
          lh / 2 + 92
        );
        ctx.textAlign = 'left';
      }

      if (!overlaysHiddenRef.current) {
        for (const ov of overlaysRef.current) {
          if (!ov.visible || !ov.text.trim()) continue;
          const resolved = resolveOverlayTokens(ov.text, telemetryRef.current);
          const fontStr = `600 ${ov.fontSize}px "${ov.fontFamily}", sans-serif`;
          ctx.font = fontStr;
          ctx.textBaseline = 'top';

          const metrics = ctx.measureText(resolved);
          const padX = 16;
          const padY = 10;
          const boxW = metrics.width + padX * 2;
          const boxH = ov.fontSize + padY * 2;

          const x = (ov.xPercent / 100) * 1280;
          const y = (ov.yPercent / 100) * 720;

          ctx.save();
          ctx.globalAlpha = ov.bgOpacity;
          ctx.fillStyle = ov.bgColor;
          ctx.beginPath();
          ctx.roundRect(x, y, boxW, boxH, 8);
          ctx.fill();
          ctx.restore();

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(x, y, boxW, boxH, 8);
          ctx.stroke();

          ctx.fillStyle = ov.textColor;
          ctx.fillText(resolved, x + padX, y + padY);
        }
      }

      // Picture-in-Picture da Facecam (com cantos arredondados, espelho e borda)
      const camCfg = facecamConfigRef.current;
      if (camCfg.enabled) {
        const camVid = facecamVideoRef.current;
        const hasLiveCam = Boolean(
          facecamActiveRef.current && camVid && camVid.readyState >= 2
        );
        const camRect = computeFacecamRect(
          1280,
          720,
          hasLiveCam && camVid ? camVid.videoWidth || 1280 : 1280,
          hasLiveCam && camVid ? camVid.videoHeight || 720 : 720,
          camCfg
        );

        if (hasLiveCam && camVid) {
          if (!facecamCanvasRef.current) {
            facecamCanvasRef.current = document.createElement('canvas');
          }
          const camOff = facecamCanvasRef.current;
          const offW = Math.max(2, Math.round(camRect.width * scaleX));
          const offH = Math.max(2, Math.round(camRect.height * scaleY));
          if (camOff.width !== offW || camOff.height !== offH) {
            camOff.width = offW;
            camOff.height = offH;
          }
          const offCtx = camOff.getContext('2d');
          if (offCtx) {
            offCtx.setTransform(1, 0, 0, 1, 0, 0);
            offCtx.globalCompositeOperation = 'source-over';
            offCtx.clearRect(0, 0, offW, offH);
            offCtx.save();
            if (camCfg.mirror) {
              offCtx.translate(offW, 0);
              offCtx.scale(-1, 1);
            }
            offCtx.drawImage(camVid, 0, 0, offW, offH);
            offCtx.restore();

            if (camRect.radius > 0) {
              const scaledRadius = camRect.radius * Math.min(scaleX, scaleY);
              offCtx.globalCompositeOperation = 'destination-in';
              offCtx.fillStyle = '#000000';
              offCtx.beginPath();
              offCtx.roundRect(0, 0, offW, offH, scaledRadius);
              offCtx.fill();
              offCtx.globalCompositeOperation = 'source-over';
            }

            ctx.drawImage(camOff, camRect.x, camRect.y, camRect.width, camRect.height);
          }
        } else {
          ctx.save();
          ctx.fillStyle = 'rgba(13, 18, 27, 0.92)';
          ctx.beginPath();
          ctx.roundRect(camRect.x, camRect.y, camRect.width, camRect.height, camRect.radius);
          ctx.fill();
          ctx.fillStyle = '#F59E0B';
          ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            'FACECAM PiP',
            camRect.x + camRect.width / 2,
            camRect.y + camRect.height / 2 - 9
          );
          ctx.fillStyle = '#94A3B8';
          ctx.font = '500 11px "JetBrains Mono", monospace';
          ctx.fillText(
            'Aguardando câmera',
            camRect.x + camRect.width / 2,
            camRect.y + camRect.height / 2 + 10
          );
          ctx.restore();
        }

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(camRect.x, camRect.y, camRect.width, camRect.height, camRect.radius);
        ctx.strokeStyle = camCfg.borderColor || '#F59E0B';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      }

      const banner = activeBannerAlertRef.current;
      if (banner && Date.now() < banner.expiresAtMs) {
        const badgeLabel =
          banner.type === 'donation'
            ? 'DOAÇÃO'
            : banner.type === 'sub'
            ? 'NOVO SUB'
            : banner.type === 'chat'
            ? 'CHAT'
            : 'FOLLOW';
        const accentColor =
          banner.type === 'donation'
            ? '#10B981'
            : banner.type === 'sub'
            ? '#F59E0B'
            : banner.type === 'chat'
            ? '#38BDF8'
            : '#F43F5E';

        ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
        const textWidth = ctx.measureText(banner.text).width;
        const boxW = Math.min(920, textWidth + 168);
        const boxH = 52;
        const bx = (1280 - boxW) / 2;
        const by = 28;

        ctx.save();
        ctx.fillStyle = 'rgba(12, 15, 22, 0.92)';
        ctx.beginPath();
        ctx.roundRect(bx, by, boxW, boxH, 12);
        ctx.fill();
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.roundRect(bx + 12, by + 12, 94, 28, 6);
        ctx.fill();

        ctx.fillStyle = '#09090B';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeLabel, bx + 59, by + 26);

        ctx.fillStyle = '#F4F4F5';
        ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(banner.text, bx + 120, by + 27, boxW - 138);
        ctx.restore();
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };

    const renderFrame = (timeMs: number) => {
      rafId = requestAnimationFrame(renderFrame);
      drawFrame(timeMs);
    };

    rafId = requestAnimationFrame(renderFrame);
    const bgHeartbeat = window.setInterval(() => {
      if (
        (isStreamingLiveRef.current || isRecordingRef.current) &&
        performance.now() - lastDraw >= 15
      ) {
        drawFrame(performance.now());
      }
    }, 16);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearInterval(bgHeartbeat);
    };
  }, [
    captureProfile.pixelFormat,
    canvasDims.width,
    canvasDims.height,
    hdrEnabled,
    hdrSupport.supported,
  ]);

  const recordedUrlRef = useRef<string | null>(null);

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
        broadcastDestStreamRef.current?.getAudioTracks() ??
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
        const url = URL.createObjectURL(blob);
        recordedUrlRef.current = url;
        setRecordedUrl(url);
        setLastFileName(
          buildRecordingFileName(
            recordingConfig.filenamePattern,
            recordingConfig.format
          )
        );
        onRecordingBlob(blob);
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
    onRecordingBlob,
  ]);

  // Buffer circular de Replay Instantâneo
  useEffect(() => {
    const stopReplay = () => {
      if (replayRecorderRef.current && replayRecorderRef.current.state !== 'inactive') {
        try {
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
        broadcastDestStreamRef.current?.getAudioTracks()[0] ??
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
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const fileName = `CapiView_Screenshot_${stamp}.png`;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      // Estima tamanho em MB a partir do Data URL base64 e envia à Galeria
      const approxBytes = Math.max(1024, Math.round((dataUrl.length * 3) / 4));
      onGalleryItemCaptured?.({
        id: `shot-${Date.now()}-${Math.round(Math.random() * 1000)}`,
        kind: 'screenshot',
        fileName,
        outputDir: recordingConfig.outputDir,
        mimeType: 'image/png',
        sizeMb: Number((approxBytes / (1024 * 1024)).toFixed(2)),
        width: canvas.width,
        height: canvas.height,
        createdAtMs: Date.now(),
        url: dataUrl,
      });

      showToast('Screenshot PNG salvo na Galeria');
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
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    if (onGalleryItemCaptured) {
      onGalleryItemCaptured({
        id: `replay-${Date.now()}-${Math.round(Math.random() * 1000)}`,
        kind: 'replay_clip',
        fileName,
        outputDir: recordingConfig.outputDir,
        mimeType: replayMimeRef.current,
        sizeMb: Number((blob.size / (1024 * 1024)).toFixed(2)),
        durationSec: Math.max(1, replayRollingChunksRef.current.length || enhancements.instantReplaySec),
        createdAtMs: Date.now(),
        url,
      });
    } else {
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
    showToast(`Clipe de ${enhancements.instantReplaySec}s salvo na Galeria`);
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
      toggleCaptureConnection: () => {
        if (hasSignal) {
          stopPhysicalStream();
        } else {
          void startPhysicalCapture(selectedDeviceId || undefined);
        }
      },
      takeScreenshot: handleTakeScreenshot,
      saveReplayClip: handleSaveInstantReplay,
      forceReconnect: () => {
        void forceReconnectCapture();
      },
      toggleFullscreen,
      startScreenShare,
      stopScreenShare: () => stopScreenShare(),
    };
    return () => {
      studioActionsRef.current = null;
    };
  }, [
    studioActionsRef,
    hasSignal,
    stopPhysicalStream,
    startPhysicalCapture,
    selectedDeviceId,
    handleTakeScreenshot,
    handleSaveInstantReplay,
    forceReconnectCapture,
    toggleFullscreen,
    startScreenShare,
    stopScreenShare,
  ]);

  const findOverlayAtPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || overlaysHidden) return null;
    const rect = canvas.getBoundingClientRect();
    const { xPercent: xPct, yPercent: yPct } = mapPointerToCanvasPercent(
      clientX,
      clientY,
      rect,
      canvas.width,
      canvas.height,
      fitMode
    );

    return (
      overlays.find(
        (ov) =>
          ov.visible &&
          xPct >= ov.xPercent - 2 &&
          xPct <= ov.xPercent + 35 &&
          yPct >= ov.yPercent - 2 &&
          yPct <= ov.yPercent + 10
      ) ?? null
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const hit = findOverlayAtPointer(e.clientX, e.clientY);
    if (hit) {
      setDraggingId(hit.id);
      canvas.setPointerCapture(e.pointerId);
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = findOverlayAtPointer(e.clientX, e.clientY);
    if (hit) {
      e.preventDefault();
      onHideSingleOverlay(hit.id);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingId || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const { xPercent: rawX, yPercent: rawY } = mapPointerToCanvasPercent(
      e.clientX,
      e.clientY,
      rect,
      canvas.width,
      canvas.height,
      fitMode
    );
    const clamped = clampOverlayPosition(rawX, rawY);
    onMoveOverlay(draggingId, clamped.xPercent, clamped.yPercent);
  };

  const handlePointerUp = () => {
    setDraggingId(null);
  };

  return (
    <section
      aria-label="Monitor da Placa de Captura"
      className="flex-1 min-h-0 flex flex-col bg-black"
    >
      {/* Filtro SVG GPU para Antiserrilhado (FXAA-style) + Nitidez Adaptativa DLSS 5 */}
      <svg className="sr-only" aria-hidden="true">
        <defs>
          <filter id="capiview-sharpen">
            {dlssPipeline.blurStdDeviation > 0 ? (
              <>
                <feGaussianBlur
                  in="SourceGraphic"
                  stdDeviation={dlssPipeline.blurStdDeviation}
                  result="aaSmooth"
                />
                <feConvolveMatrix
                  in="aaSmooth"
                  order="3"
                  kernelMatrix={dlssPipeline.sharpenKernel}
                  preserveAlpha="true"
                />
              </>
            ) : (
              <feConvolveMatrix
                order="3"
                kernelMatrix={dlssPipeline.sharpenKernel}
                preserveAlpha="true"
              />
            )}
          </filter>
        </defs>
      </svg>

      {/* Barra superior compacta do Studio */}
      <div className="h-11 bg-[#0B0F17] border-b border-white/[0.08] px-3 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        {/* Esquerda: Placa de Captura + Especificações de sinal limpas */}
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <button
            type="button"
            data-testid="connect-capture-btn"
            onClick={() => {
              if (hasSignal) {
                stopPhysicalStream();
              } else {
                void startPhysicalCapture(selectedDeviceId || undefined);
              }
            }}
            disabled={isReconnecting}
            title={
              hasSignal
                ? `Parar captura e voltar para a tela inicial (${hotkeyBindings.toggleCaptureConnection})`
                : `Iniciar captura de vídeo e áudio da placa selecionada (${hotkeyBindings.toggleCaptureConnection})`
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
              hasSignal
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300 hover:bg-rose-500/15 hover:border-rose-500/35 hover:text-rose-200'
                : 'bg-[#090C11] border-white/[0.1] text-zinc-200 hover:bg-zinc-800'
            }`}
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{hasSignal ? 'Desconectar Placa' : 'Conectar Placa'}</span>
          </button>

          <button
            type="button"
            data-testid="force-reconnect-btn"
            onClick={forceReconnectCapture}
            disabled={isReconnecting}
            title={`Reinicia o sinal USB/HDMI da placa de captura (${hotkeyBindings.forceReconnect})`}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#090C11] border border-amber-500/30 text-xs font-medium text-amber-200 hover:bg-amber-500/12 hover:border-amber-400/55 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RotateCcw
              className={`w-3.5 h-3.5 ${isReconnecting ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isReconnecting ? 'Reconectando...' : 'Forçar Reconexão'}</span>
          </button>

          {screenShareState?.active && (
            <button
              type="button"
              data-testid="studio-stop-screenshare-btn"
              onClick={() => stopScreenShare()}
              title={`Compartilhando: ${screenShareState.sourceLabel ?? 'Tela'} — clique para encerrar`}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium bg-emerald-500/15 hover:bg-rose-500/20 border border-emerald-500/40 hover:border-rose-500/45 text-emerald-200 hover:text-rose-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MonitorUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Parar Tela</span>
              <X className="w-3 h-3 shrink-0" aria-hidden="true" />
            </button>
          )}

          {devices.length > 0 && (
            <select
              data-testid="capture-device-select"
              aria-label="Selecionar placa de captura de vídeo"
              title={
                devices.find((d) => d.deviceId === selectedDeviceId)?.label ||
                'Selecionar placa de captura'
              }
              value={selectedDeviceId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedDeviceId(nextId);
                if (hasSignal) {
                  void startPhysicalCapture(nextId);
                }
              }}
              className="bg-[#090C11] border border-white/[0.08] rounded-md px-2 py-1 text-xs text-zinc-200 max-w-[175px] 2xl:max-w-[230px] truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-pointer"
            >
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            data-testid="refresh-devices-btn"
            onClick={() => scanCaptureDevices({ unlockLabels: true })}
            aria-label="Atualizar e identificar nomes das placas de captura"
            title="Atualizar lista e identificar nomes reais das placas de captura"
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <span
            aria-hidden="true"
            className="hidden md:inline-block h-4 w-px bg-white/[0.08] mx-0.5 shrink-0"
          />

          <div
            data-testid="studio-signal-spec"
            className="hidden md:flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-zinc-400 whitespace-nowrap"
          >
            <span className="text-zinc-200">
              {canvasDims.width}×{canvasDims.height}
            </span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span>{effectiveFps}fps</span>
            <span aria-hidden="true" className="hidden 2xl:inline text-zinc-600">·</span>
            <span className="hidden 2xl:inline">
              {enhancements.lowLatencyMode ? 'Baixa Latência' : 'Padrão'}
            </span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span>{hdrEnabled && hdrSupport.supported ? 'HDR' : 'SDR'}</span>
            {frameGenConfig.enabled && (
              <>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span
                  data-testid="toolbar-framegen-readout"
                  className="text-emerald-300 font-semibold"
                >
                  FG {frameGenPlan.effectiveMultiplier}X ({frameGenPlan.outputFps}fps)
                </span>
              </>
            )}
          </div>
        </div>

        {/* Direita: Screenshot, Replay Instantâneo, Preset, Fit, Tela Cheia e Painel */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="studio-screenshot-btn"
            onClick={handleTakeScreenshot}
            title={`Capturar imagem instantânea em PNG (${hotkeyBindings.takeScreenshot})`}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#090C11] border border-white/[0.08] text-xs font-medium text-zinc-200 hover:text-white hover:border-sky-400/35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span className="hidden 2xl:inline">Screenshot</span>
          </button>

          <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#090C11] border border-white/[0.08] shrink-0">
            <History
              className={`w-3.5 h-3.5 ${
                enhancements.instantReplayEnabled
                  ? 'text-emerald-400'
                  : 'text-zinc-400'
              }`}
              aria-hidden="true"
            />
            <span className="hidden 2xl:inline text-[11px] text-zinc-300 whitespace-nowrap">
              Replay {enhancements.instantReplaySec}s
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enhancements.instantReplayEnabled}
              aria-label={`Ativar Replay Instantâneo (${enhancements.instantReplaySec}s)`}
              title={`Replay Instantâneo (${enhancements.instantReplaySec}s) · ${hotkeyBindings.toggleInstantReplay}`}
              data-testid="studio-instant-replay-toggle"
              onClick={() =>
                onUpdateEnhancements({
                  instantReplayEnabled: !enhancements.instantReplayEnabled,
                })
              }
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                enhancements.instantReplayEnabled ? 'bg-sky-500' : 'bg-zinc-700'
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                  enhancements.instantReplayEnabled
                    ? 'translate-x-3.5'
                    : 'translate-x-0.5'
                }`}
              />
            </button>
            {enhancements.instantReplayEnabled && (
              <button
                type="button"
                data-testid="save-replay-clip-btn"
                onClick={handleSaveInstantReplay}
                title={`Salvar últimos ${enhancements.instantReplaySec}s (${hotkeyBindings.saveReplayClip})`}
                className="inline-flex items-center gap-1 ml-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
              >
                <Save className="w-3 h-3" aria-hidden="true" />
                <span>Clipe</span>
              </button>
            )}
          </div>

          <select
            aria-label="Preset de imagem"
            data-testid="image-preset-select"
            value={imageConfig.preset}
            onChange={(e) => {
              const val = e.target.value as ImagePresetId;
              if (val !== 'custom') {
                applyImagePreset(val);
              }
            }}
            title="Preset de correção de cor e nível de preto"
            className="bg-[#090C11] border border-white/[0.08] rounded-md px-2 py-1 text-xs text-zinc-200 max-w-[118px] 2xl:max-w-[144px] truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
          >
            {IMAGE_PRESET_OPTIONS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
            {imageConfig.preset === 'custom' && (
              <option value="custom">Personalizado</option>
            )}
          </select>

          <button
            type="button"
            data-testid="toggle-fit-mode"
            onClick={() => onChangeFitMode(fitMode === 'contain' ? 'cover' : 'contain')}
            aria-label={
              fitMode === 'cover'
                ? 'Modo Preencher (Cover) — clique para Ajustar (Contain)'
                : 'Modo Ajustar (Contain) — clique para Preencher (Cover)'
            }
            title={
              fitMode === 'cover'
                ? `Preencher (Cover) ativo — clique para Ajustar (${hotkeyBindings.toggleFitMode})`
                : `Ajustar (Contain) ativo — clique para Preencher (${hotkeyBindings.toggleFitMode})`
            }
            className="p-1.5 rounded-md bg-[#090C11] border border-white/[0.08] text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            {fitMode === 'cover' ? (
              <Shrink className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <Expand className="w-3.5 h-3.5 text-zinc-200" aria-hidden="true" />
            )}
          </button>

          {recordedUrl && (
            <a
              href={recordedUrl}
              download={lastFileName || `capiview-captura.${recordingConfig.format}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>.{recordingConfig.format}</span>
            </a>
          )}

          <button
            type="button"
            data-testid="studio-fullscreen-btn"
            onClick={toggleFullscreen}
            title={`Jogar em Tela Cheia (${hotkeyBindings.toggleFullscreen} ou F)`}
            className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium bg-amber-400/12 hover:bg-amber-400/22 border border-amber-400/35 hover:border-amber-300/55 text-amber-200 hover:text-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" aria-hidden="true" />
            <span className="hidden sm:inline">Tela Cheia</span>
          </button>

          {onToggleTelemetrySidebar && (
            <button
              type="button"
              data-testid="toggle-telemetry-sidebar-btn"
              aria-pressed={telemetrySidebarOpen}
              onClick={onToggleTelemetrySidebar}
              title={
                telemetrySidebarOpen
                  ? `Ocultar painel lateral do Studio (${hotkeyBindings.toggleInspectorSidebar})`
                  : `Exibir painel lateral do Studio (${hotkeyBindings.toggleInspectorSidebar})`
              }
              className={`p-1.5 rounded-md border transition-colors shrink-0 cursor-pointer ${
                telemetrySidebarOpen
                  ? 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                  : 'bg-[#090C11] border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              {telemetrySidebarOpen ? (
                <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <PanelRightOpen className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Vídeo mudo para leitura de quadros + Compartilhamento de Tela + Facecam PiP + áudio Web Audio */}
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className="fixed -left-[9999px] top-0 w-px h-px opacity-0 pointer-events-none"
      />
      <video
        ref={screenVideoRef}
        autoPlay
        muted
        playsInline
        className="fixed -left-[9999px] top-0 w-px h-px opacity-0 pointer-events-none"
      />
      <video
        ref={facecamVideoRef}
        autoPlay
        muted
        playsInline
        className="fixed -left-[9999px] top-0 w-px h-px opacity-0 pointer-events-none"
      />
      <audio ref={monitorAudioRef} autoPlay playsInline className="hidden" />
      <audio ref={shareAudioRef} autoPlay playsInline className="hidden" />

      {/* Palco de vídeo edge-to-edge */}
      <div
        ref={stageContainerRef}
        onMouseMove={isFullscreen ? wakeFullscreenHud : undefined}
        onDoubleClick={toggleFullscreen}
        className={
          isFullscreen
            ? 'fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden'
            : 'relative w-full flex-1 min-h-[380px] flex items-center justify-center overflow-hidden bg-black'
        }
      >
        <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
          <canvas
            ref={canvasRef}
            data-testid="broadcast-preview-canvas"
            width={canvasDims.width}
            height={canvasDims.height}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onContextMenu={handleContextMenu}
            className={`w-full h-full block ${
              screenShareState?.active || fitMode === 'contain'
                ? 'object-contain'
                : 'object-cover'
            } ${draggingId ? 'cursor-grabbing' : 'cursor-default'}`}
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

        {/* Overlay de Performance (CPU / Memória / FPS / Frame Gen) em tempo real sobre o vídeo */}
        {perfOverlayVisible && perfMetrics && (() => {
          const load = classifyPerformanceLoad({
            cpuPercent: perfMetrics.cpuPercent,
            memoryPercent: perfMetrics.memoryPercent,
            renderFps: perfMetrics.renderFps,
            targetFps: effectiveFps,
            monitorFps,
            isCaptureActive: hasSignal || isRecording || isStreamingLive,
          });
          const frameTone =
            load.level === 'overloaded'
              ? 'bg-rose-950/85 border-rose-500/70 text-rose-100 shadow-lg animate-pulse'
              : load.level === 'elevated'
              ? 'bg-amber-950/80 border-amber-400/60 text-amber-100 shadow-md'
              : 'bg-zinc-950/75 border-white/15 text-zinc-100';

          return (
            <div
              data-testid="canvas-perf-overlay"
              aria-label="Overlay de monitoramento de performance"
              className={`pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-md backdrop-blur-md border text-[11px] font-mono tabular-nums transition-colors ${frameTone}`}
            >
              <span className="inline-flex items-center gap-1">
                <Cpu className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                <span>CPU {perfMetrics.cpuPercent}%</span>
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span
                className="inline-flex items-center gap-1"
                title={
                  perfMetrics.memoryTotalMb > 0
                    ? `${formatMemoryGb(perfMetrics.memoryUsedMb)} / ${formatMemoryGb(perfMetrics.memoryTotalMb)}`
                    : undefined
                }
              >
                <HardDrive className="w-3 h-3 text-sky-400" aria-hidden="true" />
                <span>RAM {perfMetrics.memoryPercent}%</span>
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span className="text-zinc-300">{perfMetrics.renderFps} fps</span>
              {frameGenConfig.enabled && (
                <>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="text-emerald-300">
                    FG {frameGenPlan.effectiveMultiplier}X ({frameGenPlan.outputFps}fps)
                  </span>
                </>
              )}
              {load.level !== 'normal' && (
                <>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide">
                    <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                    <span>{load.label}</span>
                  </span>
                </>
              )}
            </div>
          );
        })()}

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

        {/* Barra flutuante estilo player + menu Predefinições DLSS 5 em Tela Cheia */}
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
            uptimeSec={telemetry.uptimeSec}
            hasSignal={hasSignal}
            isReconnecting={isReconnecting}
            isRecording={isRecording}
            fitMode={fitMode}
            overlaysHidden={overlaysHidden}
            hdmiGain={hdmiGain}
            hdmiMuted={hdmiMuted}
            activeDlssPreset={enhancements.dlssPreset}
            consoleProfiles={consoleProfiles}
            activeConsoleProfileId={activeConsoleProfileId}
            hotkeyBindings={hotkeyBindings}
            onSelectDlssPreset={(presetId) => {
              if (onApplyDlssPreset) {
                onApplyDlssPreset(presetId);
              } else {
                onUpdateEnhancements({ dlssPreset: presetId });
                const meta = DLSS_FILTER_PRESETS.find((p) => p.id === presetId);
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
            onToggleCaptureConnection={() => {
              if (hasSignal) {
                stopPhysicalStream();
              } else {
                void startPhysicalCapture(selectedDeviceId || undefined);
              }
            }}
            onForceReconnect={() => {
              void forceReconnectCapture();
            }}
            onTakeScreenshot={handleTakeScreenshot}
            onSaveReplayClip={handleSaveInstantReplay}
            onToggleRecording={onToggleRecording}
            onToggleOverlaysHidden={onToggleOverlaysHidden}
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
