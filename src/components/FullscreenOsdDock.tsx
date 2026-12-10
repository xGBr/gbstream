import React, { useEffect, useRef } from 'react';
import {
  Camera,
  Check,
  Circle,
  Eye,
  EyeOff,
  History,
  Layers,
  List,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ConsoleGameProfile,
  FilterPresetId,
  HotkeyBindings,
  StudioSceneId,
  VideoFitMode,
} from '../types/studio';
import { FILTER_PRESETS } from '../utils/defaultState';
import { formatUptime } from '../utils/studioLogic';

interface FullscreenOsdDockProps {
  visible: boolean;
  presetsMenuOpen: boolean;
  onTogglePresetsMenu: () => void;
  onClosePresetsMenu: () => void;
  onKeepAwake: () => void;
  onAllowAutoHide: () => void;
  deviceLabel: string;
  resolutionText: string;
  effectiveFps: number;
  uptimeSec: number;
  hasSignal: boolean;
  isReconnecting: boolean;
  isRecording: boolean;
  fitMode: VideoFitMode;
  overlaysHidden: boolean;
  hdmiGain: number;
  hdmiMuted: boolean;
  activeFilterPreset: FilterPresetId;
  consoleProfiles: ConsoleGameProfile[];
  activeConsoleProfileId: string | null;
  hotkeyBindings: HotkeyBindings;
  activeScene?: StudioSceneId;
  onSceneChange?: (scene: StudioSceneId) => void;
  onSelectFilterPreset: (presetId: FilterPresetId) => void;
  onSelectConsoleProfile?: (profileId: string) => void;
  onOpenProPresetManager?: () => void;
  onToggleCaptureConnection: () => void;
  onForceReconnect: () => void;
  onTakeScreenshot: () => void;
  onSaveReplayClip: () => void;
  onToggleRecording: () => void;
  onToggleOverlaysHidden: () => void;
  onChangeFitMode: (mode: VideoFitMode) => void;
  onToggleHdmiMute: () => void;
  onChangeHdmiGain: (gain: number) => void;
  onExitFullscreen: () => void;
}

