import React from 'react';
import {
  Camera,
  ClipboardList,
  Download,
  Expand,
  History,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  RotateCcw,
  Save,
  Shrink,
} from 'lucide-react';
import type {
  FrameGenConfig,
  HotkeyBindings,
  ImageAdjustmentConfig,
  ImagePresetId,
  RecordingConfig,
  StudioEnhancementsConfig,
  VideoFitMode,
} from '../types/studio';
import {
  IMAGE_PRESET_OPTIONS,
} from '../utils/defaultState';
import {
  type SignalInfo,
  type evaluateFrameGenPlan,
} from '../utils/studioLogic';

export interface CaptureDeviceOption {
  deviceId: string;
  label: string;
}
type DeviceOption = CaptureDeviceOption;

export interface StudioTopBarProps {
  applyImagePreset: (presetId: Exclude<ImagePresetId, 'custom'>) => void;
  canvasDims: { width: number; height: number };
  devices: DeviceOption[];
  effectiveFps: number;
  enhancements: StudioEnhancementsConfig;
  fitMode: VideoFitMode;
  forceReconnectCapture: () => void | Promise<void>;
  frameGenConfig: FrameGenConfig;
  frameGenPlan: ReturnType<typeof evaluateFrameGenPlan>;
  handleSaveInstantReplay: () => void;
  handleTakeScreenshot: () => void;
  hasSignal: boolean;
  hdrEnabled: boolean;
  hdrSupport: { supported: boolean; label: string };
  hotkeyBindings: HotkeyBindings;
  imageConfig: ImageAdjustmentConfig;
  isReconnecting: boolean;
  lastFileName: string;
  measuredSourceFps: number;
  onChangeFitMode: (mode: VideoFitMode) => void;
  onToggleTelemetrySidebar: (() => void) | undefined;
  onUpdateEnhancements: (patch: Partial<StudioEnhancementsConfig>) => void;
  recordedUrl: string | null;
  recordingConfig: RecordingConfig;
  scanCaptureDevices: (options?: { unlockLabels?: boolean; preferredLabel?: string }) => unknown;
  selectedDeviceId: string;
  setSelectedDeviceId: (id: string) => void;
  signalInfo: SignalInfo | null;
  startPhysicalCapture: (deviceId?: string) => unknown;
  telemetrySidebarOpen: boolean | undefined;
  toggleCaptureConnection: () => void;
  toggleFullscreen: () => void;
  onCopyDiagnostics: () => void;
}

/** Barra superior do Studio: conexão da placa, sinal, filtros, captura e atalhos. */
export const StudioTopBar: React.FC<StudioTopBarProps> = ({
  applyImagePreset,
  canvasDims,
  devices,
  effectiveFps,
  enhancements,
  fitMode,
  forceReconnectCapture,
  frameGenConfig,
  frameGenPlan,
  handleSaveInstantReplay,
  handleTakeScreenshot,
  hasSignal,
  hdrEnabled,
  hdrSupport,
  hotkeyBindings,
  imageConfig,
  isReconnecting,
  lastFileName,
  measuredSourceFps,
  onChangeFitMode,
  onToggleTelemetrySidebar,
  onUpdateEnhancements,
  recordedUrl,
  recordingConfig,
  scanCaptureDevices,
  selectedDeviceId,
  setSelectedDeviceId,
  signalInfo,
  startPhysicalCapture,
  telemetrySidebarOpen,
  toggleCaptureConnection,
  toggleFullscreen,
  onCopyDiagnostics,
}) => {
  return (
    <div className="h-11 bg-[#0B0F17] border-b border-white/[0.08] px-3 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
      {/* Esquerda: Placa de Captura + Especificações de sinal limpas */}
      <div className="flex items-center gap-1.5 min-w-0 shrink-0">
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
          aria-label={isReconnecting ? 'Reconectando…' : 'Forçar reconexão'}
          title={`${isReconnecting ? 'Reconectando…' : 'Forçar reconexão'}: reinicia o sinal USB/HDMI da placa de captura (${hotkeyBindings.forceReconnect})`}
          className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-[#090C11] border border-amber-500/30 text-xs font-medium text-amber-200 hover:bg-amber-500/12 hover:border-amber-400/55 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <RotateCcw
            className={`w-3.5 h-3.5 ${isReconnecting ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
        </button>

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

        <button
          type="button"
          data-testid="copy-diagnostics-btn"
          onClick={onCopyDiagnostics}
          aria-label="Copiar diagnóstico"
          title="Copiar diagnóstico (versão, placa, sinal e FPS) para colar no suporte"
          className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
        >
          <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        <span
          aria-hidden="true"
          className="hidden md:inline-block h-4 w-px bg-white/[0.08] mx-0.5 shrink-0"
        />

        <div
          data-testid="studio-signal-spec"
          className="hidden md:flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-zinc-400 whitespace-nowrap"
        >
          {hasSignal ? (
            <>
              <span
                className="text-zinc-200"
                title={
                  signalInfo
                    ? `Sinal da placa: ${signalInfo.width}×${signalInfo.height}. Saída (preview, print e gravação): ${canvasDims.width}×${canvasDims.height}`
                    : `Saída: ${canvasDims.width}×${canvasDims.height} (a placa não informou o tamanho do sinal)`
                }
              >
                {signalInfo ? `${signalInfo.width}×${signalInfo.height}` : `${canvasDims.width}×${canvasDims.height}`}
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span title="Quadros novos por segundo recebidos da placa">
                {measuredSourceFps > 0 ? measuredSourceFps : effectiveFps}fps
              </span>
            </>
          ) : (
            <span
              className="text-zinc-500"
              title={`Sem sinal da placa. Configurado: ${canvasDims.width}×${canvasDims.height} a ${effectiveFps} fps`}
            >
              Sem sinal
            </span>
          )}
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

  );
};
