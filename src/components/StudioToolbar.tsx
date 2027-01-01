import { RecordingControls } from './RecordingControls';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ClipboardList,
  Download,
  Expand,
  Images,
  Maximize2,
  RefreshCw,
  RotateCcw,
  Shrink,
  SlidersHorizontal,
  Square,
  Usb,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  FilterPresetId,
  FrameGenConfig,
  HotkeyBindings,
  ImageAdjustmentConfig,
  ImagePresetId,
  RecordingConfig,
  VideoFitMode,
} from '../types/studio';
import { FILTER_PRESETS, IMAGE_PRESET_OPTIONS } from '../utils/defaultState';
import { formatUptime, type evaluateFrameGenPlan } from '../utils/studioLogic';
import { useAudioMeterLevels } from '../utils/audioMeterStore';
import CompareControls from './CompareControls';

export interface CaptureDeviceOption {
  deviceId: string;
  label: string;
}

export interface StudioToolbarProps {
  applyImagePreset: (presetId: Exclude<ImagePresetId, 'custom'>) => void;
  devices: CaptureDeviceOption[];
  fitMode: VideoFitMode;
  forceReconnectCapture: () => void | Promise<void>;
  frameGenConfig: FrameGenConfig;
  frameGenPlan: ReturnType<typeof evaluateFrameGenPlan>;
  galleryCount: number;
  handleTakeScreenshot: () => void;
  hasSignal: boolean;
  hdmiGain: number;
  hdmiMuted: boolean;
  hotkeyBindings: HotkeyBindings;
  imageConfig: ImageAdjustmentConfig;
  activeFilterPreset: FilterPresetId;
  isRecording: boolean;
  isReconnecting: boolean;
  lastFileName: string;
  onChangeFitMode: (mode: VideoFitMode) => void;
  onChangeHdmiGain: (gain: number) => void;
  onCopyDiagnostics: () => void;
  onOpenColorSettings: () => void;
  onOpenGallery: () => void;
  onSelectFilterPreset: (presetId: FilterPresetId) => void;
  onToggleHdmiMute: () => void;
  onToggleRecording: () => void;
  isRecordingPaused: boolean;
  recordingBookmarkCount: number;
  onToggleRecordingPause: () => void;
  onAddBookmark: () => void;
  recordedUrl: string | null;
  recordingConfig: RecordingConfig;
  recordingDurationSec: number;
  scanCaptureDevices: (options?: { unlockLabels?: boolean; preferredLabel?: string }) => unknown;
  selectedDeviceId: string;
  setSelectedDeviceId: (id: string) => void;
  /** Só desenha o medidor de volume com a aba de Captura à vista (sem ninguém olhando, ele nem lê o áudio). */
  showMeter: boolean;
  startPhysicalCapture: (deviceId?: string) => unknown;
  toggleCaptureConnection: () => void;
  toggleFullscreen: () => void;
}

const BTN =
  'inline-flex items-center justify-center gap-2 h-9 px-2.5 rounded-lg border text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-60 disabled:cursor-not-allowed';
const BTN_NEUTRAL = `${BTN} bg-white/[0.04] border-white/[0.1] text-zinc-100 hover:bg-white/[0.08]`;
const ICON_BTN =
  'inline-flex items-center justify-center w-8 h-8 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-60';

/** Barrinha fina do nível de áudio da captura; só ela redesenha com o medidor. */
const VolumeMeter: React.FC<{ muted: boolean }> = ({ muted }) => {
  const levels = useAudioMeterLevels();
  return (
    <div
      aria-hidden="true"
      data-testid="toolbar-volume-meter"
      className="h-1 w-20 rounded-full bg-white/[0.08] overflow-hidden"
    >
      <div
        style={{ width: `${muted ? 0 : levels.hdmiPeakPct}%` }}
        className={`h-full transition-[width] duration-75 ${
          levels.hdmiClipping
            ? 'bg-rose-500'
            : levels.hdmiPeakPct > 78
            ? 'bg-gradient-to-r from-sky-400 via-yellow-400 to-rose-500'
            : 'bg-gradient-to-r from-sky-400 to-amber-400'
        }`}
      />
    </div>
  );
};

const FILTERS_MENU_WIDTH = 320;