export const FullscreenOsdDock: React.FC<FullscreenOsdDockProps> = ({
  visible,
  presetsMenuOpen,
  onTogglePresetsMenu,
  onClosePresetsMenu,
  onKeepAwake,
  onAllowAutoHide,
  deviceLabel,
  resolutionText,
  effectiveFps,
  uptimeSec,
  hasSignal,
  isReconnecting,
  isRecording,
  fitMode,
  overlaysHidden,
  hdmiGain,
  hdmiMuted,
  activeFilterPreset,
  consoleProfiles,
  activeConsoleProfileId,
  hotkeyBindings,
  activeScene = 'game',
  onSceneChange,
  onSelectFilterPreset,
  onSelectConsoleProfile,
  onOpenProPresetManager,
  onToggleCaptureConnection,
  onForceReconnect,
  onTakeScreenshot,
  onSaveReplayClip,
  onToggleRecording,
  onToggleOverlaysHidden,
  onChangeFitMode,
  onToggleHdmiMute,
  onChangeHdmiGain,
  onExitFullscreen,
}) => {
  const dockRef = useRef<HTMLDivElement | null>(null);

  const activePresetMeta =
    FILTER_PRESETS.find((preset) => preset.id === activeFilterPreset) ??
    FILTER_PRESETS[1];

  useEffect(() => {
    if (!presetsMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        onClosePresetsMenu();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClosePresetsMenu();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [presetsMenuOpen, onClosePresetsMenu]);

  const effectiveVisible = visible || presetsMenuOpen;
  const displayVolume = hdmiMuted ? 0 : hdmiGain;

  return (
    <div
      ref={dockRef}
      data-testid="fullscreen-osd-dock"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onMouseEnter={onKeepAwake}
      onMouseLeave={() => {
        if (!presetsMenuOpen) {
          onAllowAutoHide();
        }
      }}
      className={`absolute bottom-5 left-1/2 -translate-x-1/2 z-30 w-[min(95vw,940px)] transition-all duration-200 ${
        effectiveVisible
          ? 'opacity-100 translate-y-0'
          : 'opacity-0 translate-y-2 pointer-events-none'
      }`}
    >
      {/* Popover flutuante de Predefinições (acima do dock) */}
      {presetsMenuOpen && (
        <div
          role="menu"
          aria-label="Predefinições de vídeo e filtros de imagem"
          data-testid="fullscreen-presets-menu"
          className="absolute bottom-[calc(100%+12px)] right-4 md:right-[156px] z-40 w-[296px] max-h-[70vh] flex flex-col rounded-2xl bg-[#1A1B26]/96 backdrop-blur-xl border border-white/[0.11] shadow-[0_24px_60px_rgba(0,0,0,0.78)] overflow-hidden"
        >
          <div className="px-4 pt-3 pb-1 text-[11px] font-medium text-zinc-500">
            Predefinições
          </div>
          <div className="px-4 pb-1.5 text-[11px] text-zinc-400">
            Predefinições de lista
          </div>

          <div className="px-2 pb-2 space-y-0.5 overflow-y-auto">
            {FILTER_PRESETS.map((preset) => {
              const isSelected = preset.id === activeFilterPreset;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  data-testid={`fullscreen-filter-preset-${preset.id}`}
                  onClick={() => onSelectFilterPreset(preset.id)}
                  title={preset.description}
                  className={`w-full px-3 py-2 rounded-lg flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-white/[0.08] text-zinc-50'
                      : 'text-zinc-200 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium leading-tight truncate">
                      {preset.label}
                    </div>
                  </div>
                  {isSelected && (
                    <Check
                      className="w-4 h-4 text-rose-300 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}

            {consoleProfiles.length > 0 && onSelectConsoleProfile && (
              <>
                <div className="px-2 pt-2.5 pb-1 text-[11px] text-zinc-400">
                  Predefinições de nós
                </div>
                <div className="space-y-0.5">
                  {consoleProfiles.slice(0, 4).map((profile) => {
                    const isProfileActive = activeConsoleProfileId === profile.id;
                    return (
                      <button
                        key={profile.id}
                        type="button"
                        role="menuitem"
                        data-testid={`fullscreen-console-profile-${profile.id}`}
                        onClick={() => onSelectConsoleProfile(profile.id)}
                        className={`w-full px-3 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                          isProfileActive
                            ? 'bg-white/[0.08] text-zinc-50'
                            : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span className="text-xs font-medium truncate">
                          {profile.name}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                          {profile.tag}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {onOpenProPresetManager && (
            <div className="border-t border-white/[0.08] p-2 bg-[#161722]/90">
              <button
                type="button"
                data-testid="fullscreen-manage-pro-btn"
                onClick={() => {
                  onClosePresetsMenu();
                  onOpenProPresetManager();
                }}
                className="w-full px-3 py-2 rounded-lg flex items-center gap-2.5 text-left text-xs font-medium text-zinc-200 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
              >
                <SlidersHorizontal
                  className="w-4 h-4 text-zinc-300 shrink-0"
                  aria-hidden="true"
                />
                <span className="leading-snug">
                  Gerenciar predefinições no modo Pro...
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Barra flutuante inferior estilo player / OSD */}
      <div className="rounded-[22px] bg-[#181922]/92 backdrop-blur-xl border border-white/[0.11] shadow-[0_22px_54px_rgba(0,0,0,0.72)] px-3.5 py-2.5 flex items-center justify-between gap-3">
        {/* Esquerda: Miniatura da placa, nome, resolução e botão de lista */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <div className="relative w-11 h-9 rounded-lg bg-[#090B11] border border-white/[0.1] overflow-hidden flex items-center justify-center shrink-0">
            <img
              src="/assets/aistudio/image_3f451ef9.png"
              alt="CapiView"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top scale-[2.35] -translate-y-[8%] opacity-90"
            />
            <span
              aria-hidden="true"
              className={`absolute bottom-1 right-1 w-2 h-2 rounded-full border border-[#090B11] ${
                hasSignal ? 'bg-emerald-400' : 'bg-zinc-500'
              }`}
            />
          </div>

          <div className="min-w-0 max-w-[138px]">
            <div
              className="text-[13px] font-semibold text-zinc-100 leading-tight truncate"
              title={deviceLabel}
            >
              {deviceLabel}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-zinc-400 leading-tight mt-0.5 truncate">
              {resolutionText}
            </div>
          </div>

          <button
            type="button"
            data-testid="fullscreen-list-menu-btn"
            aria-label="Abrir lista de predefinições"
            aria-expanded={presetsMenuOpen}
            title="Abrir menu de predefinições e filtros de imagem"
            onClick={onTogglePresetsMenu}
            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              presetsMenuOpen
                ? 'bg-white/[0.16] border-white/25 text-white'
                : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.08] text-zinc-300 hover:text-white'
            }`}
          >
            <List className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Centro: Controles principais de captura + linha de status/tempo */}
        <div className="flex flex-col items-center gap-1.5 flex-1 min-w-[210px] max-w-[300px]">
          {onSceneChange && (
            <div
              role="group"
              aria-label="Cena"
              data-testid="scene-switcher"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-white/[0.06] border border-white/[0.08]"
            >
              {(
                [
                  { id: 'game', label: 'Jogo', hotkey: hotkeyBindings.sceneGame },
                  { id: 'chat', label: 'Só conversa', hotkey: hotkeyBindings.sceneChat },
                  { id: 'brb', label: 'Volto já', hotkey: hotkeyBindings.sceneBrb },
                ] as const
              ).map((scene) => (
                <button
                  key={scene.id}
                  type="button"
                  aria-pressed={activeScene === scene.id}
                  data-testid={`scene-${scene.id}`}
                  title={scene.hotkey ? `${scene.label} (${scene.hotkey})` : scene.label}
                  onClick={() => onSceneChange(scene.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeScene === scene.id
                      ? 'bg-sky-400 text-slate-950'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {scene.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              data-testid="fullscreen-screenshot-btn"
              onClick={onTakeScreenshot}
              aria-label="Capturar Screenshot"
              title={`Capturar Screenshot PNG (${hotkeyBindings.takeScreenshot})`}
              className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="fullscreen-fit-btn"
              onClick={() => onChangeFitMode(fitMode === 'contain' ? 'cover' : 'contain')}
              aria-label={
                fitMode === 'cover'
                  ? 'Alternar ajuste para Contain'
                  : 'Alternar ajuste para Cover'
              }
              title={`Ajuste de tela: ${fitMode === 'cover' ? 'Cover' : 'Contain'} (${hotkeyBindings.toggleFitMode})`}
              className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <Layers className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="fullscreen-replay-btn"
              onClick={onSaveReplayClip}
              aria-label="Salvar Clipe de Replay"
              title={`Salvar Clipe do Replay Instantâneo (${hotkeyBindings.saveReplayClip})`}
              className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <History className="w-4 h-4" aria-hidden="true" />
            </button>

            {/* Botão circular branco central (Conectar / Pausar captura) */}
            <button
              type="button"
              data-testid="fullscreen-primary-capture-btn"
              onClick={onToggleCaptureConnection}
              aria-label={hasSignal ? 'Desconectar Placa de Captura' : 'Conectar Placa de Captura'}
              title={
                hasSignal
                  ? `Desconectar placa (${hotkeyBindings.toggleCaptureConnection})`
                  : `Conectar placa (${hotkeyBindings.toggleCaptureConnection})`
              }
              className="w-10 h-10 rounded-full bg-zinc-100 hover:bg-white text-[#14151D] shadow-md flex items-center justify-center transition-transform active:scale-95 shrink-0 cursor-pointer"
            >
              {hasSignal ? (
                <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 fill-current translate-x-[1px]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              data-testid="fullscreen-record-btn"
              onClick={onToggleRecording}
              aria-label={isRecording ? 'Parar Gravação' : 'Iniciar Gravação'}
              title={
                isRecording
                  ? `Parar gravação (${hotkeyBindings.toggleRecording})`
                  : `Iniciar gravação (${hotkeyBindings.toggleRecording})`
              }
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                isRecording
                  ? 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30'
                  : 'text-zinc-300 hover:text-rose-300 hover:bg-white/[0.08]'
              }`}
            >
              {isRecording ? (
                <Square className="w-3.5 h-3.5 fill-rose-400 text-rose-400" aria-hidden="true" />
              ) : (
                <Circle className="w-3.5 h-3.5 fill-rose-500 text-rose-500" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              data-testid="fullscreen-center-mute-btn"
              onClick={onToggleHdmiMute}
              aria-label={hdmiMuted ? 'Ativar áudio HDMI' : 'Silenciar áudio HDMI'}
              title={`Mutar / Desmutar som (${hotkeyBindings.toggleHdmiMute})`}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                hdmiMuted
                  ? 'text-rose-400 bg-rose-500/15'
                  : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              {hdmiMuted || hdmiGain === 0 ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Linha fina de sessão / sinal igual ao player de referência */}
          <div className="w-full flex items-center gap-2 px-1">
            <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
              {formatUptime(uptimeSec)}
            </span>
            <div className="flex-1 h-[3px] rounded-full bg-white/[0.15] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isRecording
                    ? 'w-full bg-rose-400'
                    : hasSignal
                    ? 'w-full bg-emerald-400/80'
                    : 'w-1/4 bg-zinc-500/60'
                }`}
              />
            </div>
            <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
              {isRecording ? 'REC' : `${effectiveFps}fps`}
            </span>
          </div>
        </div>

        {/* Direita: Chip de Predefinição de filtro, Volume, Reconectar, Tela Cheia e Overlays */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="fullscreen-preset-trigger"
            aria-haspopup="menu"
            aria-expanded={presetsMenuOpen}
            onClick={onTogglePresetsMenu}
            title={`Predefinição ativa: ${activePresetMeta.label} — clique para trocar`}
            className={`inline-flex items-center gap-2 h-8 px-3 rounded-full border text-xs font-medium transition-colors max-w-[152px] cursor-pointer ${
              presetsMenuOpen
                ? 'bg-white/[0.16] border-white/25 text-white'
                : 'bg-white/[0.07] hover:bg-white/[0.13] border-white/[0.1] text-zinc-100'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${
                activeFilterPreset === 'vanilla'
                  ? 'bg-zinc-400'
                  : 'bg-teal-400 shadow-[0_0_8px_rgba(45,212,191,0.75)]'
              }`}
            />
            <span className="truncate">{activePresetMeta.shortLabel}</span>
          </button>

          <div className="hidden md:flex items-center gap-1.5 pl-1">
            <button
              type="button"
              onClick={onToggleHdmiMute}
              aria-label={hdmiMuted ? 'Ativar som da captura' : 'Silenciar som da captura'}
              className={`p-1 rounded transition-colors cursor-pointer ${
                hdmiMuted ? 'text-rose-400' : 'text-zinc-300 hover:text-white'
              }`}
            >
              {hdmiMuted || hdmiGain === 0 ? (
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              aria-label="Volume na tela cheia"
              data-testid="fullscreen-osd-volume-slider"
              min={0}
              max={100}
              value={displayVolume}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (hdmiMuted && next > 0) onToggleHdmiMute();
                onChangeHdmiGain(next);
              }}
              className="w-20 h-1 accent-amber-400 cursor-pointer"
            />
            <span className="text-[11px] font-mono tabular-nums text-zinc-300 w-8 text-right">
              {displayVolume}%
            </span>
          </div>

          <button
            type="button"
            data-testid="fullscreen-reconnect-btn"
            onClick={onForceReconnect}
            disabled={isReconnecting}
            aria-label="Forçar reconexão da placa"
            title={`Forçar reconexão da placa (${hotkeyBindings.forceReconnect})`}
            className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RotateCcw
              className={`w-4 h-4 ${isReconnecting ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            data-testid="fullscreen-exit-btn"
            onClick={onExitFullscreen}
            aria-label="Sair da tela cheia"
            title={`Sair da tela cheia (${hotkeyBindings.toggleFullscreen} ou ESC)`}
            className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <Minimize2 className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="fullscreen-overlays-btn"
            onClick={onToggleOverlaysHidden}
            aria-label={overlaysHidden ? 'Exibir sobreposições' : 'Ocultar sobreposições'}
            title={`${overlaysHidden ? 'Exibir' : 'Ocultar'} sobreposições (${hotkeyBindings.toggleOverlays})`}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              overlaysHidden
                ? 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                : 'text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25'
            }`}
          >
            {overlaysHidden ? (
              <EyeOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Eye className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
