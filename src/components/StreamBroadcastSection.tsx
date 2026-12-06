import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  FileDown,
  KeyRound,
  MessageCircle,
  Radio,
  RotateCcw,
  Server,
  Settings2,
  ShieldCheck,
  Square,
  Wifi,
  X,
} from 'lucide-react';
import type {
  StreamBroadcastConfig,
  StreamPlatformConfig,
  StreamPlatformId,
  StreamTargetDiagnostic,
} from '../types/studio';
import {
  DEFAULT_STREAM_PLATFORMS,
  STREAM_PLATFORM_META,
} from '../utils/defaultState';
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
  onVerifyTargets: () => void;
  onToggleLiveStream: () => void;
  onToggleTwitchChat: () => void;
  onExportStreamLog: () => Promise<void> | void;
  onCopyStreamLog: () => Promise<boolean>;
}

const PLATFORM_BRAND_DOT_CLASS: Record<StreamPlatformId, string> = {
  twitch: 'bg-[#9146FF]',
  youtube: 'bg-[#FF0000]',
  kick: 'bg-[#53FC18]',
  tiktok: 'bg-[#FE2C55]',
};

const PLATFORM_BORDER_ACTIVE_CLASS: Record<StreamPlatformId, string> = {
  twitch: 'border-[#9146FF]/50 bg-[#9146FF]/[0.06]',
  youtube: 'border-[#FF0000]/50 bg-[#FF0000]/[0.06]',
  kick: 'border-[#53FC18]/50 bg-[#53FC18]/[0.05]',
  tiktok: 'border-[#FE2C55]/50 bg-[#FE2C55]/[0.06]',
};

