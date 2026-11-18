import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioMixerBar } from './components/AudioMixerBar';
import { OverlaysView } from './components/OverlaysView';
import { PreviewCanvas } from './components/PreviewCanvas';
import { RecordingView } from './components/RecordingView';
import { RustTauriView } from './components/RustTauriView';
import { StreamerModeView } from './components/StreamerModeView';
import { TopBar } from './components/TopBar';
import type {
  AudioInputDevice,
  AudioOutputDevice,
  CaptureProfile,
  CaptureTelemetry,
  ChatAlertConfig,
  DonationGoalConfig,
  ImageAdjustmentConfig,
  NavTab,
  RecordingConfig,
  RecordingSession,
  ShareAudioConfig,
  StreamerAlertEvent,
  StreamerAlertType,
  TextOverlay,
  VideoFitMode,
} from './types/studio';
import {
  DEFAULT_CAPTURE_PROFILE,
  DEFAULT_CHAT_ALERT_CONFIG,
  DEFAULT_DONATION_GOAL,
  DEFAULT_IMAGE_CONFIG,
  DEFAULT_OVERLAYS,
  DEFAULT_RECORDING_CONFIG,
  DEFAULT_STREAMER_ALERTS,
} from './utils/defaultState';
import {
  buildRecordingFileName,
  calculateGoalProgress,
  detectHdrCompatibility,
  estimateRecordingSizeMb,
  formatStreamerAlertText,
  isElgatoAudioDevice,
  isVirtualAudioCableDevice,
  pickPreferredVirtualOutput,
  snapRefreshRateHz,
  upsertStreamerOverlayLayer,
  validateRecordingConfig,
} from './utils/studioLogic';

