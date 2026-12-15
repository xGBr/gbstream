import React, { useEffect, useState } from 'react';
import {
  Bell,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Heart,
  Layers,
  MessageSquare,
  Monitor,
  MonitorOff,
  MonitorUp,
  Play,
  Radio,
  RotateCcw,
  Settings2,
  Sliders,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AudioOutputDevice,
  CaptureTelemetry,
  ChatAlertConfig,
  DonationGoalConfig,
  FacecamConfig,
  FacecamCorner,
  ScreenShareDisplaySurface,
  ScreenShareState,
  StreamBroadcastConfig,
  StreamEncoder,
  StreamerAlertEvent,
  StreamerAlertType,
  StreamPlatformConfig,
  StreamPlatformId,
  StreamTargetDiagnostic,
  TextOverlay,
} from '../types/studio';
import {
  DEFAULT_CHAT_ALERT_CONFIG,
  DEFAULT_DONATION_GOAL,
  DEFAULT_STREAM_BROADCAST_CONFIG,
} from '../utils/defaultState';
import {
  calculateGoalProgress,
  cycleFacecamCorner,
  FACECAM_CORNER_PRESETS,
  formatBrl,
  formatStreamerAlertText,
  getFacecamCornerLabel,
} from '../utils/studioLogic';
import { StreamBroadcastSection } from './StreamBroadcastSection';
import { FfmpegComponentPanel } from './FfmpegComponentPanel';
import type { FfmpegComponent } from '../hooks/useFfmpegComponent';
import { availableAv1Encoders, isAv1Encoder } from '../utils/ffmpegComponent';
import { measureUploadKbps, recommendBroadcastSettings } from '../utils/uploadTest';

interface StreamerModeViewProps {
  overlays: TextOverlay[];
  overlaysHidden: boolean;
  telemetry: CaptureTelemetry;
  donationGoal: DonationGoalConfig;
  chatAlertConfig: ChatAlertConfig;
  alerts: StreamerAlertEvent[];
  selectedAudioOutputId: string;
  audioOutputs: AudioOutputDevice[];
  onUpdateDonationGoal: (patch: Partial<DonationGoalConfig>) => void;
  onUpdateChatAlertConfig: (patch: Partial<ChatAlertConfig>) => void;
  onTriggerAlert: (event: Omit<StreamerAlertEvent, 'id' | 'createdAtMs'>) => void;
  onReplayAlert: (alert: StreamerAlertEvent) => void;
  onClearAlerts: () => void;
  onToggleOverlaysHidden: () => void;
  onToggleOverlayLayer: (
    layerId: 'ov-donation-goal' | 'ov-chat-alert',
    defaultLayer: TextOverlay
  ) => void;
  onActivateStreamPreset: () => void;
  onNavigateOverlays: () => void;
  streamPlatforms: StreamPlatformConfig[];
  streamBroadcastConfig: StreamBroadcastConfig;
  isStreamingLive: boolean;
  streamDurationSec: number;
  isVerifyingTargets: boolean;
  targetDiagnostics: Partial<Record<StreamPlatformId, StreamTargetDiagnostic>>;
  ffmpegAvailable: boolean | null;
  ffmpeg: FfmpegComponent;
  isTauriEnv: boolean;
  streamStatusMessage: string | null;
  streamError: string | null;
  twitchChatConnected: boolean;
  onUpdatePlatform: (id: StreamPlatformId, patch: Partial<StreamPlatformConfig>) => void;
  onUpdateBroadcastConfig: (patch: Partial<StreamBroadcastConfig>) => void;
  onVerifyTargets: () => void;
  onToggleLiveStream: () => void;
  onToggleTwitchChat: () => void;
  onExportStreamLog: () => Promise<void> | void;
  onCopyStreamLog: () => Promise<boolean>;
  hasCaptureSignal: boolean;
  screenShareState: ScreenShareState;
  onUpdateScreenSharePrefs: (patch: Partial<ScreenShareState>) => void;
  onStartScreenShare: (options?: {
    displaySurface?: ScreenShareDisplaySurface;
    includeAudio?: boolean;
  }) => Promise<boolean>;
  onStopScreenShare: () => void;
  facecamConfig: FacecamConfig;
  facecamStatus: string | null;
  videoDevices: Array<{ deviceId: string; label: string }>;
  onUpdateFacecam: (patch: Partial<FacecamConfig>) => void;
  onNavigateStudio: () => void;
}

type StreamerSubmenuId = 'encoder' | 'goal' | 'alerts';

const ALERT_TYPE_LABELS: Record<StreamerAlertType, string> = {
  donation: 'Doação',
  follow: 'Follow',
  sub: 'Inscrito (Sub)',
  chat: 'Chat Destaque',
};

const GOAL_LAYER_DEFAULT: TextOverlay = {
  id: 'ov-donation-goal',
  label: 'Meta de Doações',
  text: '{{meta}}',
  visible: true,
  xPercent: 4,
  yPercent: 18,
  fontSize: 18,
  fontFamily: 'Plus Jakarta Sans',
  textColor: '#ECFDF5',
  bgColor: '#064E3B',
  bgOpacity: 0.84,
};

const ALERT_LAYER_DEFAULT: TextOverlay = {
  id: 'ov-chat-alert',
  label: 'Último Alerta do Chat',
  text: '{{ultimo_alerta}}',
  visible: true,
  xPercent: 4,
  yPercent: 74,
  fontSize: 18,
  fontFamily: 'Plus Jakarta Sans',
  textColor: '#FFF1F2',
  bgColor: '#881337',
  bgOpacity: 0.86,
};

