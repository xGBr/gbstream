import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  Circle,
  Cpu,
  Download,
  Expand,
  Eye,
  EyeOff,
  HardDrive,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Shrink,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CaptureProfile,
  CaptureTelemetry,
  ImageAdjustmentConfig,
  ImagePresetId,
  MicInputConfig,
  RecordingConfig,
  StreamerAlertType,
  SystemPerformanceMetrics,
  TextOverlay,
  VideoFitMode,
} from '../types/studio';
import { DEFAULT_IMAGE_CONFIG, IMAGE_PRESET_OPTIONS } from '../utils/defaultState';
import {
  buildCanvasFilterString,
  buildRecordingFileName,
  clampOverlayPosition,
  classifyPerformanceLoad,
  detectNativeDisplayResolution,
  formatMemoryGb,
  isElgatoAudioDevice,
  mapPointerToCanvasPercent,
  resolveCanvasDimensions,
  resolveOverlayTokens,
} from '../utils/studioLogic';

interface PreviewCanvasProps {
  overlays: TextOverlay[];
  telemetry: CaptureTelemetry;
  captureProfile: CaptureProfile;
  effectiveFps: number;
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
  activeBannerAlert?: {
    text: string;
    type: StreamerAlertType;
    expiresAtMs: number;
  } | null;
  onChangeFitMode: (mode: VideoFitMode) => void;
  onChangeImageConfig: (next: ImageAdjustmentConfig) => void;
  onChangeHdmiGain: (val: number) => void;
  onToggleHdmiMute: () => void;
  onToggleOverlaysHidden: () => void;
  onHideSingleOverlay: (id: string) => void;
  onToggleHdr: () => void;
  onMoveOverlay: (id: string, xPercent: number, yPercent: number) => void;
  onToggleRecording: () => void;
  onRecordingBlob: (blob: Blob) => void;
  onAudioCaptureStatus: (status: string | null) => void;
  micConfig: MicInputConfig;
  onMicStatus?: (status: string | null) => void;
  isStudioTabActive?: boolean;
  broadcastStreamGetterRef?: React.MutableRefObject<((fps: number) => MediaStream | null) | null>;
  perfMetrics?: SystemPerformanceMetrics;
  perfOverlayVisible?: boolean;
  telemetrySidebarOpen?: boolean;
  onToggleTelemetrySidebar?: () => void;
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
  activeBannerAlert,
  onChangeFitMode,
  onChangeImageConfig,
  onChangeHdmiGain,
  onToggleHdmiMute,
  onToggleOverlaysHidden,
  onHideSingleOverlay,
  onToggleHdr,
  onMoveOverlay,
  onToggleRecording,
  onRecordingBlob,
  onAudioCaptureStatus,
  micConfig,
  onMicStatus,
  isStudioTabActive = true,
  broadcastStreamGetterRef,
  perfMetrics,
  perfOverlayVisible = false,
  telemetrySidebarOpen = false,
  onToggleTelemetrySidebar,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const colorPopoverRef = useRef<HTMLDivElement | null>(null);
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
  const hudTimerRef = useRef<number | null>(null);

