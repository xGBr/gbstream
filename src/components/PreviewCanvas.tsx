import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Circle,
  Cpu,
  Download,
  Expand,
  HardDrive,
  History,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Save,
  Shrink,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioHardwareCapabilities,
  AudioQualityConfig,
  CaptureProfile,
  CaptureTelemetry,
  FrameGenConfig,
  ImageAdjustmentConfig,
  ImagePresetId,
  MicInputConfig,
  RecordingConfig,
  StreamerAlertType,
  StudioEnhancementsConfig,
  SystemPerformanceMetrics,
  TextOverlay,
  VideoFitMode,
} from '../types/studio';
import { IMAGE_PRESET_OPTIONS } from '../utils/defaultState';
import {
  buildCanvasFilterString,
  buildRecordingFileName,
  buildSharpenKernel,
  clampOverlayPosition,
  classifyPerformanceLoad,
  detectNativeDisplayResolution,
  evaluateAudioCapturePlan,
  evaluateFrameGenPlan,
  formatAudioSampleRate,
  formatChannelLayoutLabel,
  formatMemoryGb,
  getRequestedChannelCount,
  isElgatoAudioDevice,
  mapPointerToCanvasPercent,
  normalizeAudioCapabilities,
  resolveCanvasDimensions,
  resolveOverlayTokens,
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
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const monitorAudioRef = useRef<HTMLAudioElement | null>(null);
  const shareAudioRef = useRef<HTMLAudioElement | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const shareGainNodeRef = useRef<GainNode | null>(null);
  const delayNodeRef = useRef<DelayNode | null>(null);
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
  const macawImgRef = useRef<HTMLImageElement | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastVideoChangeMsRef = useRef<number>(0);
  const hasPrevFrameRef = useRef<boolean>(false);
  const hudTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [hasSignal, setHasSignal] = useState(false);
  const [devices, setDevices] = useState<DeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [deviceStatus, setDeviceStatus] = useState<string | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [lastFileName, setLastFileName] = useState<string>('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [stageToast, setStageToast] = useState<string | null>(null);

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
    img.src = '/assets/aistudio/image_a7a461b4.png';
    macawImgRef.current = img;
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

  const sharpenKernel = useMemo(
    () => buildSharpenKernel(enhancements.sharpness),
    [enhancements.sharpness]
  );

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

  // Atualiza ganho, mudo, sincronia e saídas (Principal + TeamSpeak/Cabo Virtual) em tempo real
  useEffect(() => {
    const shouldPlayMonitor = hdmiMonitor && !hdmiMuted && hasSignal;
    const targetMonitorGain = shouldPlayMonitor
      ? Math.min(1.5, Math.max(0, hdmiGain / 100))
      : 0;

    const shouldPlayShare = shareEnabled && hasSignal;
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

  const cycleImagePreset = useCallback(() => {
    const idx = IMAGE_PRESET_OPTIONS.findIndex((p) => p.id === imageConfig.preset);
    const next = IMAGE_PRESET_OPTIONS[(idx + 1) % IMAGE_PRESET_OPTIONS.length];
    applyImagePreset(next.id);
  }, [imageConfig.preset, applyImagePreset]);

  const activePresetMeta = useMemo(
    () => IMAGE_PRESET_OPTIONS.find((p) => p.id === imageConfig.preset) ?? null,
    [imageConfig.preset]
  );

  const wakeFullscreenHud = useCallback(() => {
    setShowFullscreenHud(true);
    if (hudTimerRef.current) {
      window.clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = window.setTimeout(() => {
      setShowFullscreenHud(false);
    }, 2800);
  }, []);

  const enterFullscreen = useCallback(async () => {
    setIsFullscreen(true);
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
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === 'Escape' && isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false);
      } else if (e.key === 'F11' || (!isTyping && (e.key === 'f' || e.key === 'F'))) {
        e.preventDefault();
        toggleFullscreen();
      } else if (!isTyping && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault();
        onToggleOverlaysHidden();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, [isFullscreen, isStudioTabActive, toggleFullscreen, wakeFullscreenHud, onToggleOverlaysHidden]);

  useEffect(() => {
    if (!broadcastStreamGetterRef) return;
    broadcastStreamGetterRef.current = (targetFps: number) => {
      const canvas = canvasRef.current;
      if (!canvas || typeof canvas.captureStream !== 'function') return null;
      const vStream = canvas.captureStream(targetFps);
      const tracks = [...vStream.getVideoTracks()];
      const audioTrack =
        broadcastDestStreamRef.current?.getAudioTracks()[0] ??
        shareDestStreamRef.current?.getAudioTracks()[0] ??
        destAudioStreamRef.current?.getAudioTracks()[0];
      if (audioTrack) tracks.push(audioTrack);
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

  const scanCaptureDevices = useCallback(async (): Promise<string> => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setDeviceStatus('API MediaDevices indisponível neste navegador.');
      return '';
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = list
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Placa / Vídeo USB ${idx + 1}`,
        }));
      setDevices(videoInputs);
      if (videoInputs.length > 0) {
        const elgato = videoInputs.find((d) =>
          /elgato|hd60|game capture|cam link|usb3\.0 video|345f:|0fd9:|avermedia/i.test(d.label)
        );
        const preferred = elgato ? elgato.deviceId : videoInputs[0].deviceId;
        setSelectedDeviceId((prev) =>
          prev && videoInputs.some((v) => v.deviceId === prev) ? prev : preferred
        );
        return preferred;
      }
      return '';
    } catch {
      setDeviceStatus('Não foi possível listar dispositivos de captura USB/UVC.');
      return '';
    }
  }, []);

  // Captura dedicada da faixa de áudio UAC 48kHz sem filtros de voz
  const startUsbAudioCapture = useCallback(
    async (explicitAudioId?: string) => {
      stopAudioPipeline();
      if (!navigator.mediaDevices?.getUserMedia) return;

      let targetAudioId = explicitAudioId || selectedAudioInputId;
      try {
        if (!targetAudioId && navigator.mediaDevices.enumerateDevices) {
          const allDevs = await navigator.mediaDevices.enumerateDevices();
          const audioIns = allDevs.filter((d) => d.kind === 'audioinput');
          const elgatoIn = audioIns.find((d) => isElgatoAudioDevice(d.label));
          if (elgatoIn) targetAudioId = elgatoIn.deviceId;
        }
      } catch {
        // Segue sem target específico
      }

      const requestedCh = getRequestedChannelCount(
        audioQuality.channelLayout,
        audioCapabilities.probed ? audioCapabilities.maxChannels : 8
      );
      const rawAudioOpts: MediaTrackConstraints = {
        echoCancellation: !audioQuality.directLpcmPassthrough,
        noiseSuppression: !audioQuality.directLpcmPassthrough,
        autoGainControl: !audioQuality.directLpcmPassthrough,
        channelCount: { ideal: requestedCh },
        sampleRate: { ideal: audioQuality.sampleRateHz },
        sampleSize: { ideal: audioQuality.bitDepth },
      };

      const safeStereoFallbackOpts: MediaTrackConstraints = {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
        sampleRate: { ideal: 48000 },
      };

      let aStream: MediaStream | null = null;
      try {
        aStream = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: targetAudioId
            ? { ...rawAudioOpts, deviceId: { exact: targetAudioId } }
            : rawAudioOpts,
        });
      } catch {
        try {
          aStream = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: targetAudioId
              ? { ...safeStereoFallbackOpts, deviceId: { exact: targetAudioId } }
              : safeStereoFallbackOpts,
          });
        } catch {
          try {
            aStream = await navigator.mediaDevices.getUserMedia({
              video: false,
              audio: safeStereoFallbackOpts,
            });
          } catch {
            aStream = null;
          }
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
        `Capturando: ${trackLabel} (${formatChannelLayoutLabel(detectedCaps.activeChannels)} · ${formatAudioSampleRate(detectedCaps.activeSampleRateHz)})`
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
          ctx = new AudioCtx({ sampleRate: targetCtxRate, latencyHint: 'interactive' });
        } catch {
          ctx = new AudioCtx({ sampleRate: 48000, latencyHint: 'interactive' });
        }
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        const source = ctx.createMediaStreamSource(aStream);
        const delay = ctx.createDelay(1.0);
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
          delay.channelCount = activeMultich;
          delay.channelCountMode = 'explicit';
          delay.channelInterpretation = 'discrete';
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
        const shouldPlayShare = shareEnabled;
        delay.delayTime.value = Math.min(0.5, Math.max(0, audioDelayMs) / 1000);
        gain.gain.value = shouldPlayMonitor ? Math.min(1.5, Math.max(0, hdmiGain / 100)) : 0;
        shareGainNode.gain.value = shouldPlayShare
          ? Math.min(1.5, Math.max(0, shareGain / 100))
          : 0;

        source.connect(delay);
        delay.connect(gain);
        gain.connect(dest);
        delay.connect(shareGainNode);
        shareGainNode.connect(shareDest);
        delay.connect(captureBroadcastGain);
        captureBroadcastGain.connect(broadcastDest);

        audioCtxRef.current = ctx;
        gainNodeRef.current = gain;
        shareGainNodeRef.current = shareGainNode;
        delayNodeRef.current = delay;
        destAudioStreamRef.current = dest.stream;
        shareDestStreamRef.current = shareDest.stream;
        broadcastDestStreamRef.current = broadcastDest.stream;
        broadcastAudioDestRef.current = broadcastDest;

        if (monitorAudioRef.current) {
          monitorAudioRef.current.srcObject = dest.stream;
          monitorAudioRef.current.muted = !shouldPlayMonitor;
          monitorAudioRef.current.volume = 1;
          await applyAudioElementSink(monitorAudioRef.current, audioOutputId);
          await monitorAudioRef.current.play().catch(() => undefined);
        }
        if (shareAudioRef.current) {
          shareAudioRef.current.srcObject = shareDest.stream;
          shareAudioRef.current.muted = !shouldPlayShare;
          shareAudioRef.current.volume = 1;
          await applyAudioElementSink(shareAudioRef.current, shareOutputId);
          await shareAudioRef.current.play().catch(() => undefined);
        }
      } catch {
        destAudioStreamRef.current = aStream;
        shareDestStreamRef.current = aStream;
        if (monitorAudioRef.current) {
          monitorAudioRef.current.srcObject = aStream;
          monitorAudioRef.current.muted = !(hdmiMonitor && !hdmiMuted);
          monitorAudioRef.current.volume = Math.min(1, Math.max(0, hdmiGain / 100));
          await applyAudioElementSink(monitorAudioRef.current, audioOutputId);
          await monitorAudioRef.current.play().catch(() => undefined);
        }
        if (shareAudioRef.current) {
          shareAudioRef.current.srcObject = aStream;
          shareAudioRef.current.muted = !shareEnabled;
          shareAudioRef.current.volume = Math.min(1, Math.max(0, shareGain / 100));
          await applyAudioElementSink(shareAudioRef.current, shareOutputId);
          await shareAudioRef.current.play().catch(() => undefined);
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
          const micGain = ctx.createGain();
          micGain.gain.value = micConfig.muted ? 0 : Math.min(1.5, Math.max(0, micConfig.gain / 100));
          micSource.connect(micGain);
          if (broadcastAudioDestRef.current) {
            micGain.connect(broadcastAudioDestRef.current);
          } else if (shareGainNodeRef.current) {
            micGain.connect(shareGainNodeRef.current);
          }
          micGainNodeRef.current = micGain;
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

  const startPhysicalCapture = useCallback(
    async (deviceId?: string) => {
      setDeviceStatus(null);
      stopPhysicalStream();

      if (!navigator.mediaDevices?.getUserMedia) {
        setDeviceStatus('Captura de vídeo USB não suportada neste ambiente.');
        return;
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
        if (videoRef.current) {
          videoRef.current.srcObject = vStream;
          videoRef.current.muted = true;
          await videoRef.current.play();
        }
        setHasSignal(true);
        setDeviceStatus(null);
        await scanCaptureDevices();
        await startUsbAudioCapture(selectedAudioInputId || undefined);
      } catch {
        setHasSignal(false);
        setDeviceStatus(
          'Aguardando sinal da placa de captura — conecte via USB/HDMI ou clique em Conectar Placa.'
        );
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

  // Inicia automaticamente em Captura da Placa ao abrir o app
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    scanCaptureDevices().then((preferredId) => {
      startPhysicalCapture(preferredId || undefined);
    });
    return () => {
      stopPhysicalStream();
    };
  }, [scanCaptureDevices, startPhysicalCapture, stopPhysicalStream]);

  // Troca entrada de áudio USB ao vivo se o usuário mudar o dispositivo no Mixer
  const prevAudioInputRef = useRef(selectedAudioInputId);
  useEffect(() => {
    if (prevAudioInputRef.current === selectedAudioInputId) return;
    prevAudioInputRef.current = selectedAudioInputId;
    if (hasSignal) {
      startUsbAudioCapture(selectedAudioInputId || undefined);
    }
  }, [selectedAudioInputId, hasSignal, startUsbAudioCapture]);

  // Loop de renderização da captura USB + sobreposições opcionais + HDR P3
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    if (hdrEnabled && hdrSupport.supported) {
      try {
        ctx = canvas.getContext('2d', { colorSpace: 'display-p3' });
      } catch {
        ctx = canvas.getContext('2d');
      }
    }
    if (!ctx) {
      ctx = canvas.getContext('2d');
    }
    if (!ctx) return;

    let rafId = 0;
    let lastDraw = 0;

    const renderFrame = (timeMs: number) => {
      rafId = requestAnimationFrame(renderFrame);
      const isLiveVideo =
        hasSignalRef.current && videoRef.current && videoRef.current.readyState >= 2;

      if (!isLiveVideo && timeMs - lastDraw < 100) {
        return;
      }
      lastDraw = timeMs;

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
        ctx.imageSmoothingQuality = 'high';

        const baseFilter = buildCanvasFilterString(imageConfigRef.current);
        const sharpFilter = enh.sharpness > 0 ? 'url(#aracast-sharpen)' : '';
        const combinedFilter =
          baseFilter === 'none'
            ? sharpFilter || 'none'
            : sharpFilter
            ? `${baseFilter} ${sharpFilter}`
            : baseFilter;

        ctx.save();
        if (enh.mirrorHorizontal) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        if ('filter' in ctx) {
          ctx.filter = combinedFilter;
        }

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
              currCtx.drawImage(vid, 0, 0, w, h);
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
            ctx.drawImage(vid, 0, 0, w, h);
          }
        } else {
          ctx.drawImage(vid, 0, 0, w, h);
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

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.035)';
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

        // Emblema da Arara ARACAST no centro do palco em standby
        const macawImg = macawImgRef.current;
        if (macawImg && macawImg.complete && macawImg.naturalWidth > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighten';
          const cropH = Math.round(macawImg.naturalHeight * 0.84);
          const drawH = 124;
          const drawW = Math.round((macawImg.naturalWidth / cropH) * drawH);
          ctx.drawImage(
            macawImg,
            0,
            0,
            macawImg.naturalWidth,
            cropH,
            (lw - drawW) / 2,
            lh / 2 - 156,
            drawW,
            drawH
          );
          ctx.restore();
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
        ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('ARACAST · CAPTURA DA PLACA DE VÍDEO', lw / 2, lh / 2 + 2);

        // Filete discreto com as cores da Arara-Canindé (Azul · Verde · Ouro)
        const accentGrad = ctx.createLinearGradient(lw / 2 - 64, 0, lw / 2 + 64, 0);
        accentGrad.addColorStop(0, '#0EA5E9');
        accentGrad.addColorStop(0.5, '#10B981');
        accentGrad.addColorStop(1, '#FACC15');
        ctx.fillStyle = accentGrad;
        ctx.fillRect(lw / 2 - 64, lh / 2 + 22, 128, 2);

        ctx.fillStyle = 'rgba(161, 161, 170, 0.88)';
        ctx.font = '400 14px "DM Sans", sans-serif';
        ctx.fillText(
          deviceStatusRef.current ??
            'Conecte a placa de captura via USB/HDMI e clique em "Conectar Placa" acima.',
          lw / 2,
          lh / 2 + 46
        );

        const activePresetLabel =
          IMAGE_PRESET_OPTIONS.find((p) => p.id === imageConfigRef.current.preset)?.label ??
          'Personalizado';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.88)';
        ctx.font = '500 12px "JetBrains Mono", monospace';
        ctx.fillText(
          `Cor: ${activePresetLabel} · B ${imageConfigRef.current.brightness}% · C ${imageConfigRef.current.contrast}% · S ${imageConfigRef.current.saturate}%`,
          lw / 2,
          lh / 2 + 76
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

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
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
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `ARACAST_Screenshot_${stamp}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('Screenshot PNG salvo');
    } catch {
      showToast('Não foi possível salvar o screenshot');
    }
  }, [showToast]);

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
    const a = document.createElement('a');
    a.href = url;
    a.download = `ARACAST_Replay_${enhancements.instantReplaySec}s_${stamp}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`Clipe de ${enhancements.instantReplaySec}s salvo`);
  }, [enhancements.instantReplaySec, showToast]);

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
      {/* Filtro SVG GPU para Nitidez em Tempo Real */}
      <svg className="sr-only" aria-hidden="true">
        <defs>
          <filter id="aracast-sharpen">
            <feConvolveMatrix
              order="3"
              kernelMatrix={sharpenKernel}
              preserveAlpha="true"
            />
          </filter>
        </defs>
      </svg>

      {/* Barra superior compacta do Studio */}
      <div className="h-11 bg-[#0D121A] border-b border-white/[0.08] px-3 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        {/* Esquerda: Placa de Captura + Especificações de sinal limpas */}
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <button
            type="button"
            data-testid="connect-capture-btn"
            onClick={() => startPhysicalCapture(selectedDeviceId || undefined)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hasSignal
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                : 'bg-[#090C11] border-white/[0.1] text-zinc-200 hover:bg-zinc-800'
            }`}
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{hasSignal ? 'Placa Conectada' : 'Conectar Placa'}</span>
          </button>

          {devices.length > 0 && (
            <select
              aria-label="Selecionar placa de captura de vídeo"
              value={selectedDeviceId}
              onChange={(e) => {
                setSelectedDeviceId(e.target.value);
                startPhysicalCapture(e.target.value);
              }}
              className="bg-[#090C11] border border-white/[0.08] rounded-md px-2 py-1 text-xs text-zinc-200 max-w-[140px] truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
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
            onClick={() => scanCaptureDevices()}
            aria-label="Atualizar dispositivos de captura"
            title="Atualizar lista de placas de captura"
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
            title="Capturar imagem instantânea (PNG)"
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#090C11] border border-white/[0.08] text-xs font-medium text-zinc-200 hover:text-white hover:border-sky-400/35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span className="hidden xl:inline">Screenshot</span>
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
              title={`Replay Instantâneo (${enhancements.instantReplaySec}s)`}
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
                title={`Salvar últimos ${enhancements.instantReplaySec}s`}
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
            className="bg-[#090C11] border border-white/[0.08] rounded-md px-2 py-1 text-xs text-zinc-200 max-w-[144px] truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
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
                ? 'Preencher (Cover) ativo — clique para Ajustar (Contain)'
                : 'Ajustar (Contain) ativo — clique para Preencher (Cover)'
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
              download={lastFileName || `aracast-captura.${recordingConfig.format}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>.{recordingConfig.format}</span>
            </a>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Jogar em Tela Cheia (Atalho: F ou F11)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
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
                  ? 'Ocultar painel lateral do Studio'
                  : 'Exibir painel lateral do Studio'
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

      {/* Vídeo mudo para leitura de quadros + áudio Web Audio para Fone (Saída 1) e Stream/Call (Saída 2) */}
      <video ref={videoRef} muted playsInline className="hidden" />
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
              fitMode === 'cover' ? 'object-cover' : 'object-contain'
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

        {/* Controle discreto de volume no canto inferior direito */}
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

        {/* Barra flutuante auto-ocultável em Tela Cheia */}
        {isFullscreen && (
          <div
            onMouseEnter={() => {
              if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
              setShowFullscreenHud(true);
            }}
            onMouseLeave={wakeFullscreenHud}
            className={`absolute top-4 left-1/2 -translate-x-1/2 z-10 w-max max-w-[94vw] overflow-x-auto flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-zinc-950/90 backdrop-blur-md border border-white/15 text-xs text-zinc-100 whitespace-nowrap transition-opacity duration-300 ${
              showFullscreenHud ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <span className="font-mono text-emerald-300 shrink-0">
              {nativeDisplay.label} · {effectiveFps} fps
            </span>
            <span aria-hidden="true" className="text-zinc-600 shrink-0">|</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeFitMode(fitMode === 'contain' ? 'cover' : 'contain');
              }}
              className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              {fitMode === 'contain' ? 'Contain' : 'Cover'}
            </button>
            <button
              type="button"
              data-testid="fullscreen-preset-cycle"
              onClick={(e) => {
                e.stopPropagation();
                cycleImagePreset();
              }}
              title="Alternar preset de cor e preto em tempo real"
              className="px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cor: {activePresetMeta ? activePresetMeta.label.split('(')[0].trim() : 'Personalizado'}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleOverlaysHidden();
              }}
              className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                overlaysHidden
                  ? 'bg-zinc-800 text-zinc-300'
                  : 'bg-emerald-500/20 text-emerald-200'
              }`}
            >
              {overlaysHidden ? 'Overlays Off' : 'Ocultar Overlays'}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleRecording();
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isRecording
                  ? 'bg-rose-500/25 text-rose-200'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
              }`}
            >
              <Circle className="w-2.5 h-2.5 fill-rose-500 text-rose-500" aria-hidden="true" />
              <span>{isRecording ? 'Parar Gravação' : 'Gravar'}</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                exitFullscreen();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sair (ESC)</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
