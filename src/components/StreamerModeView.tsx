import React, { useState } from 'react';
import {
  Bell,
  Eye,
  EyeOff,
  Heart,
  Layers,
  MessageSquare,
  Play,
  Radio,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
} from 'lucide-react';
import type {
  AudioOutputDevice,
  CaptureTelemetry,
  ChatAlertConfig,
  DonationGoalConfig,
  ShareAudioConfig,
  StreamBroadcastConfig,
  StreamerAlertEvent,
  StreamerAlertType,
  StreamPlatformConfig,
  StreamPlatformId,
  StreamTargetDiagnostic,
  TextOverlay,
} from '../types/studio';
import {
  calculateGoalProgress,
  formatBrl,
  formatStreamerAlertText,
} from '../utils/studioLogic';
import { StreamBroadcastSection } from './StreamBroadcastSection';

interface StreamerModeViewProps {
  overlays: TextOverlay[];
  overlaysHidden: boolean;
  telemetry: CaptureTelemetry;
  donationGoal: DonationGoalConfig;
  chatAlertConfig: ChatAlertConfig;
  alerts: StreamerAlertEvent[];
  shareConfig: ShareAudioConfig;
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
  isTauriEnv: boolean;
  streamStatusMessage: string | null;
  streamError: string | null;
  twitchChatConnected: boolean;
  onUpdatePlatform: (id: StreamPlatformId, patch: Partial<StreamPlatformConfig>) => void;
  onUpdateBroadcastConfig: (patch: Partial<StreamBroadcastConfig>) => void;
  onVerifyTargets: () => void;
  onToggleLiveStream: () => void;
  onToggleTwitchChat: () => void;
}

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
  shareConfig,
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
  isTauriEnv,
  streamStatusMessage,
  streamError,
  twitchChatConnected,
  onUpdatePlatform,
  onUpdateBroadcastConfig,
  onVerifyTargets,
  onToggleLiveStream,
  onToggleTwitchChat,
}) => {
  const [alertType, setAlertType] = useState<StreamerAlertType>('donation');
  const [author, setAuthor] = useState('Gabriel_Live');
  const [message, setMessage] = useState('Jogando muito!');
  const [amountBrl, setAmountBrl] = useState(20);

  const progress = calculateGoalProgress(donationGoal);
  const goalLayer = overlays.find((ov) => ov.id === 'ov-donation-goal');
  const alertLayer = overlays.find((ov) => ov.id === 'ov-chat-alert');
  const goalLayerVisible = Boolean(goalLayer?.visible);
  const alertLayerVisible = Boolean(alertLayer?.visible);

  const shareOutputLabel =
    audioOutputs.find((d) => d.deviceId === shareConfig.outputId)?.label ??
    'Padrão do Sistema';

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
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-rose-400 mb-1">
            <Radio className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Integração com Sobreposições &amp; Saída 2</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-100">
            Modo Streamer
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Gerencie alertas de chat, metas de doações sincronizadas com as camadas de sobreposição e o canal de áudio limpo para live.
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
                <span>Overlays Ocultas (Mostrar)</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Overlays Visíveis na Tela</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="activate-stream-mode"
            onClick={onActivateStreamPreset}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ativar Modo Stream (Overlays + Saída 2)</span>
          </button>
        </div>
      </div>

      {/* Resumo de integração rápida com Saída 2 e Sobreposições */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#12151B] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-zinc-400">Saída 2 de Áudio</p>
            <p className="text-xs font-semibold text-zinc-100 mt-0.5 truncate">
              {shareConfig.enabled
                ? `${shareConfig.mode === 'stream' ? 'Stream' : 'TS/Call'} · ${shareConfig.gain}%`
                : 'Desativada'}
            </p>
            <p className="text-[11px] text-zinc-500 truncate mt-0.5" title={shareOutputLabel}>
              {shareOutputLabel}
            </p>
          </div>
          <Volume2
            className={`w-5 h-5 shrink-0 ${
              shareConfig.enabled ? 'text-emerald-400' : 'text-zinc-600'
            }`}
            aria-hidden="true"
          />
        </div>

        <div className="rounded-xl bg-[#12151B] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-zinc-400">Camada Meta nas Sobreposições</p>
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

        <div className="rounded-xl bg-[#12151B] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-zinc-400">Camada Último Alerta</p>
            <p className="text-xs font-semibold text-zinc-100 mt-0.5 truncate">
              {alertLayerVisible ? 'Sincronizada & Ativa' : 'Pausada na camada'}
            </p>
            <button
              type="button"
              onClick={onNavigateOverlays}
              className="text-[11px] text-rose-400 hover:text-rose-300 underline mt-0.5 cursor-pointer"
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

      {/* Destinos & Credenciais de Transmissão: Twitch, YouTube, Kick e TikTok */}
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
        onUpdateBroadcastConfig={onUpdateBroadcastConfig}
        onVerifyTargets={onVerifyTargets}
        onToggleLiveStream={onToggleLiveStream}
        onToggleTwitchChat={onToggleTwitchChat}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Coluna Esquerda: Metas de Doações */}
        <section
          aria-label="Gerenciar Metas de Doações"
          className="lg:col-span-5 rounded-xl bg-[#12151B] border border-white/[0.08] p-5 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-zinc-100">Meta de Doações</h2>
            </div>
            <button
              type="button"
              aria-pressed={donationGoal.enabled}
              onClick={() => onUpdateDonationGoal({ enabled: !donationGoal.enabled })}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                donationGoal.enabled
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
              }`}
            >
              {donationGoal.enabled ? 'Meta Ativa' : 'Meta Pausada'}
            </button>
          </div>

          <div className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-zinc-200 truncate">
                {donationGoal.title || 'Meta de Doações'}
              </span>
              <span
                data-testid="goal-percent-label"
                className="font-mono tabular-nums text-emerald-300 font-semibold shrink-0"
              >
                {progress.percentLabel}
              </span>
            </div>
            <progress
              aria-label="Progresso da meta de doações"
              value={progress.percent}
              max={100}
              className="w-full h-2.5 rounded-full overflow-hidden accent-emerald-500 [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:bg-emerald-500 [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-emerald-500"
            />
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400">
              <span data-testid="goal-current-label">{progress.currentLabel}</span>
              <span>Objetivo: {progress.targetLabel}</span>
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs text-zinc-400">Título da Meta (vai para {'{{meta}}'})</span>
            <input
              type="text"
              aria-label="Título da meta de doações"
              value={donationGoal.title}
              onChange={(e) => onUpdateDonationGoal({ title: e.target.value })}
              className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-zinc-400">Arrecadado (R$)</span>
              <input
                type="number"
                aria-label="Valor arrecadado da meta"
                min={0}
                step={5}
                value={donationGoal.currentBrl}
                onChange={(e) =>
                  onUpdateDonationGoal({ currentBrl: Math.max(0, Number(e.target.value) || 0) })
                }
                className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-zinc-400">Objetivo (R$)</span>
              <input
                type="number"
                aria-label="Valor objetivo da meta"
                min={1}
                step={10}
                value={donationGoal.targetBrl}
                onChange={(e) =>
                  onUpdateDonationGoal({ targetBrl: Math.max(1, Number(e.target.value) || 1) })
                }
                className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[10, 25, 50].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() =>
                  onUpdateDonationGoal({ currentBrl: donationGoal.currentBrl + val })
                }
                className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs font-mono text-emerald-300 hover:bg-zinc-800 cursor-pointer"
              >
                +R$ {val}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onUpdateDonationGoal({ currentBrl: 0 })}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-400 hover:text-white cursor-pointer ml-auto"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Zerar</span>
            </button>
          </div>

          <div className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-3 flex items-center justify-between gap-3 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5 shrink-0">
              <Layers className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
              Token ativo: <code className="text-emerald-300 font-mono">{'{{meta}}'}</code>
            </span>
            <span className="font-mono text-zinc-300 truncate min-w-0 text-right">{progress.summary}</span>
          </div>
        </section>

        {/* Coluna Direita: Alertas de Chat & Disparador */}
        <section
          aria-label="Gerenciar Alertas de Chat"
          className="lg:col-span-7 rounded-xl bg-[#12151B] border border-white/[0.08] p-5 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-rose-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-zinc-100">Alertas de Chat &amp; Live</h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={chatAlertConfig.enabled}
                onClick={() =>
                  onUpdateChatAlertConfig({ enabled: !chatAlertConfig.enabled })
                }
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                  chatAlertConfig.enabled
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                }`}
              >
                {chatAlertConfig.enabled ? 'Alertas Ativos' : 'Alertas Pausados'}
              </button>
              <button
                type="button"
                aria-pressed={chatAlertConfig.showInCanvas}
                onClick={() =>
                  onUpdateChatAlertConfig({ showInCanvas: !chatAlertConfig.showInCanvas })
                }
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                  chatAlertConfig.showInCanvas
                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                }`}
              >
                Banner no Canvas
              </button>
              <button
                type="button"
                aria-pressed={chatAlertConfig.soundAlert}
                onClick={() =>
                  onUpdateChatAlertConfig({ soundAlert: !chatAlertConfig.soundAlert })
                }
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                  chatAlertConfig.soundAlert
                    ? 'bg-zinc-800 border-white/20 text-zinc-100'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                }`}
              >
                Som de Alerta
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-zinc-400">
                Duração do Banner ({chatAlertConfig.durationSec}s)
              </span>
              <input
                type="range"
                aria-label="Duração do banner de alerta em segundos"
                min={2}
                max={12}
                value={chatAlertConfig.durationSec}
                onChange={(e) =>
                  onUpdateChatAlertConfig({ durationSec: Number(e.target.value) })
                }
                className="accent-rose-500 cursor-pointer"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-zinc-400">
                Doação mínima p/ alerta ({formatBrl(chatAlertConfig.minDonationBrl)})
              </span>
              <input
                type="range"
                aria-label="Valor mínimo de doação para alerta"
                min={1}
                max={50}
                value={chatAlertConfig.minDonationBrl}
                onChange={(e) =>
                  onUpdateChatAlertConfig({ minDonationBrl: Number(e.target.value) })
                }
                className="accent-rose-500 cursor-pointer"
              />
            </label>
          </div>

          <form
            onSubmit={handleSubmitAlert}
            className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-200">
                Disparar / Registrar Alerta (atualiza {'{{ultimo_alerta}}'} e Meta)
              </span>
            </div>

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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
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

          {/* Fila / Histórico de Alertas */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-zinc-300">
                Histórico de Alertas ({alerts.length})
              </h3>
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
              <p className="text-xs text-zinc-500 py-4 text-center rounded-lg bg-[#0B0D10] border border-white/[0.05]">
                Nenhum alerta disparado ainda. Use os botões acima para testar na tela.
              </p>
            ) : (
              <div
                data-testid="streamer-alerts-list"
                className="max-h-52 overflow-y-auto space-y-1.5 pr-1"
              >
                {alerts.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-[#0B0D10] border border-white/[0.06] px-3 py-2 text-xs"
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
                      title="Re-exibir este alerta na tela"
                      className="px-2 py-1 rounded bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                    >
                      Re-exibir
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