export const StreamerModeView: React.FC<StreamerModeViewProps> = ({
  overlays,
  overlaysHidden,
  donationGoal,
  chatAlertConfig,
  alerts,
  selectedAudioOutputId,
  audioOutputs,
  onUpdateDonationGoal,
  onUpdateChatAlertConfig,
  onTriggerAlert,
  onReplayAlert,
  onClearAlerts,
  onToggleOverlaysHidden,
  onToggleOverlayLayer,
  onActivateStreamPreset,
  onNavigateOverlays,
  streamPlatforms,
  streamBroadcastConfig,
  isStreamingLive,
  streamDurationSec,
  isVerifyingTargets,
  targetDiagnostics,
  ffmpegAvailable,
  ffmpeg,
  isTauriEnv,
  streamStatusMessage,
  streamError,
  twitchChatConnected,
  onUpdatePlatform,
  onUpdateBroadcastConfig,
  onVerifyTargets,
  onToggleLiveStream,
  onToggleTwitchChat,
  onExportStreamLog,
  onCopyStreamLog,
  hasCaptureSignal,
  screenShareState,
  onUpdateScreenSharePrefs,
  onStartScreenShare,
  onStopScreenShare,
  facecamConfig,
  facecamStatus,
  videoDevices,
  onUpdateFacecam,
  onNavigateStudio,
}) => {
  const [activeModule, setActiveModule] = useState<StreamerSubmenuId | null>(null);
  const [encoderDraft, setEncoderDraft] = useState<StreamBroadcastConfig>(streamBroadcastConfig);
  const [uploadTest, setUploadTest] = useState<
    | { status: 'idle' }
    | { status: 'running'; progress: number }
    | { status: 'done'; kbps: number; rec: ReturnType<typeof recommendBroadcastSettings> }
    | { status: 'error' }
  >({ status: 'idle' });
  const [goalDraft, setGoalDraft] = useState<DonationGoalConfig>(donationGoal);
  const [alertConfigDraft, setAlertConfigDraft] = useState<ChatAlertConfig>(chatAlertConfig);
  const [moduleSavedNotice, setModuleSavedNotice] = useState<string | null>(null);

  const [alertType, setAlertType] = useState<StreamerAlertType>('donation');
  const [author, setAuthor] = useState('Gabriel_Live');
  const [message, setMessage] = useState('Jogando muito!');
  const [amountBrl, setAmountBrl] = useState(20);

  useEffect(() => {
    if (!moduleSavedNotice) return;
    const t = window.setTimeout(() => setModuleSavedNotice(null), 2800);
    return () => window.clearTimeout(t);
  }, [moduleSavedNotice]);

  const openModule = (id: StreamerSubmenuId) => {
    if (activeModule === id) {
      setActiveModule(null);
      return;
    }
    if (id === 'encoder') setEncoderDraft({ ...streamBroadcastConfig });
    if (id === 'goal') setGoalDraft({ ...donationGoal });
    if (id === 'alerts') setAlertConfigDraft({ ...chatAlertConfig });
    setActiveModule(id);
  };

  const saveAndCloseModule = () => {
    if (activeModule === 'encoder') {
      onUpdateBroadcastConfig(encoderDraft);
      setModuleSavedNotice('Configurações de Encoder e Vídeo da Live salvas.');
    } else if (activeModule === 'goal') {
      onUpdateDonationGoal(goalDraft);
      setModuleSavedNotice('Configurações da Meta de Doações salvas.');
    } else if (activeModule === 'alerts') {
      onUpdateChatAlertConfig(alertConfigDraft);
      setModuleSavedNotice('Configurações de Alertas de Chat salvas.');
    }
    setActiveModule(null);
  };

  const progress = calculateGoalProgress(donationGoal);
  const draftProgress = calculateGoalProgress(goalDraft);
  const goalLayer = overlays.find((ov) => ov.id === 'ov-donation-goal');
  const alertLayer = overlays.find((ov) => ov.id === 'ov-chat-alert');
  const goalLayerVisible = Boolean(goalLayer?.visible);
  const alertLayerVisible = Boolean(alertLayer?.visible);

  const outputLabel =
    audioOutputs.find((d) => d.deviceId === selectedAudioOutputId)?.label ??
    'Padrão do Windows';

  const handleSubmitAlert = (e: React.FormEvent) => {
    e.preventDefault();
    onTriggerAlert({
      type: alertType,
      author: author.trim() || 'Espectador',
      message: message.trim() || undefined,
      amountBrl: alertType === 'donation' ? Math.max(1, Number(amountBrl) || 1) : undefined,
    });
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col gap-6">
      {/* Cabeçalho principal */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-sky-400 mb-1">
            <Radio className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Central de Live, Plataformas &amp; Sobreposições</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-100">
            Modo Streamer
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Escolha a plataforma ou recurso que deseja configurar, ajuste no submenu e clique em Salvar e Ocultar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleOverlaysHidden}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              overlaysHidden
                ? 'bg-zinc-900 border-white/[0.1] text-zinc-200 hover:bg-zinc-800'
                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
            }`}
          >
            {overlaysHidden ? (
              <>
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Overlays Ocultas</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Overlays Visíveis</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="activate-stream-mode"
            onClick={onActivateStreamPreset}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ativar Modo Stream</span>
          </button>
        </div>
      </div>

      {/* Resumo rápido de saída de som & Sobreposições */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#10151E] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-zinc-400">Saída de som</p>
            <p className="text-xs font-semibold text-zinc-100 mt-0.5 truncate" title={outputLabel}>
              {outputLabel}
            </p>
          </div>
          <Volume2 className="w-5 h-5 shrink-0 text-emerald-400" aria-hidden="true" />
        </div>

        <div className="rounded-xl bg-[#10151E] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-zinc-400">Camada Meta (&#123;&#123;meta&#125;&#125;)</p>
            <p className="text-xs font-semibold text-zinc-100 mt-0.5 truncate">
              {goalLayerVisible ? 'Sincronizada & Ativa' : 'Pausada na camada'}
            </p>
            <p className="text-[11px] text-zinc-500 truncate mt-0.5">
              {overlaysHidden ? 'Ative Overlays para exibir no vídeo' : 'Exibindo na Captura USB'}
            </p>
          </div>
          <button
            type="button"
            data-testid="sync-goal-overlay-btn"
            onClick={() => onToggleOverlayLayer('ov-donation-goal', GOAL_LAYER_DEFAULT)}
            aria-pressed={goalLayerVisible}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium shrink-0 cursor-pointer transition-colors ${
              goalLayerVisible
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
            }`}
          >
            {goalLayerVisible ? 'Ativa' : 'Ativar'}
          </button>
        </div>

        <div className="rounded-xl bg-[#10151E] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-zinc-400">Camada Alerta (&#123;&#123;ultimo_alerta&#125;&#125;)</p>
            <p className="text-xs font-semibold text-zinc-100 mt-0.5 truncate">
              {alertLayerVisible ? 'Sincronizada & Ativa' : 'Pausada na camada'}
            </p>
            <button
              type="button"
              onClick={onNavigateOverlays}
              className="text-[11px] text-sky-400 hover:text-sky-300 underline mt-0.5 cursor-pointer"
            >
              Editar posição/cores em Sobreposições
            </button>
          </div>
          <button
            type="button"
            data-testid="sync-alert-overlay-btn"
            onClick={() => onToggleOverlayLayer('ov-chat-alert', ALERT_LAYER_DEFAULT)}
            aria-pressed={alertLayerVisible}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium shrink-0 cursor-pointer transition-colors ${
              alertLayerVisible
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
            }`}
          >
            {alertLayerVisible ? 'Ativa' : 'Ativar'}
          </button>
        </div>
      </div>

      {/* Cena da Live: Compartilhar Tela / Janela de Jogo + Webcam nos 4 Cantos */}
      <section
        aria-label="Cena da Live: Compartilhar Tela e Webcam"
        data-testid="streamer-scene-controls"
        className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch"
      >
        {/* Bloco Esquerdo: Compartilhamento de Tela / Janela de Jogo */}
        <div className="rounded-xl bg-[#10151E] border border-white/[0.08] p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                  <MonitorUp className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                  <span>Compartilhar Tela ou Janela de Jogo</span>
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Mostre seu monitor, uma janela específica de jogo ou uma aba do navegador direto na live e na gravação.
                </p>
              </div>
              <span
                data-testid="streamer-screenshare-badge"
                className={`text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
                  screenShareState.active ? 'text-emerald-300 font-semibold' : 'text-zinc-500'
                }`}
              >
                {screenShareState.active ? 'Compartilhando' : 'Inativo'}
              </span>
            </div>

            {/* Seletor de alvo de captura */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400">
                Preferência de captura
              </span>
              <div
                role="group"
                aria-label="Tipo de compartilhamento de tela"
                className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#090C11] border border-white/[0.07]"
              >
                {(
                  [
                    { id: 'window', label: 'Janela de Jogo' },
                    { id: 'monitor', label: 'Tela Inteira' },
                    { id: 'browser', label: 'Aba' },
                  ] as Array<{ id: ScreenShareDisplaySurface; label: string }>
                ).map((opt) => {
                  const selected = screenShareState.displaySurface === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`screenshare-surface-${opt.id}`}
                      aria-pressed={selected}
                      onClick={() =>
                        onUpdateScreenSharePrefs({ displaySurface: opt.id })
                      }
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                        selected
                          ? 'bg-sky-400/15 text-sky-200 border border-sky-400/35'
                          : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="screenshare-audio-checkbox"
                  checked={screenShareState.includeAudio}
                  onChange={(e) =>
                    onUpdateScreenSharePrefs({ includeAudio: e.target.checked })
                  }
                  className="accent-sky-400 rounded cursor-pointer"
                />
                <span>Capturar áudio da janela/tela</span>
              </label>

              <span className="text-[11px] text-zinc-500">
                Fonte principal:{' '}
                <span className="text-zinc-300">
                  {screenShareState.active
                    ? screenShareState.sourceLabel ?? 'Tela Compartilhada'
                    : hasCaptureSignal
                    ? 'Placa de Captura USB'
                    : 'Em espera'}
                </span>
              </span>
            </div>

            {screenShareState.status ? (
              <p
                data-testid="streamer-screenshare-status"
                className={`text-xs px-3 py-2.5 rounded-lg border ${
                  screenShareState.active
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-[#090C11] border-white/[0.08] text-zinc-300'
                }`}
              >
                {screenShareState.status}
              </p>
            ) : (
              <p className="text-xs px-3 py-2.5 rounded-lg bg-[#090C11] border border-white/[0.06] text-zinc-400">
                Ao parar o compartilhamento, o palco retorna automaticamente para a Placa de Captura USB sem perder a conexão.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
            <div className="flex flex-wrap items-center gap-2">
              {!screenShareState.active ? (
                <button
                  type="button"
                  data-testid="streamer-start-screenshare-btn"
                  onClick={() => void onStartScreenShare()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                >
                  <MonitorUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Compartilhar Tela / Janela</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="streamer-switch-screenshare-btn"
                    onClick={() => void onStartScreenShare()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/[0.12] text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Monitor className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    <span>Trocar Janela</span>
                  </button>
                  <button
                    type="button"
                    data-testid="streamer-stop-screenshare-btn"
                    onClick={onStopScreenShare}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MonitorOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Parar</span>
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              data-testid="streamer-open-stage-btn"
              onClick={onNavigateStudio}
              className="text-xs text-sky-400 hover:text-sky-300 underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ver no palco (Captura USB)
            </button>
          </div>
        </div>

        {/* Bloco Direito: Webcam & Preset dos 4 Cantos do Monitor */}
        <div className="rounded-xl bg-[#10151E] border border-white/[0.08] p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                  <Camera className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  <span>Webcam &amp; Posição nos 4 Cantos</span>
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Mostre ou oculte sua webcam e escolha o canto do monitor em 1 clique.
                </p>
              </div>

              <button
                type="button"
                data-testid="streamer-webcam-toggle"
                aria-pressed={facecamConfig.enabled}
                onClick={() => onUpdateFacecam({ enabled: !facecamConfig.enabled })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  facecamConfig.enabled
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-200'
                    : 'bg-zinc-900 hover:bg-zinc-800 border-white/[0.12] text-zinc-200'
                }`}
              >
                {facecamConfig.enabled ? (
                  <>
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Webcam Visível</span>
                  </>
                ) : (
                  <>
                    <CameraOff className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                    <span>Mostrar Webcam</span>
                  </>
                )}
              </button>
            </div>

            {/* Mini-monitor 16:9 clicável para trocar entre os 4 cantos */}
            <div
              data-testid="webcam-corner-monitor"
              className="relative w-full aspect-[16/7] rounded-lg bg-[#070A0F] border border-white/[0.1] p-2.5 grid grid-cols-2 grid-rows-2 gap-2"
            >
              {FACECAM_CORNER_PRESETS.map((preset) => {
                const isSelected = facecamConfig.corner === preset.corner;
                const alignClass =
                  preset.corner === 'top-left'
                    ? 'items-start justify-start'
                    : preset.corner === 'top-right'
                    ? 'items-start justify-end'
                    : preset.corner === 'bottom-left'
                    ? 'items-end justify-start'
                    : 'items-end justify-end';
                return (
                  <button
                    key={preset.corner}
                    type="button"
                    data-testid={`webcam-corner-${preset.corner}`}
                    aria-pressed={isSelected}
                    aria-label={`Posicionar webcam no canto ${preset.label}`}
                    onClick={() => onUpdateFacecam({ corner: preset.corner })}
                    className={`group flex ${alignClass} p-1.5 rounded-md border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      isSelected
                        ? facecamConfig.enabled
                          ? 'bg-amber-400/12 border-amber-400/60'
                          : 'bg-white/[0.04] border-amber-400/35'
                        : 'bg-white/[0.015] border-white/[0.06] hover:border-white/20 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                        isSelected
                          ? facecamConfig.enabled
                            ? 'bg-amber-400 text-slate-950 font-semibold'
                            : 'bg-zinc-800 text-amber-200 border border-amber-400/40'
                          : 'text-zinc-400 group-hover:text-zinc-200'
                      }`}
                    >
                      <Camera className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{preset.shortLabel}</span>
                    </span>
                  </button>
                );
              })}

              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span
                  data-testid="webcam-corner-status-label"
                  className="px-2.5 py-1 rounded bg-[#070A0F]/90 border border-white/[0.08] text-[11px] font-mono text-zinc-300"
                >
                  {facecamConfig.enabled
                    ? `Ativa · ${getFacecamCornerLabel(facecamConfig.corner)}`
                    : `Oculta · Preset: ${getFacecamCornerLabel(facecamConfig.corner)}`}
                </span>
              </div>
            </div>

            {/* Controles rápidos: alternar canto, ocultar, câmera, tamanho e espelho */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="webcam-cycle-corner-btn"
                onClick={() =>
                  onUpdateFacecam({
                    corner: cycleFacecamCorner(facecamConfig.corner as FacecamCorner),
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#090C11] hover:bg-zinc-800 border border-white/[0.08] text-xs text-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 text-amber-400" aria-hidden="true" />
                <span>Trocar Canto</span>
              </button>

              {facecamConfig.enabled && (
                <button
                  type="button"
                  data-testid="webcam-hide-btn"
                  onClick={() => onUpdateFacecam({ enabled: false })}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-xs font-medium text-rose-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <EyeOff className="w-3 h-3" aria-hidden="true" />
                  <span>Ocultar</span>
                </button>
              )}

              <div
                role="group"
                aria-label="Tamanho da webcam"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#090C11] border border-white/[0.08]"
              >
                {(
                  [
                    { label: 'P', size: 16 },
                    { label: 'M', size: 22 },
                    { label: 'G', size: 30 },
                  ] as const
                ).map((sz) => {
                  const active = Math.abs(facecamConfig.sizePercent - sz.size) <= 2;
                  return (
                    <button
                      key={sz.label}
                      type="button"
                      data-testid={`webcam-size-${sz.label.toLowerCase()}`}
                      aria-pressed={active}
                      onClick={() => onUpdateFacecam({ sizePercent: sz.size })}
                      className={`px-2 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-400/20 text-amber-200 font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {sz.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="webcam-mirror-btn"
                aria-pressed={facecamConfig.mirror}
                onClick={() => onUpdateFacecam({ mirror: !facecamConfig.mirror })}
                title="Espelhar imagem da webcam horizontalmente"
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  facecamConfig.mirror
                    ? 'bg-sky-400/15 border-sky-400/35 text-sky-200'
                    : 'bg-[#090C11] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <FlipHorizontal2 className="w-3 h-3" aria-hidden="true" />
                <span>Espelhar</span>
              </button>

              {videoDevices.length > 0 && (
                <select
                  aria-label="Selecionar webcam"
                  data-testid="streamer-webcam-device-select"
                  value={facecamConfig.deviceId}
                  onChange={(e) => onUpdateFacecam({ deviceId: e.target.value })}
                  className="flex-1 min-w-[140px] bg-[#090C11] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 truncate cursor-pointer"
                >
                  <option value="">Webcam padrão do sistema</option>
                  {videoDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.06] text-[11px] text-zinc-400">
            <span className="truncate">
              {facecamStatus ??
                'O preset do canto fica salvo e sincronizado com o painel Tela do Studio.'}
            </span>
          </div>
        </div>
      </section>

      {/* Grupo 1: Seleção de Plataforma + Submenu expansível */}
      <StreamBroadcastSection
        platforms={streamPlatforms}
        broadcastConfig={streamBroadcastConfig}
        isStreamingLive={isStreamingLive}
        streamDurationSec={streamDurationSec}
        isVerifyingTargets={isVerifyingTargets}
        targetDiagnostics={targetDiagnostics}
        ffmpegAvailable={ffmpegAvailable}
        isTauriEnv={isTauriEnv}
        streamStatusMessage={streamStatusMessage}
        streamError={streamError}
        twitchChatConnected={twitchChatConnected}
        onUpdatePlatform={onUpdatePlatform}
        onVerifyTargets={onVerifyTargets}
        onToggleLiveStream={onToggleLiveStream}
        onToggleTwitchChat={onToggleTwitchChat}
        onExportStreamLog={onExportStreamLog}
        onCopyStreamLog={onCopyStreamLog}
      />

      {/* Grupo 2: Opções do Streamer (seletor em cards -> submenu -> Salvar e Ocultar) */}
      <section
        aria-label="Opções do Streamer"
        className="rounded-xl bg-[#10151E] border border-white/[0.08] p-5 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              Recursos &amp; Qualidade da Live
            </h2>
            <p className="text-xs text-zinc-400">
              Clique em um dos blocos abaixo para abrir seu submenu de configuração.
            </p>
          </div>

          {moduleSavedNotice && (
            <div
              data-testid="module-saved-banner"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-200"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>{moduleSavedNotice}</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* Card 1: Qualidade & Encoder */}
          <button
            type="button"
            data-testid="module-card-encoder"
            aria-expanded={activeModule === 'encoder'}
            onClick={() => openModule('encoder')}
            className={`rounded-xl border p-4 flex flex-col gap-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              activeModule === 'encoder'
                ? 'bg-zinc-900 border-sky-400/50'
                : 'bg-[#090C11] border-white/[0.07] hover:border-white/20'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Sliders className="w-4 h-4 text-sky-400" aria-hidden="true" />
                Qualidade &amp; Encoder
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-white/[0.08] text-zinc-300">
                {streamBroadcastConfig.fps}fps
              </span>
            </div>
            <p className="text-xs text-zinc-400 font-mono truncate">
              {streamBroadcastConfig.resolution} · {streamBroadcastConfig.bitrateKbps} kbps
            </p>
            <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1 border-t border-white/[0.05]">
              <span>{streamBroadcastConfig.encoder}</span>
              <span className="inline-flex items-center gap-1 text-zinc-200 font-medium">
                <Settings2 className="w-3 h-3" aria-hidden="true" />
                {activeModule === 'encoder' ? 'Editando' : 'Configurar'}
              </span>
            </div>
          </button>

          {/* Card 2: Meta de Doações */}
          <button
            type="button"
            data-testid="module-card-goal"
            aria-expanded={activeModule === 'goal'}
            onClick={() => openModule('goal')}
            className={`rounded-xl border p-4 flex flex-col gap-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              activeModule === 'goal'
                ? 'bg-zinc-900 border-emerald-500/50'
                : 'bg-[#090C11] border-white/[0.07] hover:border-white/20'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Trophy className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                Meta de Doações
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                  donationGoal.enabled
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                }`}
              >
                {donationGoal.enabled ? progress.percentLabel : 'Pausada'}
              </span>
            </div>
            <p className="text-xs text-zinc-400 truncate">
              {progress.currentLabel} / {progress.targetLabel}
            </p>
            <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1 border-t border-white/[0.05]">
              <span className="truncate">{donationGoal.title || 'Meta da Live'}</span>
              <span className="inline-flex items-center gap-1 text-zinc-200 font-medium shrink-0">
                <Settings2 className="w-3 h-3" aria-hidden="true" />
                {activeModule === 'goal' ? 'Editando' : 'Configurar'}
              </span>
            </div>
          </button>

          {/* Card 3: Alertas de Chat & Live */}
          <button
            type="button"
            data-testid="module-card-alerts"
            aria-expanded={activeModule === 'alerts'}
            onClick={() => openModule('alerts')}
            className={`rounded-xl border p-4 flex flex-col gap-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              activeModule === 'alerts'
                ? 'bg-zinc-900 border-amber-400/50'
                : 'bg-[#090C11] border-white/[0.07] hover:border-white/20'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Bell className="w-4 h-4 text-amber-400" aria-hidden="true" />
                Alertas &amp; Chat
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                  chatAlertConfig.enabled
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                }`}
              >
                {chatAlertConfig.enabled ? 'Ativos' : 'Pausados'}
              </span>
            </div>
            <p className="text-xs text-zinc-400 truncate">
              {alerts.length} alerta(s) no histórico · {chatAlertConfig.durationSec}s na tela
            </p>
            <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1 border-t border-white/[0.05]">
              <span>Banner + Som + Testes</span>
              <span className="inline-flex items-center gap-1 text-zinc-200 font-medium">
                <Settings2 className="w-3 h-3" aria-hidden="true" />
                {activeModule === 'alerts' ? 'Editando' : 'Configurar'}
              </span>
            </div>
          </button>
        </div>

        {/* Submenu aberto para o módulo selecionado */}
        {activeModule === 'encoder' && (
          <div
            data-testid="streamer-submenu-encoder"
            className="rounded-xl bg-[#090C11] border border-white/15 p-5 flex flex-col gap-4 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-zinc-100">
                  Configurar Qualidade &amp; Encoder da Transmissão
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveModule(null)}
                aria-label="Fechar submenu de encoder"
                className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div
              data-testid="upload-test-card"
              className="flex flex-col gap-2 rounded-lg bg-[#090C11] border border-white/[0.06] p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Teste de upload
                </span>
                <button
                  type="button"
                  data-testid="upload-test-run"
                  disabled={isStreamingLive || uploadTest.status === 'running'}
                  onClick={async () => {
                    setUploadTest({ status: 'running', progress: 0 });
                    try {
                      const kbps = await measureUploadKbps((done, total) =>
                        setUploadTest({ status: 'running', progress: done / total })
                      );
                      setUploadTest({ status: 'done', kbps, rec: recommendBroadcastSettings(kbps) });
                    } catch {
                      setUploadTest({ status: 'error' });
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-sky-400/15 border border-sky-400/40 text-[11px] font-semibold text-sky-100 hover:bg-sky-400/25 disabled:opacity-50 cursor-pointer"
                >
                  {uploadTest.status === 'running'
                    ? `Medindo… ${Math.round(uploadTest.progress * 100)}%`
                    : 'Medir meu upload'}
                </button>
              </div>
              {uploadTest.status === 'idle' && (
                <p className="text-[11px] text-zinc-500">
                  Envia alguns MB para um servidor de teste público (Cloudflare) e sugere resolução e bitrate que sua internet sustenta. Pare outros uploads antes de medir.
                </p>
              )}
              {uploadTest.status === 'error' && (
                <p className="text-[11px] text-rose-300">
                  Não foi possível medir (sem internet ou servidor de teste bloqueado).
                </p>
              )}
              {uploadTest.status === 'done' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-zinc-300">
                    Upload medido: <span className="font-mono">{(uploadTest.kbps / 1000).toFixed(1)} Mbps</span> · recomendado:{' '}
                    <span className="font-mono">
                      {uploadTest.rec.label} · {uploadTest.rec.bitrateKbps} kbps
                    </span>
                  </p>
                  <button
                    type="button"
                    data-testid="upload-test-apply"
                    disabled={isStreamingLive}
                    onClick={() =>
                      setEncoderDraft({
                        ...encoderDraft,
                        resolution: uploadTest.rec.resolution,
                        fps: uploadTest.rec.fps,
                        bitrateKbps: uploadTest.rec.bitrateKbps,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                  >
                    Aplicar recomendado
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 rounded-lg bg-[#090C11] border border-white/[0.06] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Presets Recomendados (1 clique · CBR Baixa Latência)
                </span>
                <span className="text-[11px] text-zinc-500">
                  Twitch recomenda 6000–7500 kbps CBR · YouTube aceita até 20000+ kbps
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {(
                  [
                    {
                      id: 'twitch-max',
                      label: 'Twitch Máxima Nitidez',
                      sub: '1080p · 60fps · 7500 kbps',
                      patch: {
                        encoder: 'h264_nvenc' as StreamEncoder,
                        resolution: '1920x1080' as const,
                        fps: 60 as const,
                        bitrateKbps: 7500,
                        audioBitrateKbps: 160 as const,
                      },
                    },
                    {
                      id: 'twitch-std',
                      label: 'Twitch Padrão Estável',
                      sub: '1080p · 60fps · 6000 kbps',
                      patch: {
                        encoder: 'h264_nvenc' as StreamEncoder,
                        resolution: '1920x1080' as const,
                        fps: 60 as const,
                        bitrateKbps: 6000,
                        audioBitrateKbps: 160 as const,
                      },
                    },
                    {
                      id: 'twitch-fps',
                      label: 'Jogos Rápidos / FPS',
                      sub: '720p · 60fps · 6000 kbps',
                      patch: {
                        encoder: 'h264_nvenc' as StreamEncoder,
                        resolution: '1280x720' as const,
                        fps: 60 as const,
                        bitrateKbps: 6000,
                        audioBitrateKbps: 160 as const,
                      },
                    },
                    {
                      id: 'upload-limitado',
                      label: 'Upload Limitado',
                      sub: '720p · 60fps · 3000 kbps',
                      patch: {
                        encoder: 'h264_nvenc' as StreamEncoder,
                        resolution: '1280x720' as const,
                        fps: 60 as const,
                        bitrateKbps: 3000,
                        audioBitrateKbps: 160 as const,
                      },
                    },
                    {
                      id: 'youtube-qhd',
                      label: 'YouTube 1440p60 Pro',
                      sub: '1440p · 60fps · 18000 kbps',
                      patch: {
                        encoder: 'h264_nvenc' as StreamEncoder,
                        resolution: '2560x1440' as const,
                        fps: 60 as const,
                        bitrateKbps: 18000,
                        audioBitrateKbps: 256 as const,
                      },
                    },
                  ] as const
                ).map((preset) => {
                  const isActive =
                    encoderDraft.resolution === preset.patch.resolution &&
                    encoderDraft.fps === preset.patch.fps &&
                    encoderDraft.bitrateKbps === preset.patch.bitrateKbps;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`encoder-preset-${preset.id}`}
                      disabled={isStreamingLive}
                      onClick={() =>
                        setEncoderDraft({
                          ...encoderDraft,
                          ...preset.patch,
                        })
                      }
                      className={`text-left px-3 py-2 rounded-lg border transition-colors disabled:opacity-50 cursor-pointer ${
                        isActive
                          ? 'bg-sky-400/15 border-sky-400/45 text-sky-100'
                          : 'bg-zinc-900/70 border-white/[0.08] text-zinc-200 hover:bg-zinc-800/80'
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{preset.label}</div>
                      <div className="text-[11px] font-mono text-zinc-400 mt-0.5">{preset.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <FfmpegComponentPanel ffmpeg={ffmpeg} isStreamingLive={isStreamingLive} />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Encoder de Vídeo</span>
                <select
                  aria-label="Encoder da transmissão"
                  disabled={isStreamingLive}
                  value={encoderDraft.encoder}
                  onChange={(e) =>
                    setEncoderDraft({ ...encoderDraft, encoder: e.target.value as StreamEncoder })
                  }
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-zinc-100"
                >
                  <option value="h264_nvenc">NVIDIA NVENC (H.264 GPU)</option>
                  <option value="h264_qsv">Intel QuickSync (QSV)</option>
                  <option value="h264_amf">AMD Radeon AMF (H.264)</option>
                  <option value="h264_videotoolbox">Apple VideoToolbox</option>
                  <option value="libx264">CPU x264 (Compatibilidade)</option>
                  {(ffmpeg.av1Encoders.length > 0 || isAv1Encoder(encoderDraft.encoder)) && (
                    <optgroup label="AV1 (testado nesta placa)">
                      {availableAv1Encoders(ffmpeg.av1Encoders).map((e) => (
                        <option key={e.codec} value={e.codec}>
                          {e.label.split(' (')[0]}
                        </option>
                      ))}
                      {isAv1Encoder(encoderDraft.encoder) &&
                        !ffmpeg.av1Encoders.some((e) => e.codec === encoderDraft.encoder) && (
                          <option value={encoderDraft.encoder} disabled>
                            {encoderDraft.encoder} (não detectado nesta placa)
                          </option>
                        )}
                    </optgroup>
                  )}
                </select>
                <span className="text-[10px] leading-snug text-zinc-500">
                  Na transmissão direta (padrão) o navegador escolhe o codificador de GPU sozinho.
                  Esta escolha vale no modo de compatibilidade (FFmpeg) ou ao selecionar CPU x264.
                </span>
                {isAv1Encoder(encoderDraft.encoder) && (
                  <span data-testid="av1-note" className="text-[10px] leading-snug text-amber-300/90">
                    AV1 usa sempre o modo compatibilidade (o FFmpeg recodifica: mais uso da placa e um
                    pouco mais de atraso). Envia por Enhanced RTMP; use só em plataformas que aceitam AV1
                    (o YouTube aceita). Onde não aceitar, a live será recusada.
                  </span>
                )}
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Resolução da Live</span>
                <select
                  aria-label="Resolução da live"
                  disabled={isStreamingLive}
                  value={encoderDraft.resolution}
                  onChange={(e) =>
                    setEncoderDraft({
                      ...encoderDraft,
                      resolution: e.target.value as StreamBroadcastConfig['resolution'],
                    })
                  }
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-zinc-100"
                >
                  <option value="1920x1080">1920×1080 (Full HD)</option>
                  <option value="1280x720">1280×720 (HD)</option>
                  <option value="2560x1440">2560×1440 (QuadHD)</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-400">FPS</span>
                  <select
                    aria-label="FPS da transmissão"
                    disabled={isStreamingLive}
                    value={encoderDraft.fps}
                    onChange={(e) =>
                      setEncoderDraft({
                        ...encoderDraft,
                        fps: Number(e.target.value) as StreamBroadcastConfig['fps'],
                      })
                    }
                    className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2 py-2 text-xs text-zinc-100"
                  >
                    <option value={60}>60 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={120}>120 fps</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-400">Áudio AAC</span>
                  <select
                    aria-label="Bitrate de áudio AAC"
                    disabled={isStreamingLive}
                    value={encoderDraft.audioBitrateKbps}
                    onChange={(e) =>
                      setEncoderDraft({
                        ...encoderDraft,
                        audioBitrateKbps: Number(
                          e.target.value
                        ) as StreamBroadcastConfig['audioBitrateKbps'],
                      })
                    }
                    className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2 py-2 text-xs text-zinc-100"
                  >
                    <option value={160}>160 kbps</option>
                    <option value={256}>256 kbps</option>
                    <option value={320}>320 kbps</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">
                  Bitrate Vídeo ({encoderDraft.bitrateKbps} kbps)
                </span>
                <input
                  type="number"
                  aria-label="Bitrate de vídeo em kbps"
                  disabled={isStreamingLive}
                  min={1500}
                  max={50000}
                  step={500}
                  value={encoderDraft.bitrateKbps}
                  onChange={(e) =>
                    setEncoderDraft({
                      ...encoderDraft,
                      bitrateKbps: Math.max(1500, Math.min(50000, Number(e.target.value) || 6000)),
                    })
                  }
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs text-zinc-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={encoderDraft.includeOverlays}
                  onChange={(e) =>
                    setEncoderDraft({ ...encoderDraft, includeOverlays: e.target.checked })
                  }
                  className="accent-sky-400 rounded cursor-pointer"
                />
                <span>Enviar Overlays na Live</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isStreamingLive}
                  checked={encoderDraft.recordBackup}
                  onChange={(e) =>
                    setEncoderDraft({ ...encoderDraft, recordBackup: e.target.checked })
                  }
                  className="accent-sky-400 rounded cursor-pointer"
                />
                <span>Gravar cópia local junto</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                data-testid="reset-encoder-draft-btn"
                disabled={isStreamingLive}
                onClick={() => setEncoderDraft({ ...DEFAULT_STREAM_BROADCAST_CONFIG })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-45 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Redefinir Padrão</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="cancel-module-submenu"
                  onClick={() => setActiveModule(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white cursor-pointer"
                >
                  Ocultar
                </button>
                <button
                  type="button"
                  data-testid="save-module-submenu"
                  onClick={saveAndCloseModule}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salvar e Ocultar</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeModule === 'goal' && (
          <div
            data-testid="streamer-submenu-goal"
            className="rounded-xl bg-[#090C11] border border-white/15 p-5 flex flex-col gap-4 shadow-xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-zinc-100">
                  Configurar Meta de Doações
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-pressed={goalDraft.enabled}
                  onClick={() => setGoalDraft({ ...goalDraft, enabled: !goalDraft.enabled })}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                    goalDraft.enabled
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                  }`}
                >
                  {goalDraft.enabled ? 'Meta Ativa' : 'Meta Pausada'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModule(null)}
                  aria-label="Fechar submenu de meta"
                  className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="rounded-lg bg-[#10151E] border border-white/[0.06] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-zinc-200 truncate">
                  {goalDraft.title || 'Meta de Doações'}
                </span>
                <span
                  data-testid="goal-percent-label"
                  className="font-mono tabular-nums text-emerald-300 font-semibold shrink-0"
                >
                  {draftProgress.percentLabel}
                </span>
              </div>
              <progress
                aria-label="Progresso da meta de doações"
                value={draftProgress.percent}
                max={100}
                className="w-full h-2.5 rounded-full overflow-hidden accent-emerald-500 [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:bg-emerald-500 [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-emerald-500"
              />
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400">
                <span data-testid="goal-current-label">{draftProgress.currentLabel}</span>
                <span>Objetivo: {draftProgress.targetLabel}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <label className="md:col-span-2 flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Título da Meta (vai para &#123;&#123;meta&#125;&#125;)</span>
                <input
                  type="text"
                  aria-label="Título da meta de doações"
                  value={goalDraft.title}
                  onChange={(e) => setGoalDraft({ ...goalDraft, title: e.target.value })}
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Arrecadado (R$)</span>
                <input
                  type="number"
                  aria-label="Valor arrecadado da meta"
                  min={0}
                  step={5}
                  value={goalDraft.currentBrl}
                  onChange={(e) =>
                    setGoalDraft({
                      ...goalDraft,
                      currentBrl: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">Objetivo (R$)</span>
                <input
                  type="number"
                  aria-label="Valor objetivo da meta"
                  min={1}
                  step={10}
                  value={goalDraft.targetBrl}
                  onChange={(e) =>
                    setGoalDraft({
                      ...goalDraft,
                      targetBrl: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {[10, 25, 50].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() =>
                      setGoalDraft({ ...goalDraft, currentBrl: goalDraft.currentBrl + val })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs font-mono text-emerald-300 hover:bg-zinc-800 cursor-pointer"
                  >
                    +R$ {val}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setGoalDraft({ ...goalDraft, currentBrl: 0 })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Zerar</span>
                </button>
              </div>

              <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                <Layers className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                Token: <code className="text-emerald-300 font-mono">{'{{meta}}'}</code>
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                data-testid="reset-goal-draft-btn"
                onClick={() => setGoalDraft({ ...DEFAULT_DONATION_GOAL })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Redefinir Meta</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="cancel-module-submenu"
                  onClick={() => setActiveModule(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white cursor-pointer"
                >
                  Ocultar
                </button>
                <button
                  type="button"
                  data-testid="save-module-submenu"
                  onClick={saveAndCloseModule}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salvar e Ocultar</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeModule === 'alerts' && (
          <div
            data-testid="streamer-submenu-alerts"
            className="rounded-xl bg-[#090C11] border border-white/15 p-5 flex flex-col gap-4 shadow-xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-zinc-100">
                  Configurar Alertas de Chat &amp; Live
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={alertConfigDraft.enabled}
                  onClick={() =>
                    setAlertConfigDraft({ ...alertConfigDraft, enabled: !alertConfigDraft.enabled })
                  }
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                    alertConfigDraft.enabled
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                  }`}
                >
                  {alertConfigDraft.enabled ? 'Alertas Ativos' : 'Alertas Pausados'}
                </button>
                <button
                  type="button"
                  aria-pressed={alertConfigDraft.showInCanvas}
                  onClick={() =>
                    setAlertConfigDraft({
                      ...alertConfigDraft,
                      showInCanvas: !alertConfigDraft.showInCanvas,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                    alertConfigDraft.showInCanvas
                      ? 'bg-sky-500/15 border-sky-400/35 text-sky-300'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                  }`}
                >
                  Banner no Canvas
                </button>
                <button
                  type="button"
                  aria-pressed={alertConfigDraft.soundAlert}
                  onClick={() =>
                    setAlertConfigDraft({
                      ...alertConfigDraft,
                      soundAlert: !alertConfigDraft.soundAlert,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                    alertConfigDraft.soundAlert
                      ? 'bg-zinc-800 border-white/20 text-zinc-100'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                  }`}
                >
                  Som de Alerta
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModule(null)}
                  aria-label="Fechar submenu de alertas"
                  className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">
                  Duração do Banner ({alertConfigDraft.durationSec}s)
                </span>
                <input
                  type="range"
                  aria-label="Duração do banner de alerta em segundos"
                  min={2}
                  max={12}
                  value={alertConfigDraft.durationSec}
                  onChange={(e) =>
                    setAlertConfigDraft({
                      ...alertConfigDraft,
                      durationSec: Number(e.target.value),
                    })
                  }
                  className="accent-sky-400 cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-zinc-400">
                  Doação mínima p/ alerta ({formatBrl(alertConfigDraft.minDonationBrl)})
                </span>
                <input
                  type="range"
                  aria-label="Valor mínimo de doação para alerta"
                  min={1}
                  max={50}
                  value={alertConfigDraft.minDonationBrl}
                  onChange={(e) =>
                    setAlertConfigDraft({
                      ...alertConfigDraft,
                      minDonationBrl: Number(e.target.value),
                    })
                  }
                  className="accent-sky-400 cursor-pointer"
                />
              </label>
            </div>

            <form
              onSubmit={handleSubmitAlert}
              className="rounded-lg bg-[#10151E] border border-white/[0.06] p-3.5 space-y-3"
            >
              <span className="text-xs font-medium text-zinc-200 block">
                Disparar / Testar Alerta (atualiza {'{{ultimo_alerta}}'} e Meta)
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  aria-label="Tipo do alerta"
                  value={alertType}
                  onChange={(e) => setAlertType(e.target.value as StreamerAlertType)}
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-zinc-100"
                >
                  {Object.entries(ALERT_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  aria-label="Nome do espectador"
                  placeholder="Nome no chat"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-zinc-100"
                />

                {alertType === 'donation' ? (
                  <input
                    type="number"
                    aria-label="Valor da doação em reais"
                    min={1}
                    value={amountBrl}
                    onChange={(e) => setAmountBrl(Number(e.target.value))}
                    className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs font-mono text-zinc-100"
                  />
                ) : (
                  <div className="flex items-center text-[11px] text-zinc-500 px-2">
                    Sem valor monetário
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  aria-label="Mensagem do alerta ou chat"
                  placeholder="Mensagem exibida no alerta / sobreposição..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="flex-1 min-w-[200px] bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100"
                />
                <button
                  type="submit"
                  data-testid="send-custom-alert"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span>Disparar Alerta</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] text-zinc-500">Testes rápidos:</span>
                <button
                  type="button"
                  data-testid="quick-test-follow"
                  onClick={() =>
                    onTriggerAlert({ type: 'follow', author: 'LucasGamer' })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                >
                  <Heart className="w-3 h-3 text-rose-400" aria-hidden="true" />
                  <span>Testar Follow</span>
                </button>
                <button
                  type="button"
                  data-testid="quick-test-donation"
                  onClick={() =>
                    onTriggerAlert({
                      type: 'donation',
                      author: 'Mariana_BR',
                      amountBrl: 20,
                      message: 'Salve para a live!',
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-emerald-300 hover:bg-zinc-800 cursor-pointer"
                >
                  <Trophy className="w-3 h-3" aria-hidden="true" />
                  <span>Testar Doação R$ 20</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onTriggerAlert({
                      type: 'chat',
                      author: 'Pedro99',
                      message: 'Que qualidade absurda nessa captura!',
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                >
                  <MessageSquare className="w-3 h-3 text-sky-400" aria-hidden="true" />
                  <span>Testar Chat</span>
                </button>
              </div>
            </form>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-zinc-300">
                  Histórico de Alertas ({alerts.length})
                </h4>
                {alerts.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearAlerts}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    <span>Limpar histórico</span>
                  </button>
                )}
              </div>

              {alerts.length === 0 ? (
                <p className="text-xs text-zinc-500 py-3 text-center rounded-lg bg-[#10151E] border border-white/[0.05]">
                  Nenhum alerta disparado ainda.
                </p>
              ) : (
                <div
                  data-testid="streamer-alerts-list"
                  className="max-h-44 overflow-y-auto space-y-1.5 pr-1"
                >
                  {alerts.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-[#10151E] border border-white/[0.06] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span
                          className={`inline-block text-[10px] font-mono uppercase px-1.5 py-0.5 rounded mr-2 ${
                            item.type === 'donation'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : item.type === 'sub'
                              ? 'bg-amber-500/15 text-amber-300'
                              : item.type === 'chat'
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {ALERT_TYPE_LABELS[item.type]}
                        </span>
                        <span className="text-zinc-200">{formatStreamerAlertText(item)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onReplayAlert(item)}
                        className="px-2 py-1 rounded bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                      >
                        Re-exibir
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                data-testid="reset-alerts-draft-btn"
                onClick={() => setAlertConfigDraft({ ...DEFAULT_CHAT_ALERT_CONFIG })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Redefinir Padrão</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="cancel-module-submenu"
                  onClick={() => setActiveModule(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white cursor-pointer"
                >
                  Ocultar
                </button>
                <button
                  type="button"
                  data-testid="save-module-submenu"
                  onClick={saveAndCloseModule}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salvar e Ocultar</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