  const [hasSignal, setHasSignal] = useState(false);
  const [devices, setDevices] = useState<DeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [deviceStatus, setDeviceStatus] = useState<string | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [lastFileName, setLastFileName] = useState<string>('');
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showFullscreenHud, setShowFullscreenHud] = useState(true);
  const [showColorPanel, setShowColorPanel] = useState(false);
  const [useNativeDisplayRes, setUseNativeDisplayRes] = useState(true);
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

  const canvasDims = useMemo(() => {
    if (isFullscreen || useNativeDisplayRes || captureProfile.resolution === 'native') {
      return { width: nativeDisplay.width, height: nativeDisplay.height };
    }
    return resolveCanvasDimensions(captureProfile.resolution, nativeDisplay);
  }, [isFullscreen, useNativeDisplayRes, captureProfile.resolution, nativeDisplay]);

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
  const activeBannerAlertRef = useRef(activeBannerAlert);

  useEffect(() => {
    overlaysRef.current = overlays;
  }, [overlays]);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  useEffect(() => {
    hasSignalRef.current = hasSignal;
  }, [hasSignal]);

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
    activeBannerAlertRef.current = activeBannerAlert;
  }, [activeBannerAlert]);

  useEffect(() => {
    if (!showColorPanel) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      if (
        colorPopoverRef.current &&
        !colorPopoverRef.current.contains(e.target as Node)
      ) {
        setShowColorPanel(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowColorPanel(false);
    };
    document.addEventListener('pointerdown', onPointerDownOutside);
    window.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('pointerdown', onPointerDownOutside);
      window.removeEventListener('keydown', onEscape);
    };
  }, [showColorPanel]);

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

      const rawAudioOpts: MediaTrackConstraints = {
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
            audio: rawAudioOpts,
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
      const trackLabel = aStream.getAudioTracks()[0]?.label || 'Áudio USB/HDMI';
      onAudioCaptureStatus(`Capturando: ${trackLabel}`);

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx({ sampleRate: 48000, latencyHint: 'interactive' });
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
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        if ('filter' in ctx) {
          ctx.filter = buildCanvasFilterString(imageConfigRef.current);
        }
        ctx.drawImage(videoRef.current, 0, 0, w, h);
        if ('filter' in ctx) {
          ctx.filter = 'none';
        }
        ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      } else {
        if ('filter' in ctx) {
          ctx.filter = 'none';
        }
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#0B0E13');
        grad.addColorStop(1, '#080A0D');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

        const lw = 1280;
        const lh = 720;

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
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

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(244, 244, 245, 0.9)';
        ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('CAPTURA DA PLACA DE VÍDEO', lw / 2, lh / 2 - 24);

        ctx.fillStyle = 'rgba(161, 161, 170, 0.85)';
        ctx.font = '400 14px "DM Sans", sans-serif';
        ctx.fillText(
          deviceStatusRef.current ??
            'Conecte a placa de captura via USB/HDMI e clique em "Conectar Placa" acima.',
          lw / 2,
          lh / 2 + 12
        );

        const activePresetLabel =
          IMAGE_PRESET_OPTIONS.find((p) => p.id === imageConfigRef.current.preset)?.label ??
          'Personalizado';
        ctx.fillStyle = 'rgba(110, 231, 183, 0.8)';
        ctx.font = '500 12px "JetBrains Mono", monospace';
        ctx.fillText(
          `Cor: ${activePresetLabel} · B ${imageConfigRef.current.brightness}% · C ${imageConfigRef.current.contrast}% · S ${imageConfigRef.current.saturate}%`,
          lw / 2,
          lh / 2 + 44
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

      const preferredMime =
        recordingConfig.format === 'mp4' &&
        MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')
          ? 'video/mp4;codecs=avc1'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm';

      const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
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
    onRecordingBlob,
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
      className="flex-1 min-h-0 flex flex-col gap-2.5"
    >
      <div className="rounded-xl bg-[#12151B]/80 border border-white/[0.08] px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="connect-capture-btn"
            onClick={() => startPhysicalCapture(selectedDeviceId || undefined)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hasSignal
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-[#0B0D10] border-white/[0.1] text-zinc-100 hover:bg-zinc-800'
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
              className="bg-[#0B0D10] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 max-w-[210px] truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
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
            className="p-1.5 rounded-lg bg-[#0B0D10] border border-white/[0.08] text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div ref={colorPopoverRef} className="relative flex items-center gap-1.5">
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
              title="Preset de correção de cor e nível de preto para a placa de captura"
              className="bg-[#0B0D10] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 max-w-[185px] truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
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
              data-testid="toggle-color-panel"
              aria-expanded={showColorPanel}
              aria-label="Ajustar cor, brilho e contraste"
              onClick={() => setShowColorPanel((v) => !v)}
              title="Ajustar brilho, contraste e saturação"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showColorPanel
                  ? 'bg-zinc-800 border-white/20 text-white'
                  : imageConfig.preset !== 'original'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/20'
                  : 'bg-[#0B0D10] border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Cor</span>
            </button>

            {showColorPanel && (
              <div
                data-testid="color-calibration-popover"
                role="dialog"
                aria-label="Calibração de imagem da captura"
                className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-30 w-80 sm:w-96 rounded-xl bg-[#12151B] border border-white/15 p-4 shadow-2xl space-y-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-zinc-100">
                      Correção de Cor &amp; Preto (GPU em Tempo Real)
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                      {activePresetMeta
                        ? activePresetMeta.description
                        : 'Ajuste manual aplicado tanto na tela ao vivo quanto na gravação.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyImagePreset('switch2_deep')}
                    className="text-[11px] font-medium text-emerald-300 hover:text-emerald-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Switch 2
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  {IMAGE_PRESET_OPTIONS.map((preset) => {
                    const active = imageConfig.preset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyImagePreset(preset.id)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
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

                <div className="space-y-2.5 pt-1 border-t border-white/[0.08]">
                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-300">Brilho (Nível de Preto)</span>
                      <span className="font-mono tabular-nums text-zinc-400">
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
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-300">Contraste (Expansão RGB)</span>
                      <span className="font-mono tabular-nums text-zinc-400">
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
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-300">Saturação de Cores</span>
                      <span className="font-mono tabular-nums text-zinc-400">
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
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-2.5 text-[11px] text-zinc-400 space-y-1 leading-relaxed">
                  <p className="text-zinc-200 font-medium">
                    Dica para Switch 2 + Samsung Odyssey G5 (LS27CG552ELMZD):
                  </p>
                  <p>
                    • No Switch 2: <span className="text-zinc-300">Tela → Saída da TV → Faixa RGB: Completa</span> e deixe o HDR em <span className="text-zinc-300">Desativado</span> se usar captura SDR.
                  </p>
                  <p>
                    • No monitor Samsung: menu <span className="text-zinc-300">Jogo → Equalizador de Preto</span> para <span className="text-zinc-300">9–11</span>.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="reset-color-config-btn"
                      onClick={() => onChangeImageConfig({ ...DEFAULT_IMAGE_CONFIG })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0B0D10] border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Redefinir Padrão</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => applyImagePreset('original')}
                      className="px-2.5 py-1 rounded-md bg-[#0B0D10] border border-white/[0.08] text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                    >
                      Sem Filtro
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowColorPanel(false)}
                    className="px-3 py-1 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 text-[11px] font-semibold cursor-pointer"
                  >
                    Concluir
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Único ícone alternador: Ajustar (Contain) <-> Preencher (Cover) */}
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
            className="p-1.5 rounded-lg bg-[#0B0D10] border border-white/[0.08] text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            {fitMode === 'cover' ? (
              <Shrink className="w-4 h-4 text-emerald-300" aria-hidden="true" />
            ) : (
              <Expand className="w-4 h-4 text-zinc-200" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            data-testid="toggle-overlays-btn"
            onClick={onToggleOverlaysHidden}
            aria-pressed={!overlaysHidden}
            aria-label={overlaysHidden ? 'Mostrar sobreposições (O)' : 'Ocultar sobreposições (O)'}
            title="Mostrar ou ocultar sobreposições (Atalho: O)"
            className={`p-1.5 rounded-lg border transition-colors shrink-0 cursor-pointer ${
              overlaysHidden
                ? 'bg-[#0B0D10] border-white/[0.08] text-zinc-400 hover:text-zinc-100'
                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
            }`}
          >
            {overlaysHidden ? (
              <EyeOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Eye className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleHdr}
            disabled={!hdrSupport.supported}
            aria-pressed={hdrEnabled && hdrSupport.supported}
            title={
              hdrSupport.supported
                ? 'Habilitar ou desabilitar captura HDR10 P3'
                : `${hdrSupport.label} — ative "Usar HDR" no sistema caso o monitor suporte`
            }
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              !hdrSupport.supported
                ? 'bg-[#0B0D10] border-white/[0.06] text-zinc-500 cursor-not-allowed'
                : hdrEnabled
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 cursor-pointer'
                : 'bg-[#0B0D10] border-white/[0.08] text-zinc-300 hover:text-white cursor-pointer'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{hdrSupport.supported ? (hdrEnabled ? 'HDR' : 'SDR') : 'SDR'}</span>
          </button>

          <button
            type="button"
            onClick={() => setUseNativeDisplayRes((v) => !v)}
            title="Alternar entre resolução nativa do monitor e resolução configurada"
            className={`hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono tabular-nums border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              useNativeDisplayRes || captureProfile.resolution === 'native'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-[#0B0D10] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span>
              {canvasDims.width}×{canvasDims.height} · {effectiveFps}fps
            </span>
          </button>

          {recordedUrl && (
            <a
              href={recordedUrl}
              download={lastFileName || `pulsecast-captura.${recordingConfig.format}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Baixar .{recordingConfig.format}</span>
            </a>
          )}

          {onToggleTelemetrySidebar && (
            <button
              type="button"
              data-testid="toggle-telemetry-sidebar-btn"
              aria-pressed={telemetrySidebarOpen}
              onClick={onToggleTelemetrySidebar}
              title="Mostrar ou ocultar barra lateral de telemetria (CPU/Memória)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                telemetrySidebarOpen
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-[#0B0D10] border-white/[0.08] text-zinc-300 hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Telemetria</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Jogar em Tela Cheia usando a resolução e taxa de quadros do monitor (Atalho: F ou F11)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-100 hover:bg-white text-zinc-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tela Cheia</span>
          </button>
        </div>
      </div>

      {/* Vídeo mudo para leitura de quadros + áudio Web Audio para Fone (Saída 1) e Stream/Call (Saída 2) */}
      <video ref={videoRef} muted playsInline className="hidden" />
      <audio ref={monitorAudioRef} autoPlay playsInline className="hidden" />
      <audio ref={shareAudioRef} autoPlay playsInline className="hidden" />

      {/* Contêiner aspect-ratio dinâmico com object-fit: cover/contain preenchendo toda a área disponível */}
      <div
        ref={stageContainerRef}
        onMouseMove={isFullscreen ? wakeFullscreenHud : undefined}
        onDoubleClick={toggleFullscreen}
        className={
          isFullscreen
            ? 'fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden'
            : 'relative w-full flex-1 min-h-[380px] flex items-center justify-center rounded-xl overflow-hidden bg-black border border-white/[0.08]'
        }
      >
        <div className="relative w-full h-full aspect-video flex items-center justify-center overflow-hidden">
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

        {/* Indicador pulsante na borda durante gravação */}
        {isRecording && (
          <div
            aria-hidden="true"
            data-testid="recording-pulse-border"
            className={`pointer-events-none absolute inset-0 z-10 border-2 border-rose-500 shadow-[inset_0_0_24px_rgba(244,63,94,0.42)] animate-pulse ${
              isFullscreen ? '' : 'rounded-xl'
            }`}
          />
        )}

        {/* Overlay de Performance (CPU / Memória / FPS) em tempo real sobre o vídeo */}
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
              className={`pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-lg backdrop-blur-md border text-[11px] font-mono tabular-nums transition-colors ${frameTone}`}
            >
              <span className="inline-flex items-center gap-1">
                <Cpu className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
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
                <HardDrive className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                <span>RAM {perfMetrics.memoryPercent}%</span>
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span className="text-zinc-300">{perfMetrics.renderFps} fps</span>
              {load.level !== 'normal' && (
                <>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{load.label}</span>
                  </span>
                </>
              )}
            </div>
          );
        })()}

        {/* Controle discreto de volume no canto inferior direito (barra aparece ao passar o mouse) */}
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
              className="w-24 accent-rose-500 cursor-pointer"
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
              Cor: {activePresetMeta ? activePresetMeta.label.split('·')[0].trim() : 'Personalizado'}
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

      <p className="text-[11px] text-zinc-500 shrink-0">
        Monitor: <span className="font-mono text-zinc-300">{nativeDisplay.label} · {effectiveFps}Hz</span> ·{' '}
        <kbd className="font-mono text-zinc-300">O</kbd> alterna sobreposições (desativadas por padrão) ·{' '}
        <kbd className="font-mono text-zinc-300">F</kbd>/<kbd className="font-mono text-zinc-300">F11</kbd> ou duplo clique para Tela Cheia.
      </p>
    </section>
  );
};
