import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  MessageCircle,
  Radio,
  Server,
  ShieldCheck,
  Square,
  Wifi,
  AlertTriangle,
} from 'lucide-react';
import type {
  StreamBroadcastConfig,
  StreamEncoder,
  StreamPlatformConfig,
  StreamPlatformId,
  StreamTargetDiagnostic,
} from '../types/studio';
import { STREAM_PLATFORM_META } from '../utils/defaultState';
import {
  formatUptime,
  maskStreamKey,
  validateStreamPlatform,
} from '../utils/studioLogic';

interface StreamBroadcastSectionProps {
  platforms: StreamPlatformConfig[];
  broadcastConfig: StreamBroadcastConfig;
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

const PLATFORM_BRAND_DOT_CLASS: Record<StreamPlatformId, string> = {
  twitch: 'bg-[#9146FF]',
  youtube: 'bg-[#FF0000]',
  kick: 'bg-[#53FC18]',
  tiktok: 'bg-[#FE2C55]',
};

const PLATFORM_BORDER_ACTIVE_CLASS: Record<StreamPlatformId, string> = {
  twitch: 'border-[#9146FF]/45',
  youtube: 'border-[#FF0000]/45',
  kick: 'border-[#53FC18]/45',
  tiktok: 'border-[#FE2C55]/45',
};

export const StreamBroadcastSection: React.FC<StreamBroadcastSectionProps> = ({
  platforms,
  broadcastConfig,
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
  const [revealedKeys, setRevealedKeys] = useState<Partial<Record<StreamPlatformId, boolean>>>({});
  const [revealedTokens, setRevealedTokens] = useState<Partial<Record<StreamPlatformId, boolean>>>({});
  const [expandedCreds, setExpandedCreds] = useState<Partial<Record<StreamPlatformId, boolean>>>({});

  const enabledCount = platforms.filter((p) => p.enabled).length;
  const readyCount = platforms.filter(
    (p) => p.enabled && validateStreamPlatform(p).valid
  ).length;

  return (
    <section
      aria-label="Transmissão Multi-Plataforma"
      data-testid="multi-platform-stream-section"
      className="rounded-xl bg-[#12151B] border border-white/[0.08] p-5 flex flex-col gap-5"
    >
      {/* Cabeçalho e controles principais da live */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Radio
              className={`w-4 h-4 shrink-0 ${
                isStreamingLive ? 'text-rose-400 animate-pulse' : 'text-emerald-400'
              }`}
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-zinc-100">
              Transmissão ao Vivo · Twitch, YouTube, Kick &amp; TikTok
            </h2>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-white/[0.08] text-zinc-300">
              {isTauriEnv
                ? 'Motor Desktop Nativo (FFmpeg tee)'
                : ffmpegAvailable
                ? 'Motor Web + FFmpeg RTMP Ativo'
                : 'Configuração de Chaves (RTMP via App Desktop / FFmpeg)'}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            Configure o servidor ingest (RTMP/RTMPS), a chave de transmissão e as credenciais do canal. Codificação única enviada para todas as plataformas ativadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="verify-stream-targets"
            onClick={onVerifyTargets}
            disabled={isVerifyingTargets || isStreamingLive}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Wifi className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            <span>
              {isVerifyingTargets ? 'Verificando...' : 'Verificar Servidores & Chaves'}
            </span>
          </button>

          <button
            type="button"
            data-testid="toggle-live-stream"
            onClick={onToggleLiveStream}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isStreamingLive
                ? 'bg-zinc-800 hover:bg-zinc-700 border border-rose-500/40 text-zinc-100'
                : 'bg-rose-600 hover:bg-rose-500 text-white'
            }`}
          >
            {isStreamingLive ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current text-rose-500" aria-hidden="true" />
                <span>Encerrar Live</span>
                <span className="font-mono tabular-nums text-rose-300">
                  · {formatUptime(streamDurationSec)}
                </span>
              </>
            ) : (
              <>
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Iniciar Transmissão ({readyCount}/{enabledCount || 0})
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Alertas de status ou erro de validação/transmissão */}
      {streamError && (
        <div
          role="alert"
          data-testid="stream-error-banner"
          className="rounded-lg bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{streamError}</span>
        </div>
      )}

      {streamStatusMessage && !streamError && (
        <div
          data-testid="stream-status-banner"
          className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-200 flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{streamStatusMessage}</span>
        </div>
      )}

      {/* Grid 2x2 das plataformas: Twitch, YouTube, Kick e TikTok */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {platforms.map((platform) => {
          const meta = STREAM_PLATFORM_META[platform.id];
          const check = validateStreamPlatform(platform);
          const diag = targetDiagnostics[platform.id];
          const keyVisible = Boolean(revealedKeys[platform.id]);
          const tokenVisible = Boolean(revealedTokens[platform.id]);
          const credsExpanded = Boolean(expandedCreds[platform.id]);

          let statusText = 'Desativada';
          let statusClass = 'bg-zinc-900 border-white/[0.08] text-zinc-400';
          if (isStreamingLive && platform.enabled) {
            statusText = 'AO VIVO';
            statusClass = 'bg-rose-500/20 border-rose-500/40 text-rose-300';
          } else if (platform.enabled) {
            if (!check.valid) {
              statusText = !platform.rtmpUrl.trim() ? 'Falta URL' : 'Falta Chave';
              statusClass = 'bg-amber-500/15 border-amber-500/35 text-amber-300';
            } else if (diag) {
              statusText = diag.reachable
                ? `Servidor OK (${diag.latencyMs ?? 0}ms)`
                : 'Erro no Servidor';
              statusClass = diag.reachable
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/35 text-rose-300';
            } else {
              statusText = 'Pronta p/ Live';
              statusClass = 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';
            }
          }

          return (
            <article
              key={platform.id}
              data-testid={`platform-card-${platform.id}`}
              className={`rounded-xl bg-[#0B0D10] border p-4 flex flex-col gap-3 transition-colors ${
                platform.enabled
                  ? PLATFORM_BORDER_ACTIVE_CLASS[platform.id]
                  : 'border-white/[0.07]'
              }`}
            >
              {/* Cabeçalho do card da plataforma */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${PLATFORM_BRAND_DOT_CLASS[platform.id]}`}
                  />
                  <h3 className="text-sm font-semibold text-zinc-100 truncate">
                    {meta.name}
                  </h3>
                  <span
                    data-testid={`platform-status-${platform.id}`}
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border shrink-0 ${statusClass}`}
                  >
                    {statusText}
                  </span>
                </div>

                <button
                  type="button"
                  data-testid={`toggle-platform-${platform.id}`}
                  aria-pressed={platform.enabled}
                  disabled={isStreamingLive}
                  onClick={() =>
                    onUpdatePlatform(platform.id, { enabled: !platform.enabled })
                  }
                  className={`px-3 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 shrink-0 ${
                    platform.enabled
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
                  }`}
                >
                  {platform.enabled ? 'Ativada' : 'Ativar'}
                </button>
              </div>

              {/* Servidor RTMP / RTMPS */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                {meta.ingestPresets.length > 1 ? (
                  <label className="sm:col-span-5 flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-400 inline-flex items-center gap-1">
                      <Server className="w-3 h-3" aria-hidden="true" />
                      Região / Servidor
                    </span>
                    <select
                      aria-label={`Região de ingest ${meta.name}`}
                      disabled={isStreamingLive}
                      value={
                        meta.ingestPresets.some((p) => p.url === platform.rtmpUrl)
                          ? platform.rtmpUrl
                          : '__custom__'
                      }
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          onUpdatePlatform(platform.id, { rtmpUrl: e.target.value });
                        }
                      }}
                      className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    >
                      {meta.ingestPresets.map((preset) => (
                        <option key={preset.label} value={preset.url}>
                          {preset.label}
                        </option>
                      ))}
                      {!meta.ingestPresets.some((p) => p.url === platform.rtmpUrl) && (
                        <option value="__custom__">Personalizado</option>
                      )}
                    </select>
                  </label>
                ) : null}

                <label
                  className={`${
                    meta.ingestPresets.length > 1 ? 'sm:col-span-7' : 'sm:col-span-12'
                  } flex flex-col gap-1`}
                >
                  <span className="text-[11px] text-zinc-400">
                    URL do Servidor (RTMP / RTMPS)
                  </span>
                  <input
                    type="text"
                    data-testid={`rtmp-url-${platform.id}`}
                    aria-label={`URL RTMP ${meta.name}`}
                    disabled={isStreamingLive}
                    placeholder={meta.rtmpPlaceholder}
                    value={platform.rtmpUrl}
                    onChange={(e) =>
                      onUpdatePlatform(platform.id, { rtmpUrl: e.target.value })
                    }
                    className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  />
                </label>
              </div>

              {/* Chave de Transmissão (Stream Key) mascarada */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`stream-key-input-${platform.id}`}
                    className="text-[11px] text-zinc-400 inline-flex items-center gap-1"
                  >
                    <KeyRound className="w-3 h-3" aria-hidden="true" />
                    Chave de Transmissão (Stream Key)
                  </label>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {maskStreamKey(platform.streamKey)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    id={`stream-key-input-${platform.id}`}
                    data-testid={`stream-key-${platform.id}`}
                    type={keyVisible ? 'text' : 'password'}
                    autoComplete="off"
                    disabled={isStreamingLive}
                    placeholder={meta.keyPlaceholder}
                    value={platform.streamKey}
                    onChange={(e) =>
                      onUpdatePlatform(platform.id, { streamKey: e.target.value })
                    }
                    className="flex-1 min-w-0 bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedKeys((prev) => ({
                        ...prev,
                        [platform.id]: !prev[platform.id],
                      }))
                    }
                    aria-label={
                      keyVisible
                        ? `Ocultar chave ${meta.name}`
                        : `Mostrar chave ${meta.name}`
                    }
                    className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-zinc-100 cursor-pointer shrink-0"
                  >
                    {keyVisible ? (
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500 leading-snug">
                  {meta.keyGuide}
                </p>
              </div>

              {/* Canal / Usuário e Título da Live */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">{meta.channelLabel}</span>
                  <input
                    type="text"
                    data-testid={`channel-handle-${platform.id}`}
                    placeholder={meta.channelPlaceholder}
                    value={platform.channelHandle}
                    onChange={(e) =>
                      onUpdatePlatform(platform.id, { channelHandle: e.target.value })
                    }
                    className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Título da Live</span>
                  <input
                    type="text"
                    placeholder="Título da transmissão"
                    value={platform.streamTitle}
                    onChange={(e) =>
                      onUpdatePlatform(platform.id, { streamTitle: e.target.value })
                    }
                    className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  />
                </label>
              </div>

              {/* Barra inferior: Credenciais OAuth/API + Chat Twitch + Diagnóstico */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.05]">
                <button
                  type="button"
                  data-testid={`toggle-creds-${platform.id}`}
                  aria-expanded={credsExpanded}
                  onClick={() =>
                    setExpandedCreds((prev) => ({
                      ...prev,
                      [platform.id]: !prev[platform.id],
                    }))
                  }
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-300 hover:text-white cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                  <span>Credenciais API / Token / Categoria</span>
                  {credsExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>

                {platform.id === 'twitch' && (
                  <button
                    type="button"
                    data-testid="connect-twitch-chat-btn"
                    onClick={onToggleTwitchChat}
                    disabled={!platform.channelHandle.trim() && !twitchChatConnected}
                    title="Conectar ao Chat IRC da Twitch em tempo real e enviar mensagens aos Alertas"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-45 ${
                      twitchChatConnected
                        ? 'bg-[#9146FF]/20 border-[#9146FF]/50 text-purple-200'
                        : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
                    }`}
                  >
                    <MessageCircle className="w-3 h-3" aria-hidden="true" />
                    <span>{twitchChatConnected ? 'Chat IRC Conectado' : 'Conectar Chat IRC'}</span>
                  </button>
                )}
              </div>

              {credsExpanded && (
                <div
                  data-testid={`creds-panel-${platform.id}`}
                  className="rounded-lg bg-zinc-950/70 border border-white/[0.06] p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                >
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-400">{meta.clientIdLabel}</span>
                    <input
                      type="text"
                      autoComplete="off"
                      value={platform.clientId}
                      onChange={(e) =>
                        onUpdatePlatform(platform.id, { clientId: e.target.value })
                      }
                      className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-400">{meta.broadcastIdLabel}</span>
                    <input
                      type="text"
                      autoComplete="off"
                      value={platform.broadcastId}
                      onChange={(e) =>
                        onUpdatePlatform(platform.id, { broadcastId: e.target.value })
                      }
                      className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100"
                    />
                  </label>

                  <div className="sm:col-span-2 flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-400">{meta.tokenLabel}</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type={tokenVisible ? 'text' : 'password'}
                        autoComplete="off"
                        value={platform.accessToken}
                        onChange={(e) =>
                          onUpdatePlatform(platform.id, { accessToken: e.target.value })
                        }
                        className="flex-1 bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedTokens((prev) => ({
                            ...prev,
                            [platform.id]: !prev[platform.id],
                          }))
                        }
                        aria-label={`Alternar visibilidade do token ${meta.name}`}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {tokenVisible ? (
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="text-[11px] text-zinc-400">Categoria / Jogo</span>
                    <input
                      type="text"
                      value={platform.category}
                      onChange={(e) =>
                        onUpdatePlatform(platform.id, { category: e.target.value })
                      }
                      className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                    />
                  </label>

                  <p className="sm:col-span-2 text-[11px] text-zinc-500">
                    {meta.recommendedBitrateNote} Painel: <span className="font-mono text-zinc-400">{meta.dashboardUrlLabel}</span>
                  </p>
                </div>
              )}

              {diag && (
                <p
                  className={`text-[11px] ${
                    diag.reachable ? 'text-emerald-300/90' : 'text-rose-300'
                  }`}
                >
                  {diag.detail}
                </p>
              )}
            </article>
          );
        })}
      </div>

      {/* Configurações globais de codificação (Single Encode -> Multi-RTMP) */}
      <div className="rounded-xl bg-[#0B0D10] border border-white/[0.06] p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 items-end">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-zinc-400">Encoder de Vídeo</span>
          <select
            aria-label="Encoder da transmissão"
            disabled={isStreamingLive}
            value={broadcastConfig.encoder}
            onChange={(e) =>
              onUpdateBroadcastConfig({ encoder: e.target.value as StreamEncoder })
            }
            className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
          >
            <option value="h264_nvenc">NVIDIA NVENC (H.264 GPU)</option>
            <option value="h264_qsv">Intel QuickSync (QSV)</option>
            <option value="h264_amf">AMD Radeon AMF (H.264)</option>
            <option value="h264_videotoolbox">Apple VideoToolbox</option>
            <option value="libx264">CPU x264 (Compatibilidade)</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-zinc-400">Resolução da Live</span>
          <select
            aria-label="Resolução da live"
            disabled={isStreamingLive}
            value={broadcastConfig.resolution}
            onChange={(e) =>
              onUpdateBroadcastConfig({
                resolution: e.target.value as StreamBroadcastConfig['resolution'],
              })
            }
            className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
          >
            <option value="1920x1080">1920×1080 (Full HD)</option>
            <option value="1280x720">1280×720 (HD)</option>
            <option value="2560x1440">2560×1440 (QuadHD · YT/Kick)</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-zinc-400">FPS &amp; Áudio AAC</span>
          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="FPS da transmissão"
              disabled={isStreamingLive}
              value={broadcastConfig.fps}
              onChange={(e) =>
                onUpdateBroadcastConfig({
                  fps: Number(e.target.value) as StreamBroadcastConfig['fps'],
                })
              }
              className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-zinc-100"
            >
              <option value={60}>60 fps</option>
              <option value={30}>30 fps</option>
              <option value={120}>120 fps</option>
            </select>
            <select
              aria-label="Bitrate de áudio AAC"
              disabled={isStreamingLive}
              value={broadcastConfig.audioBitrateKbps}
              onChange={(e) =>
                onUpdateBroadcastConfig({
                  audioBitrateKbps: Number(e.target.value) as StreamBroadcastConfig['audioBitrateKbps'],
                })
              }
              className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-zinc-100"
            >
              <option value={160}>160 kbps</option>
              <option value={256}>256 kbps</option>
              <option value={320}>320 kbps</option>
            </select>
          </div>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-zinc-400">
            Bitrate Vídeo ({broadcastConfig.bitrateKbps} kbps)
          </span>
          <input
            type="number"
            aria-label="Bitrate de vídeo em kbps"
            disabled={isStreamingLive}
            min={1500}
            max={50000}
            step={500}
            value={broadcastConfig.bitrateKbps}
            onChange={(e) =>
              onUpdateBroadcastConfig({
                bitrateKbps: Math.max(1500, Math.min(50000, Number(e.target.value) || 6000)),
              })
            }
            className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100"
          />
        </label>

        <div className="flex flex-col gap-1.5 text-[11px] text-zinc-300">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={broadcastConfig.includeOverlays}
              onChange={(e) =>
                onUpdateBroadcastConfig({ includeOverlays: e.target.checked })
              }
              className="accent-rose-500 rounded cursor-pointer"
            />
            <span>Enviar Overlays na Live</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={isStreamingLive}
              checked={broadcastConfig.recordBackup}
              onChange={(e) =>
                onUpdateBroadcastConfig({ recordBackup: e.target.checked })
              }
              className="accent-rose-500 rounded cursor-pointer"
            />
            <span>Gravar cópia local junto</span>
          </label>
        </div>
      </div>
    </section>
  );
};