const STORAGE_KEYS = {
  overlays: 'pulsecast.overlays.v2',
  captureProfile: 'pulsecast.captureProfile.v1',
  recording: 'pulsecast.recording.v2',
  fitMode: 'pulsecast.fitMode.v2',
  audioOutput: 'pulsecast.audioOutput.v1',
  audioInput: 'pulsecast.audioInput.v1',
  hdrEnabled: 'pulsecast.hdrEnabled.v1',
  imageConfig: 'pulsecast.imageConfig.v1',
  shareConfig: 'pulsecast.shareConfig.v1',
  donationGoal: 'pulsecast.donationGoal.v1',
  chatAlertConfig: 'pulsecast.chatAlertConfig.v1',
  streamerAlerts: 'pulsecast.streamerAlerts.v1',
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

  // Gravação Local
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDurationSec, setRecordingDurationSec] = useState(0);
  const [recordingSessions, setRecordingSessions] = useState<RecordingSession[]>([]);
  const [hasDirectoryHandle, setHasDirectoryHandle] = useState(false);
  const directoryHandleRef = useRef<FileSystemDirectoryHandle | null>(null);

  // Mixer de Áudio, Entradas USB (HD60 S+) & Saídas disponíveis
  const [hdmiGain, setHdmiGain] = useState(90);
  const [hdmiMuted, setHdmiMuted] = useState(false);
  const [hdmiMonitor, setHdmiMonitor] = useState(true);
  const [audioInputs, setAudioInputs] = useState<AudioInputDevice[]>([]);
  const [selectedAudioInputId, setSelectedAudioInputId] = useState<string>(() =>
    loadSaved<string>(STORAGE_KEYS.audioInput, '')
  );
  const [audioInputStatus, setAudioInputStatus] = useState<string | null>(null);
  const [audioOutputs, setAudioOutputs] = useState<AudioOutputDevice[]>([
    { deviceId: 'default', label: 'Padrão do Sistema', source: 'browser' },
  ]);
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState<string>(() =>
    loadSaved<string>(STORAGE_KEYS.audioOutput, 'default')
  );
  const [audioOutputStatus, setAudioOutputStatus] = useState<string | null>(null);
  const [isScanningOutputs, setIsScanningOutputs] = useState(false);
  const [shareConfig, setShareConfig] = useState<ShareAudioConfig>(() => {
    const saved = loadSaved<Partial<ShareAudioConfig>>(STORAGE_KEYS.shareConfig, {});
    return {
      enabled: Boolean(saved.enabled),
      mode: saved.mode === 'teamspeak' ? 'teamspeak' : 'stream',
      outputId: saved.outputId ?? '',
      gain: typeof saved.gain === 'number' ? saved.gain : 85,
    };
  });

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

  // Overlays desativados por padrão, Taxa de Quadros do Monitor e HDR
  const [overlaysHidden, setOverlaysHidden] = useState(true);
  const [monitorFps, setMonitorFps] = useState(60);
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

  // Mede a taxa de atualização real do monitor (60 / 120 / 144 / 165Hz) via rAF
  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let startTs = 0;
    const sample = (ts: number) => {
      if (startTs === 0) {
        startTs = ts;
      } else {
        frames += 1;
      }
      if (frames < 24) {
        rafId = requestAnimationFrame(sample);
      } else {
        const elapsedSec = (ts - startTs) / 1000;
        if (elapsedSec > 0.05) {
          setMonitorFps(snapRefreshRateHz(frames / elapsedSec));
        }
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

  // Contador discreto de tempo da sessão
  useEffect(() => {
    const timer = window.setInterval(() => {
      setSessionSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.overlays, JSON.stringify(overlays));
    } catch {
      // Ignora erro de quota
    }
  }, [overlays]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.captureProfile,
        JSON.stringify(captureProfile)
      );
    } catch {
      // Ignora erro de quota
    }
  }, [captureProfile]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.recording,
        JSON.stringify(recordingConfig)
      );
    } catch {
      // Ignora erro de quota
    }
  }, [recordingConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.fitMode, JSON.stringify(fitMode));
    } catch {
      // Ignora erro de quota
    }
  }, [fitMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.audioOutput,
        JSON.stringify(selectedAudioOutputId)
      );
    } catch {
      // Ignora erro de quota
    }
  }, [selectedAudioOutputId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.audioInput,
        JSON.stringify(selectedAudioInputId)
      );
    } catch {
      // Ignora erro de quota
    }
  }, [selectedAudioInputId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.hdrEnabled, JSON.stringify(hdrEnabled));
    } catch {
      // Ignora erro de quota
    }
  }, [hdrEnabled]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.imageConfig,
        JSON.stringify(imageConfig)
      );
    } catch {
      // Ignora erro de quota
    }
  }, [imageConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.shareConfig,
        JSON.stringify(shareConfig)
      );
    } catch {
      // Ignora erro de quota
    }
  }, [shareConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.donationGoal,
        JSON.stringify(donationGoal)
      );
    } catch {
      // Ignora erro de quota
    }
  }, [donationGoal]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.chatAlertConfig,
        JSON.stringify(chatAlertConfig)
      );
    } catch {
      // Ignora erro de quota
    }
  }, [chatAlertConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.streamerAlerts,
        JSON.stringify(streamerAlerts)
      );
    } catch {
      // Ignora erro de quota
    }
  }, [streamerAlerts]);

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
            audio_output_devices?: Array<{
              name: string;
              is_default: boolean;
              sample_rate_hz: number;
            }>;
          }>('list_capture_devices');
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
          if (prev && collectedInputs.some((d) => d.deviceId === prev)) return prev;
          return (elgatoInput ?? collectedInputs[0]).deviceId;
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
          : collectedOutputs[0].deviceId
      );
      const preferredVirtual = pickPreferredVirtualOutput(collectedOutputs);
      setShareConfig((prev) => {
        if (prev.outputId && collectedOutputs.some((d) => d.deviceId === prev.outputId)) {
          return prev;
        }
        return {
          ...prev,
          outputId: preferredVirtual?.deviceId ?? collectedOutputs[0].deviceId,
        };
      });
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

  const effectiveFps = captureProfile.fps === 'auto' ? monitorFps : captureProfile.fps;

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
      goalSummary: goalProgress.summary,
      goalPercent: goalProgress.percentLabel,
      goalCurrentBrl: goalProgress.currentLabel,
      goalTargetBrl: goalProgress.targetLabel,
      latestAlertText,
    }),
    [sessionSec, effectiveFps, recordingConfig.bitrateKbps, goalProgress, latestAlertText]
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
        if (
          shareConfig.enabled &&
          shareConfig.mode === 'stream' &&
          shareConfig.outputId &&
          shareConfig.outputId !== selectedAudioOutputId
        ) {
          playAlertChime(shareConfig.outputId);
        }
      }
    },
    [
      chatAlertConfig,
      playAlertChime,
      selectedAudioOutputId,
      shareConfig.enabled,
      shareConfig.mode,
      shareConfig.outputId,
    ]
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
    setShareConfig((prev) => ({
      ...prev,
      enabled: true,
      mode: 'stream',
      gain: prev.gain < 70 ? 85 : prev.gain,
    }));
  }, []);

  const finalizeRecordingSession = useCallback(
    (blob?: Blob) => {
      const duration = Math.max(1, recordingDurationSec);
      const fileName = buildRecordingFileName(
        recordingConfig.filenamePattern,
        recordingConfig.format
      );

      let downloadUrl: string | undefined;
      if (blob) {
        downloadUrl = URL.createObjectURL(blob);
        if (directoryHandleRef.current) {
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

      const session: RecordingSession = {
        id: `rec-${Date.now()}`,
        fileName,
        outputDir: recordingConfig.outputDir,
        format: recordingConfig.format,
        durationSec: duration,
        estimatedSizeMb: estimateRecordingSizeMb(recordingConfig.bitrateKbps, duration),
        createdAtMs: Date.now(),
        downloadUrl,
      };

      setRecordingSessions((prev) => [session, ...prev]);
      setRecordingDurationSec(0);
    },
    [
      recordingDurationSec,
      recordingConfig.bitrateKbps,
      recordingConfig.filenamePattern,
      recordingConfig.format,
      recordingConfig.outputDir,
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

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#0B0D10] text-zinc-100 ${
        activeTab === 'studio' ? 'lg:h-screen lg:overflow-hidden' : ''
      }`}
    >
      <TopBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setAppError(null);
          setActiveTab(tab);
        }}
        isRecording={isRecording}
        recordingDurationSec={recordingDurationSec}
        recordingFormat={recordingConfig.format}
        onToggleRecording={handleToggleRecording}
      />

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
        {activeTab === 'studio' && (
          <div className="w-full flex-1 min-h-0 px-4 py-3 flex flex-col gap-3">
            <PreviewCanvas
              overlays={overlays}
              telemetry={telemetry}
              captureProfile={captureProfile}
              effectiveFps={effectiveFps}
              isRecording={isRecording}
              recordingConfig={recordingConfig}
              fitMode={fitMode}
              hdmiGain={hdmiGain}
              hdmiMuted={hdmiMuted}
              hdmiMonitor={hdmiMonitor}
              audioDelayMs={captureProfile.audioDelayMs}
              selectedAudioInputId={selectedAudioInputId}
              audioOutputId={selectedAudioOutputId}
              shareEnabled={shareConfig.enabled}
              shareOutputId={shareConfig.outputId}
              shareGain={shareConfig.gain}
              overlaysHidden={overlaysHidden}
              hdrEnabled={hdrEnabled}
              hdrSupport={hdrSupport}
              imageConfig={imageConfig}
              activeBannerAlert={activeBannerAlert}
              onChangeFitMode={setFitMode}
              onChangeImageConfig={setImageConfig}
              onChangeHdmiGain={setHdmiGain}
              onToggleHdmiMute={() => setHdmiMuted((v) => !v)}
              onToggleOverlaysHidden={handleToggleOverlays}
              onHideSingleOverlay={handleHideSingleOverlay}
              onToggleHdr={() => {
                if (hdrSupport.supported) setHdrEnabled((v) => !v);
              }}
              onMoveOverlay={handleMoveOverlay}
              onToggleRecording={handleToggleRecording}
              onRecordingBlob={finalizeRecordingSession}
              onAudioCaptureStatus={setAudioInputStatus}
            />

            <AudioMixerBar
              hdmiGain={hdmiGain}
              hdmiMuted={hdmiMuted}
              hdmiMonitor={hdmiMonitor}
              audioDelayMs={captureProfile.audioDelayMs}
              audioInputs={audioInputs}
              selectedAudioInputId={selectedAudioInputId}
              audioInputStatus={audioInputStatus}
              audioOutputs={audioOutputs}
              selectedAudioOutputId={selectedAudioOutputId}
              audioOutputStatus={audioOutputStatus}
              isScanningOutputs={isScanningOutputs}
              shareConfig={shareConfig}
              onChangeHdmiGain={setHdmiGain}
              onToggleHdmiMute={() => setHdmiMuted((v) => !v)}
              onToggleHdmiMonitor={() => setHdmiMonitor((v) => !v)}
              onChangeAudioDelay={(ms) =>
                setCaptureProfile((prev) => ({ ...prev, audioDelayMs: ms }))
              }
              onSelectAudioInput={setSelectedAudioInputId}
              onSelectAudioOutput={setSelectedAudioOutputId}
              onVerifyAudioOutputs={() => scanAudioDevices(true)}
              onToggleShareEnabled={() =>
                setShareConfig((prev) => ({ ...prev, enabled: !prev.enabled }))
              }
              onChangeShareMode={(mode) =>
                setShareConfig((prev) => ({
                  ...prev,
                  mode,
                  gain: mode === 'stream' && prev.gain < 70 ? 85 : prev.gain,
                }))
              }
              onSelectShareOutput={(outputId) =>
                setShareConfig((prev) => ({ ...prev, outputId }))
              }
              onChangeShareGain={(gain) =>
                setShareConfig((prev) => ({ ...prev, gain }))
              }
            />
          </div>
        )}

        {activeTab === 'streamer' && (
          <StreamerModeView
            overlays={overlays}
            overlaysHidden={overlaysHidden}
            telemetry={telemetry}
            donationGoal={donationGoal}
            chatAlertConfig={chatAlertConfig}
            alerts={streamerAlerts}
            shareConfig={shareConfig}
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
          />
        )}

        {activeTab === 'recording' && (
          <RecordingView
            config={recordingConfig}
            captureProfile={captureProfile}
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
            onDirectoryHandleSelected={(handle, dirName) => {
              directoryHandleRef.current = handle;
              setHasDirectoryHandle(true);
              setRecordingConfig((prev) => ({ ...prev, outputDir: dirName }));
            }}
            onToggleRecording={handleToggleRecording}
            onDeleteSession={(id) =>
              setRecordingSessions((prev) => prev.filter((s) => s.id !== id))
            }
          />
        )}

        {activeTab === 'tauri' && <RustTauriView />}
      </main>
    </div>
  );
}