/** Menu de Filtros: correção de cor da imagem e filtro de imagem, com atalho para os ajustes avançados. */
const FiltersMenu: React.FC<{
  applyImagePreset: StudioToolbarProps['applyImagePreset'];
  imageConfig: ImageAdjustmentConfig;
  activeFilterPreset: FilterPresetId;
  onSelectFilterPreset: (presetId: FilterPresetId) => void;
  onOpenColorSettings: () => void;
  compareHoldHotkey?: string;
  compareSplitHotkey?: string;
  compareDisabledReason?: string | null;
}> = ({
  applyImagePreset,
  imageConfig,
  activeFilterPreset,
  onSelectFilterPreset,
  onOpenColorSettings,
  compareHoldHotkey,
  compareSplitHotkey,
  compareDisabledReason,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);

  // O menu é posicionado em coordenadas da janela (fixed) para nunca sair da tela, mesmo quando
  // a barra quebra de linha e o botão Filtros fica perto da borda esquerda.
  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const place = () => {
      const btn = buttonRef.current;
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      const margin = 8;
      const width = Math.min(FILTERS_MENU_WIDTH, window.innerWidth - margin * 2);
      const left = Math.max(margin, Math.min(r.right - width, window.innerWidth - width - margin));
      const top = r.bottom + 8;
      setPos({ left, top, maxHeight: Math.max(160, window.innerHeight - top - margin) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const row = (selected: boolean) =>
    `w-full flex items-start gap-2 px-2.5 py-2 rounded-lg text-left cursor-pointer transition-colors ${
      selected ? 'bg-sky-400/[0.12] text-white' : 'text-zinc-300 hover:bg-white/[0.06]'
    }`;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        data-testid="studio-filters-btn"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        title="Correção de cor e filtros da imagem"
        className={`${BTN_NEUTRAL} ${open ? '!bg-white/[0.1]' : ''}`}
      >
        <SlidersHorizontal className="w-4 h-4 text-sky-400" aria-hidden="true" />
        <span>Filtros</span>
      </button>

      {open && pos && (
        <div
          role="menu"
          data-testid="studio-filters-menu"
          style={{ left: pos.left, top: pos.top, maxHeight: pos.maxHeight, width: FILTERS_MENU_WIDTH }}
          className="fixed z-40 max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl bg-[#141c2c] border border-white/[0.1] shadow-2xl p-2 space-y-2"
        >
          <div>
            <div className="px-2.5 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Correção de cor
            </div>
            {IMAGE_PRESET_OPTIONS.map((preset) => {
              const selected = imageConfig.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  data-testid={`filters-color-${preset.id}`}
                  title={preset.description}
                  onClick={() => applyImagePreset(preset.id)}
                  className={row(selected)}
                >
                  <span className="w-3.5 h-3.5 mt-0.5 shrink-0 text-sky-400">
                    {selected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                  </span>
                  <span className="text-xs leading-snug">{preset.label}</span>
                </button>
              );
            })}
            {imageConfig.preset === 'custom' && (
              <div className="px-2.5 py-1.5 text-[11px] text-amber-300/90">Personalizado (ajustado à mão)</div>
            )}
          </div>

          <div className="border-t border-white/[0.08] pt-1">
            <div className="px-2.5 pt-1.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Filtro de imagem
            </div>
            {FILTER_PRESETS.map((preset) => {
              const selected = activeFilterPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  data-testid={`filters-preset-${preset.id}`}
                  title={preset.description}
                  onClick={() => onSelectFilterPreset(preset.id)}
                  className={row(selected)}
                >
                  <span className="w-3.5 h-3.5 mt-0.5 shrink-0 text-sky-400">
                    {selected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                  </span>
                  <span className="text-xs leading-snug">{preset.label}</span>
                </button>
              );
            })}
          </div>

          <div className="border-t border-white/[0.08] pt-1">
            <CompareControls
              holdHotkey={compareHoldHotkey}
              splitHotkey={compareSplitHotkey}
              disabledReason={compareDisabledReason}
            />
          </div>

          <button
            type="button"
            data-testid="filters-open-color-settings"
            onClick={() => {
              setOpen(false);
              onOpenColorSettings();
            }}
            className="w-full px-2.5 py-2 rounded-lg border border-white/[0.1] text-xs text-zinc-200 hover:bg-white/[0.06] cursor-pointer"
          >
            Ajustes avançados de cor…
          </button>
        </div>
      )}
    </div>
  );
};

/** Barra de ferramentas da Captura USB: conexão da placa, volume, gravação e atalhos da imagem. */
export const StudioToolbar: React.FC<StudioToolbarProps> = ({
  applyImagePreset,
  devices,
  fitMode,
  forceReconnectCapture,
  frameGenConfig,
  frameGenPlan,
  galleryCount,
  handleTakeScreenshot,
  hasSignal,
  hdmiGain,
  hdmiMuted,
  hotkeyBindings,
  imageConfig,
  activeFilterPreset,
  isRecording,
  isReconnecting,
  lastFileName,
  onChangeFitMode,
  onChangeHdmiGain,
  onCopyDiagnostics,
  onOpenColorSettings,
  onOpenGallery,
  onSelectFilterPreset,
  onToggleHdmiMute,
  onToggleRecording,
  isRecordingPaused,
  recordingBookmarkCount,
  onToggleRecordingPause,
  onAddBookmark,
  recordedUrl,
  recordingConfig,
  recordingDurationSec,
  scanCaptureDevices,
  selectedDeviceId,
  setSelectedDeviceId,
  showMeter,
  startPhysicalCapture,
  toggleCaptureConnection,
  toggleFullscreen,
}) => {
  const volumeOff = hdmiMuted || hdmiGain === 0;
  return (
    <div className="bg-[#161f2e] border-b border-white/[0.07] px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 shrink-0">
      {/* Esquerda: placa, volume e gravação */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0">
        <button
          type="button"
          data-testid="connect-capture-btn"
          onClick={toggleCaptureConnection}
          disabled={isReconnecting}
          title={
            hasSignal
              ? `Parar captura e voltar para a tela inicial (${hotkeyBindings.toggleCaptureConnection})`
              : `Iniciar captura de vídeo e áudio da placa selecionada (${hotkeyBindings.toggleCaptureConnection})`
          }
          className={`${BTN} ${
            hasSignal
              ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-200 hover:bg-rose-500/15 hover:border-rose-500/40 hover:text-rose-100'
              : 'bg-sky-400/10 border-sky-400/55 text-sky-100 hover:bg-sky-400/20'
          }`}
        >
          <Usb className="w-4 h-4" aria-hidden="true" />
          <span>{hasSignal ? 'Desconectar Placa' : 'Conectar Placa'}</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <label htmlFor="capture-device-select" className="text-[13px] text-zinc-400 whitespace-nowrap">
            Placa de Captura:
          </label>
          {devices.length > 0 ? (
            <select
              id="capture-device-select"
              data-testid="capture-device-select"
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
              className="h-9 bg-white/[0.04] border border-white/[0.1] rounded-lg px-2.5 text-[13px] text-zinc-100 max-w-[170px] 2xl:max-w-[280px] truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
            >
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId} className="bg-[#141c2c]">
                  {d.label}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-[13px] text-zinc-500 whitespace-nowrap">nenhuma encontrada</span>
          )}
          <button
            type="button"
            data-testid="refresh-devices-btn"
            onClick={() => scanCaptureDevices({ unlockLabels: true })}
            aria-label="Atualizar e identificar nomes das placas de captura"
            title="Atualizar lista e identificar nomes reais das placas de captura"
            className={ICON_BTN}
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="force-reconnect-btn"
            onClick={forceReconnectCapture}
            disabled={isReconnecting}
            aria-label={isReconnecting ? 'Reconectando…' : 'Forçar reconexão'}
            title={`${isReconnecting ? 'Reconectando…' : 'Forçar reconexão'}: reinicia o sinal USB/HDMI da placa de captura (${hotkeyBindings.forceReconnect})`}
            className={`${ICON_BTN} !text-amber-300 hover:!bg-amber-400/12`}
          >
            <RotateCcw className={`w-4 h-4 ${isReconnecting ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="copy-diagnostics-btn"
            onClick={onCopyDiagnostics}
            aria-label="Copiar diagnóstico"
            title="Copiar diagnóstico (versão, placa, sinal e FPS) para colar no suporte"
            className={ICON_BTN}
          >
            <ClipboardList className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <span aria-hidden="true" className="hidden lg:inline-block h-6 w-px bg-white/[0.1]" />

        {/* Volume da captura */}
        <div data-testid="toolbar-volume" className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="toolbar-volume-mute"
            onClick={onToggleHdmiMute}
            aria-label={volumeOff ? 'Ativar som da captura' : 'Silenciar som da captura'}
            title={`${volumeOff ? 'Ativar' : 'Silenciar'} o som da captura (${hotkeyBindings.toggleHdmiMute})`}
            className={`${ICON_BTN} ${volumeOff ? '!text-rose-400' : '!text-zinc-200'}`}
          >
            {volumeOff ? (
              <VolumeX className="w-[18px] h-[18px]" aria-hidden="true" />
            ) : (
              <Volume2 className="w-[18px] h-[18px]" aria-hidden="true" />
            )}
          </button>
          <div className="flex flex-col gap-1.5">
            <input
              type="range"
              data-testid="toolbar-volume-slider"
              aria-label="Volume da captura"
              min={0}
              max={100}
              value={hdmiMuted ? 0 : hdmiGain}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (hdmiMuted && next > 0) onToggleHdmiMute();
                onChangeHdmiGain(next);
              }}
              className="w-20 h-1 accent-sky-400 cursor-pointer"
            />
            {showMeter ? <VolumeMeter muted={hdmiMuted} /> : <div className="h-1 w-20" />}
          </div>
          <span className="text-[11px] font-mono tabular-nums text-zinc-400 w-8 text-right">
            {hdmiMuted ? '0%' : `${hdmiGain}%`}
          </span>
        </div>

        <span aria-hidden="true" className="hidden lg:inline-block h-6 w-px bg-white/[0.1]" />

        <button
          type="button"
          data-testid="studio-record-btn"
          onClick={onToggleRecording}
          title={
            isRecording
              ? `Parar gravação local (${hotkeyBindings.toggleRecording})`
              : `Iniciar gravação local em ${recordingConfig.format.toUpperCase()} (${hotkeyBindings.toggleRecording})`
          }
          className={`${BTN} ${
            isRecording
              ? 'bg-rose-500/25 border-rose-500/70 text-rose-50 shadow-[0_0_14px_rgba(242,56,88,0.25)] hover:bg-rose-500/35'
              : 'bg-rose-500/10 border-rose-500/50 text-rose-50 hover:bg-rose-500/20'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="w-3 h-3 fill-rose-400 text-rose-400" aria-hidden="true" />
              <span>Parar</span>
              <span className="font-mono text-[12px] tabular-nums text-rose-200 pl-2 border-l border-rose-400/30">
                {formatUptime(recordingDurationSec)}
                {isRecordingPaused && <span className="ml-1.5 text-amber-200">PAUSADA</span>}
              </span>
            </>
          ) : (
            <>
              <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-rose-500" />
              <span>Gravar</span>
            </>
          )}
        </button>

        {isRecording && (
          <RecordingControls
            compact
            idPrefix="studio-rec"
            isPaused={isRecordingPaused}
            bookmarkCount={recordingBookmarkCount}
            onTogglePause={onToggleRecordingPause}
            onAddBookmark={onAddBookmark}
            pauseHotkey={hotkeyBindings.toggleRecordingPause}
            bookmarkHotkey={hotkeyBindings.addBookmark}
          />
        )}

        <button
          type="button"
          data-testid="studio-screenshot-btn"
          onClick={handleTakeScreenshot}
          title={`Tirar screenshot em PNG (${hotkeyBindings.takeScreenshot})`}
          className={BTN_NEUTRAL}
        >
          <Camera className="w-4 h-4 text-sky-400" aria-hidden="true" />
          <span className="hidden 2xl:inline">Screenshot</span>
        </button>
      </div>

      {/* Direita: enquadramento, tela cheia, Galeria e Filtros */}
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {frameGenConfig.enabled && (
          <span
            data-testid="toolbar-framegen-readout"
            title="Frame Gen ativo"
            className="px-2 py-1 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-[11px] font-mono font-semibold text-emerald-300 whitespace-nowrap"
          >
            FG {frameGenPlan.effectiveMultiplier}X · {frameGenPlan.outputFps}fps
          </span>
        )}

        {recordedUrl && (
          <a
            href={recordedUrl}
            download={lastFileName || `capiview-captura.${recordingConfig.format}`}
            className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg text-xs font-medium bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>.{recordingConfig.format}</span>
          </a>
        )}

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
          className={BTN_NEUTRAL}
        >
          {fitMode === 'cover' ? (
            <Shrink className="w-4 h-4 text-emerald-300" aria-hidden="true" />
          ) : (
            <Expand className="w-4 h-4 text-zinc-200" aria-hidden="true" />
          )}
          <span className="hidden 2xl:inline">{fitMode === 'cover' ? 'Preencher' : 'Ajustar'}</span>
        </button>

        <button
          type="button"
          data-testid="studio-fullscreen-btn"
          onClick={toggleFullscreen}
          title={`Jogar em Tela Cheia (${hotkeyBindings.toggleFullscreen} ou F)`}
          className={BTN_NEUTRAL}
        >
          <Maximize2 className="w-4 h-4 text-amber-300" aria-hidden="true" />
          <span className="hidden 2xl:inline">Tela Cheia</span>
        </button>

        <button
          type="button"
          data-testid="studio-gallery-btn"
          onClick={onOpenGallery}
          title="Abrir a Galeria de capturas"
          className={BTN_NEUTRAL}
        >
          <Images className="w-4 h-4 text-zinc-200" aria-hidden="true" />
          <span>Galeria</span>
          {galleryCount > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/35 text-[10px] font-mono tabular-nums text-amber-200 leading-none">
              {galleryCount}
            </span>
          )}
        </button>

        <FiltersMenu
          applyImagePreset={applyImagePreset}
          imageConfig={imageConfig}
          activeFilterPreset={activeFilterPreset}
          onSelectFilterPreset={onSelectFilterPreset}
          onOpenColorSettings={onOpenColorSettings}
          compareHoldHotkey={hotkeyBindings.compareOriginal}
          compareSplitHotkey={hotkeyBindings.toggleCompareSplit}
          compareDisabledReason={
            !hasSignal
              ? 'Sem imagem da placa para comparar.'
              : isRecording
              ? 'O comparador fica desligado durante a gravação.'
              : null
          }
        />
      </div>
    </div>
  );
};