export const StreamBroadcastSection: React.FC<StreamBroadcastSectionProps> = ({
  platforms,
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
  onVerifyTargets,
  onToggleLiveStream,
  onToggleTwitchChat,
  onExportStreamLog,
  onCopyStreamLog,
}) => {
  const [activePlatformId, setActivePlatformId] = useState<StreamPlatformId | null>(null);
  const [platformDraft, setPlatformDraft] = useState<StreamPlatformConfig | null>(null);
  const [revealedKey, setRevealedKey] = useState(false);
  const [revealedToken, setRevealedToken] = useState(false);
  const [credsExpanded, setCredsExpanded] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [copiedLog, setCopiedLog] = useState(false);

  const handleCopyLogClick = async () => {
    const ok = await onCopyStreamLog();
    if (ok) {
      setCopiedLog(true);
      window.setTimeout(() => setCopiedLog(false), 2400);
    }
  };

  const enabledCount = platforms.filter((p) => p.enabled).length;
  const readyCount = platforms.filter(
    (p) => p.enabled && validateStreamPlatform(p).valid
  ).length;

  useEffect(() => {
    if (!savedNotice) return;
    const t = window.setTimeout(() => setSavedNotice(null), 2800);
    return () => window.clearTimeout(t);
  }, [savedNotice]);

  const openPlatformSubmenu = (platform: StreamPlatformConfig) => {
    if (activePlatformId === platform.id) {
      setActivePlatformId(null);
      setPlatformDraft(null);
      return;
    }
    setActivePlatformId(platform.id);
    setPlatformDraft({ ...platform });
    setRevealedKey(false);
    setRevealedToken(false);
    setCredsExpanded(false);
  };

  const closePlatformSubmenu = () => {
    setActivePlatformId(null);
    setPlatformDraft(null);
  };

  const saveAndClosePlatformSubmenu = () => {
    if (!platformDraft) return;
    const meta = STREAM_PLATFORM_META[platformDraft.id];
    onUpdatePlatform(platformDraft.id, platformDraft);
    setSavedNotice(`Configurações de ${meta.name} salvas.`);
    setActivePlatformId(null);
    setPlatformDraft(null);
  };

  const handleQuickTogglePlatform = (
    e: React.MouseEvent,
    platform: StreamPlatformConfig
  ) => {
    e.stopPropagation();
    const nextEnabled = !platform.enabled;
    onUpdatePlatform(platform.id, { enabled: nextEnabled });
    if (platformDraft && platformDraft.id === platform.id) {
      setPlatformDraft({ ...platformDraft, enabled: nextEnabled });
    }
  };

  const activeMeta = platformDraft ? STREAM_PLATFORM_META[platformDraft.id] : null;
  const activeDiag = platformDraft ? targetDiagnostics[platformDraft.id] : undefined;

  return (
    <section
      aria-label="Transmissão Multi-Plataforma"
      data-testid="multi-platform-stream-section"
      className="rounded-xl bg-[#10151E] border border-white/[0.08] p-5 flex flex-col gap-4"
    >
      {/* Cabeçalho e botões principais de Live */}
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
              Onde transmitir · Plataformas
            </h2>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-white/[0.08] text-zinc-300">
              {isTauriEnv
                ? 'Motor Desktop Nativo (FFmpeg)'
                : ffmpegAvailable
                ? 'Motor Web + FFmpeg RTMP'
                : 'Configuração de Chaves RTMP'}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            Clique em uma plataforma abaixo para abrir o submenu de chave/servidor, salve e oculte para manter a tela limpa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="export-stream-log-btn"
            onClick={() => void onExportStreamLog()}
            title="Baixar relatório técnico da transmissão e do FFmpeg (.txt com chaves mascaradas)"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>Exportar Log</span>
          </button>

          <button
            type="button"
            data-testid="verify-stream-targets"
            onClick={() => {
              setSavedNotice(null);
              onVerifyTargets();
            }}
            disabled={isVerifyingTargets || isStreamingLive}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Wifi className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            <span>
              {isVerifyingTargets ? 'Verificando...' : 'Verificar Servidores'}
            </span>
          </button>

          <button
            type="button"
            data-testid="toggle-live-stream"
            onClick={() => {
              setSavedNotice(null);
              onToggleLiveStream();
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isStreamingLive
                ? 'bg-zinc-800 hover:bg-zinc-700 border border-rose-500/40 text-zinc-100'
                : 'bg-sky-400 hover:bg-sky-300 text-slate-950'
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

      {/* Banners de retorno / erro / salvo */}
      {streamError && (
        <div
          role="alert"
          data-testid="stream-error-banner"
          className="rounded-lg bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="break-words">{streamError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0 sm:ml-2">
            <button
              type="button"
              data-testid="error-copy-log-btn"
              onClick={() => void handleCopyLogClick()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-rose-950/60 hover:bg-rose-900/70 border border-rose-400/30 text-[11px] font-medium text-rose-100 transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedLog ? (
                <>
                  <Check className="w-3 h-3 text-emerald-300" aria-hidden="true" />
                  <span>Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Copiar Log</span>
                </>
              )}
            </button>
            <button
              type="button"
              data-testid="error-export-log-btn"
              onClick={() => void onExportStreamLog()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-[11px] font-semibold text-rose-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3 h-3" aria-hidden="true" />
              <span>Exportar Log (.txt)</span>
            </button>
          </div>
        </div>
      )}

      {(savedNotice || (streamStatusMessage && !streamError)) && (
        <div
          data-testid="stream-status-banner"
          className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-200 flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{savedNotice ?? streamStatusMessage}</span>
        </div>
      )}

      {/* Seletor compacto das 4 plataformas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {platforms.map((platform) => {
          const meta = STREAM_PLATFORM_META[platform.id];
          const check = validateStreamPlatform(platform);
          const diag = targetDiagnostics[platform.id];
          const isEditing = activePlatformId === platform.id;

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
                ? `OK (${diag.latencyMs ?? 0}ms)`
                : 'Erro Servidor';
              statusClass = diag.reachable
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/35 text-rose-300';
            } else {
              statusText = 'Pronta p/ Live';
              statusClass = 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';
            }
          }

          return (
            <div
              key={platform.id}
              data-testid={`platform-card-${platform.id}`}
              role="button"
              tabIndex={0}
              aria-expanded={isEditing}
              onClick={() => openPlatformSubmenu(platform)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openPlatformSubmenu(platform);
                }
              }}
              className={`rounded-xl border p-3.5 flex flex-col gap-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                isEditing
                  ? PLATFORM_BORDER_ACTIVE_CLASS[platform.id]
                  : platform.enabled
                  ? 'bg-[#090C11] border-emerald-500/30 hover:border-emerald-500/50'
                  : 'bg-[#090C11] border-white/[0.07] hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${PLATFORM_BRAND_DOT_CLASS[platform.id]}`}
                  />
                  <span className="text-sm font-semibold text-zinc-100 truncate">
                    {meta.name}
                  </span>
                </div>

                <span
                  data-testid={`platform-status-${platform.id}`}
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border shrink-0 ${statusClass}`}
                >
                  {statusText}
                </span>
              </div>

              <p className="text-[11px] text-zinc-400 truncate">
                {platform.channelHandle.trim()
                  ? platform.channelHandle
                  : platform.streamKey.trim()
                  ? `Chave: ${maskStreamKey(platform.streamKey)}`
                  : 'Clique para configurar'}
              </p>

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.05]">
                <button
                  type="button"
                  data-testid={`toggle-platform-${platform.id}`}
                  aria-pressed={platform.enabled}
                  disabled={isStreamingLive}
                  onClick={(e) => handleQuickTogglePlatform(e, platform)}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                    platform.enabled
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
                  }`}
                >
                  {platform.enabled ? 'Ativada' : 'Ativar'}
                </button>

                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300">
                  <Settings2 className="w-3 h-3 text-zinc-400" aria-hidden="true" />
                  <span>{isEditing ? 'Editando' : 'Configurar'}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Submenu expansível da plataforma escolhida */}
      {platformDraft && activeMeta && (
        <div
          data-testid={`platform-submenu-${platformDraft.id}`}
          className="rounded-xl bg-[#090C11] border border-white/15 p-5 flex flex-col gap-4 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                aria-hidden="true"
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${PLATFORM_BRAND_DOT_CLASS[platformDraft.id]}`}
              />
              <h3 className="text-sm font-semibold text-zinc-100">
                Configurar {activeMeta.name}
              </h3>
              <label className="inline-flex items-center gap-1.5 ml-2 px-2.5 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isStreamingLive}
                  checked={platformDraft.enabled}
                  onChange={(e) =>
                    setPlatformDraft({ ...platformDraft, enabled: e.target.checked })
                  }
                  className="accent-emerald-500 rounded cursor-pointer"
                />
                <span>Transmitir nesta plataforma</span>
              </label>
            </div>

            <button
              type="button"
              onClick={closePlatformSubmenu}
              aria-label={`Fechar submenu ${activeMeta.name}`}
              className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {activeMeta.ingestPresets.length > 1 && (
              <label className="md:col-span-4 flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400 inline-flex items-center gap-1">
                  <Server className="w-3 h-3" aria-hidden="true" />
                  Região / Servidor
                </span>
                <select
                  aria-label={`Região de ingest ${activeMeta.name}`}
                  disabled={isStreamingLive}
                  value={
                    activeMeta.ingestPresets.some((p) => p.url === platformDraft.rtmpUrl)
                      ? platformDraft.rtmpUrl
                      : '__custom__'
                  }
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') {
                      setPlatformDraft({ ...platformDraft, rtmpUrl: e.target.value });
                    }
                  }}
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-zinc-200 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  {activeMeta.ingestPresets.map((preset) => (
                    <option key={preset.label} value={preset.url}>
                      {preset.label}
                    </option>
                  ))}
                  {!activeMeta.ingestPresets.some((p) => p.url === platformDraft.rtmpUrl) && (
                    <option value="__custom__">Personalizado</option>
                  )}
                </select>
              </label>
            )}

            <label
              className={`${
                activeMeta.ingestPresets.length > 1 ? 'md:col-span-8' : 'md:col-span-12'
              } flex flex-col gap-1`}
            >
              <span className="text-[11px] text-zinc-400">
                URL do Servidor (RTMP / RTMPS)
              </span>
              <input
                type="text"
                data-testid={`rtmp-url-${platformDraft.id}`}
                aria-label={`URL RTMP ${activeMeta.name}`}
                disabled={isStreamingLive}
                placeholder={activeMeta.rtmpPlaceholder}
                value={platformDraft.rtmpUrl}
                onChange={(e) =>
                  setPlatformDraft({ ...platformDraft, rtmpUrl: e.target.value })
                }
                className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              />
            </label>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`stream-key-input-${platformDraft.id}`}
                className="text-[11px] text-zinc-400 inline-flex items-center gap-1"
              >
                <KeyRound className="w-3 h-3" aria-hidden="true" />
                Chave de Transmissão (Stream Key)
              </label>
              <span className="text-[10px] font-mono text-zinc-500">
                {maskStreamKey(platformDraft.streamKey)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                id={`stream-key-input-${platformDraft.id}`}
                data-testid={`stream-key-${platformDraft.id}`}
                type={revealedKey ? 'text' : 'password'}
                autoComplete="off"
                disabled={isStreamingLive}
                placeholder={activeMeta.keyPlaceholder}
                value={platformDraft.streamKey}
                onChange={(e) =>
                  setPlatformDraft({ ...platformDraft, streamKey: e.target.value })
                }
                className="flex-1 min-w-0 bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              />
              <button
                type="button"
                onClick={() => setRevealedKey((v) => !v)}
                aria-label={
                  revealedKey
                    ? `Ocultar chave ${activeMeta.name}`
                    : `Mostrar chave ${activeMeta.name}`
                }
                className="p-2 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-zinc-100 cursor-pointer shrink-0"
              >
                {revealedKey ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="text-[11px] text-zinc-500 leading-snug">
              {activeMeta.keyGuide}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-zinc-400">{activeMeta.channelLabel}</span>
              <input
                type="text"
                data-testid={`channel-handle-${platformDraft.id}`}
                placeholder={activeMeta.channelPlaceholder}
                value={platformDraft.channelHandle}
                onChange={(e) =>
                  setPlatformDraft({ ...platformDraft, channelHandle: e.target.value })
                }
                className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-zinc-400">Título da Live</span>
              <input
                type="text"
                placeholder="Título da transmissão"
                value={platformDraft.streamTitle}
                onChange={(e) =>
                  setPlatformDraft({ ...platformDraft, streamTitle: e.target.value })
                }
                className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
            <button
              type="button"
              data-testid={`toggle-creds-${platformDraft.id}`}
              aria-expanded={credsExpanded}
              onClick={() => setCredsExpanded((v) => !v)}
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

            {platformDraft.id === 'twitch' && (
              <button
                type="button"
                data-testid="connect-twitch-chat-btn"
                onClick={() => {
                  onUpdatePlatform('twitch', { channelHandle: platformDraft.channelHandle });
                  onToggleTwitchChat();
                }}
                disabled={!platformDraft.channelHandle.trim() && !twitchChatConnected}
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
              data-testid={`creds-panel-${platformDraft.id}`}
              className="rounded-lg bg-zinc-950/75 border border-white/[0.06] p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5"
            >
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">{activeMeta.clientIdLabel}</span>
                <input
                  type="text"
                  autoComplete="off"
                  value={platformDraft.clientId}
                  onChange={(e) =>
                    setPlatformDraft({ ...platformDraft, clientId: e.target.value })
                  }
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">{activeMeta.broadcastIdLabel}</span>
                <input
                  type="text"
                  autoComplete="off"
                  value={platformDraft.broadcastId}
                  onChange={(e) =>
                    setPlatformDraft({ ...platformDraft, broadcastId: e.target.value })
                  }
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100"
                />
              </label>

              <div className="sm:col-span-2 flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">{activeMeta.tokenLabel}</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type={revealedToken ? 'text' : 'password'}
                    autoComplete="off"
                    value={platformDraft.accessToken}
                    onChange={(e) =>
                      setPlatformDraft({ ...platformDraft, accessToken: e.target.value })
                    }
                    className="flex-1 bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => setRevealedToken((v) => !v)}
                    aria-label={`Alternar visibilidade do token ${activeMeta.name}`}
                    className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {revealedToken ? (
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
                  value={platformDraft.category}
                  onChange={(e) =>
                    setPlatformDraft({ ...platformDraft, category: e.target.value })
                  }
                  className="bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                />
              </label>

              <p className="sm:col-span-2 text-[11px] text-zinc-500">
                {activeMeta.recommendedBitrateNote} Painel:{' '}
                <span className="font-mono text-zinc-400">{activeMeta.dashboardUrlLabel}</span>
              </p>
            </div>
          )}

          {activeDiag && (
            <p
              className={`text-[11px] ${
                activeDiag.reachable ? 'text-emerald-300/90' : 'text-rose-300'
              }`}
            >
              {activeDiag.detail}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
            <button
              type="button"
              data-testid={`reset-platform-${platformDraft.id}`}
              disabled={isStreamingLive}
              onClick={() => {
                const def = DEFAULT_STREAM_PLATFORMS.find(
                  (p) => p.id === platformDraft.id
                );
                if (def) setPlatformDraft({ ...def });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-45 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Redefinir</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="cancel-platform-submenu"
                onClick={closePlatformSubmenu}
                className="px-3.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-xs text-zinc-300 hover:text-white cursor-pointer"
              >
                Ocultar
              </button>
              <button
                type="button"
                data-testid="save-platform-submenu"
                onClick={saveAndClosePlatformSubmenu}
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
  );
};
