import React from 'react';
import { ShutterSoundToggle } from './ShutterSoundToggle';
import {
  Activity,
  AlertTriangle,
  Camera,
  Cpu,
  Gauge,
  HardDrive,
  Keyboard,
  Monitor,
  RotateCcw,
} from 'lucide-react';
import type {
  FacecamCorner,
} from '../../types/studio';
import {
  HOTKEY_ACTION_LABELS,
} from '../../utils/defaultState';
import {
  formatMemoryGb,
 
} from '../../utils/studioLogic';

import type { InspectorPanelContext } from './context';
import { ToggleRow } from './controls';

export const DisplayPanel: React.FC<{ ctx: InspectorPanelContext }> = ({ ctx }) => {
  const {
    enhancements,
    onUpdateEnhancements,
    frameGenConfig,
    fitMode,
    onChangeFitMode,
    hdrEnabled,
    hdrSupport,
    onToggleHdr,
    metrics,
    isRecording,
    hasCaptureSignal,
    perfOverlayVisible,
    onTogglePerfOverlay,
    systemOptions,
    onUpdateSystemOptions,
    globalHotkeyStatus,
    onEnterCompactMode,
    facecamConfig,
    facecamStatus,
    videoDevices,
    onUpdateFacecam,
    onResetFacecam,
    hotkeyBindings,
    onResetHotkeys,
    onOpenShortcutsModal,
    recordingHotkeyAction,
    setRecordingHotkeyAction,
    hotkeyNotice,
    setHotkeyNotice,
    effectivePreviewTargetFps,
    load,
    hostMetrics,
    cpuLabel,
    memLabel,
    badgeTone,
    cpuBarTone,
    memBarTone,
    sparklinePoints,
  } = ctx;

  return (
    <div className="space-y-4" data-testid="inspector-panel-display">
      {/* Opções de exibição */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
          <Monitor
            className="w-3.5 h-3.5 text-zinc-300"
            aria-hidden="true"
          />
          <span>Exibição &amp; Enquadramento</span>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0c1220] p-1 border border-white/[0.08]">
          <button
            type="button"
            onClick={() => onChangeFitMode('contain')}
            className={`py-1.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
              fitMode === 'contain'
                ? 'bg-[#243049] text-zinc-50 border border-white/[0.1]'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Ajustar (Contain)
          </button>
          <button
            type="button"
            onClick={() => onChangeFitMode('cover')}
            className={`py-1.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
              fitMode === 'cover'
                ? 'bg-[#243049] text-zinc-50 border border-white/[0.1]'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Preencher (Cover)
          </button>
        </div>

        <ToggleRow
          title="Cores amplas (Display-P3) · só no preview"
          description={
            hdrSupport.supported
              ? 'Mostra o preview em Display-P3. A gravação continua em SDR.'
              : `${hdrSupport.label} — ative HDR no sistema para liberar.`
          }
          checked={hdrEnabled && hdrSupport.supported}
          disabled={!hdrSupport.supported}
          onChange={onToggleHdr}
        />

        <ToggleRow
          title="Grade de Enquadramento (Terços)"
          description="Exibe guias sutis 3×3 sobre o preview para alinhar câmera e HUD."
          checked={enhancements.showSafeGrid}
          onChange={() =>
            onUpdateEnhancements({
              showSafeGrid: !enhancements.showSafeGrid,
            })
          }
          testId="toggle-safe-grid"
        />

        <ToggleRow
          title="Espelhar Horizontalmente"
          description="Inverte o vídeo na horizontal (útil para câmera USB ou captura espelhada)."
          checked={enhancements.mirrorHorizontal}
          onChange={() =>
            onUpdateEnhancements({
              mirrorHorizontal: !enhancements.mirrorHorizontal,
            })
          }
          testId="toggle-mirror-horizontal"
        />

        <div className="rounded-lg bg-[#0c1220] border border-white/[0.06] p-2.5 space-y-2" data-testid="retro-section">
          <div className="text-xs font-semibold text-zinc-100">Modo retrô</div>
          <ToggleRow
            title="Escala inteira (pixels nítidos)"
            description="Amplia a imagem só por 2×, 3×, 4×… sem borrar os pixels. Sobram faixas pretas nas bordas. Ideal para consoles clássicos."
            checked={enhancements.integerScaling}
            onChange={() => onUpdateEnhancements({ integerScaling: !enhancements.integerScaling })}
            testId="toggle-integer-scaling"
          />
          {enhancements.integerScaling && frameGenConfig.enabled && (
            <p className="text-[11px] text-amber-300 leading-snug" data-testid="retro-framegen-note">
              A geração de quadros está ligada e tem prioridade: a escala inteira só vale com ela desligada.
            </p>
          )}
          <div className={enhancements.integerScaling ? '' : 'opacity-50'}>
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="scanlines-slider" className="text-zinc-300">
                Linhas de varredura
              </label>
              <span className="font-mono tabular-nums text-zinc-300">
                {enhancements.scanlines === 0 ? 'desligadas' : `${enhancements.scanlines}%`}
              </span>
            </div>
            <input
              id="scanlines-slider"
              data-testid="scanlines-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={enhancements.scanlines}
              disabled={!enhancements.integerScaling}
              onChange={(e) => onUpdateEnhancements({ scanlines: Number(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer disabled:cursor-not-allowed"
            />
            <p className="text-[11px] text-zinc-500 leading-snug mt-1">
              Linhas escuras sutis entre as linhas do jogo. Só aparecem quando cada linha da imagem
              ganha 2 ou mais pixels na tela (sinais de 480p ou menos). Em 1080p não há o que marcar.
            </p>
          </div>
        </div>

        <ToggleRow
          title="Overlay de Performance no Vídeo"
          description="Exibe barra compacta de CPU, RAM e FPS no canto superior esquerdo do vídeo."
          checked={perfOverlayVisible}
          onChange={onTogglePerfOverlay}
          testId="toggle-perf-overlay-btn"
        />
      </div>

      {/* Janela e sistema */}
      <div
        data-testid="system-options-section"
        className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2.5"
      >
        <span className="text-xs font-semibold text-zinc-100">Janela e sistema</span>

        <ToggleRow
          title="Manter a tela ligada"
          description="Impede o monitor de apagar enquanto a placa entrega imagem, mesmo sem mexer no mouse ou teclado."
          checked={systemOptions.keepAwake}
          onChange={() => onUpdateSystemOptions({ keepAwake: !systemOptions.keepAwake })}
          testId="toggle-keep-awake"
        />

        <ToggleRow
          title="Janela sempre no topo"
          description="Mantém o CapiView por cima das outras janelas."
          checked={systemOptions.alwaysOnTop}
          onChange={() => onUpdateSystemOptions({ alwaysOnTop: !systemOptions.alwaysOnTop })}
          testId="toggle-always-on-top"
        />

        <ToggleRow
          title="Atalhos globais"
          description="Gravar, screenshot, mudo, volume, tradução, mini-player e sempre no topo funcionam com qualquer programa em foco. Só no app instalado."
          checked={systemOptions.globalHotkeys}
          onChange={() => onUpdateSystemOptions({ globalHotkeys: !systemOptions.globalHotkeys })}
          testId="toggle-global-hotkeys"
        />
        {globalHotkeyStatus ? (
          <p data-testid="global-hotkey-status" className="text-[11px] text-rose-300 leading-snug">
            {globalHotkeyStatus}
          </p>
        ) : null}

        <button
          type="button"
          data-testid="enter-compact-btn"
          onClick={onEnterCompactMode}
          className="w-full px-3 py-2 rounded-lg bg-[#1a2334] hover:bg-[#243049] border border-white/[0.08] text-xs font-medium text-zinc-100 cursor-pointer"
        >
          Abrir mini-player ({hotkeyBindings.toggleCompactMode})
        </button>
      </div>

      {/* Facecam Picture-in-Picture */}
      <div
        data-testid="facecam-pip-section"
        className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
            <Camera className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            Facecam (Picture-in-Picture)
          </span>
          <button
            type="button"
            data-testid="reset-facecam-btn"
            onClick={onResetFacecam}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0c1220] border border-white/[0.08] text-[10px] text-zinc-400 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
            <span>Redefinir</span>
          </button>
        </div>

        <ToggleRow
          title="Ativar Câmera sobre o Vídeo"
          description="Sobrepõe sua webcam em um canto da captura com bordas arredondadas."
          checked={facecamConfig.enabled}
          onChange={() =>
            onUpdateFacecam({ enabled: !facecamConfig.enabled })
          }
          testId="toggle-facecam-pip"
        />

        {facecamConfig.enabled && (
          <div className="space-y-2.5 pt-1 border-t border-white/[0.06]">
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">Dispositivo de Webcam</span>
              <select
                aria-label="Selecionar webcam da Facecam"
                value={facecamConfig.deviceId}
                onChange={(e) => onUpdateFacecam({ deviceId: e.target.value })}
                className="w-full bg-[#0c1220] border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-zinc-100 cursor-pointer"
              >
                <option value="">Webcam Padrão do Sistema</option>
                {videoDevices.map((dev) => (
                  <option key={dev.deviceId} value={dev.deviceId}>
                    {dev.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1">
              <span className="text-[11px] text-zinc-400">Posição (Canto)</span>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { id: 'top-left', label: 'Superior Esq.' },
                    { id: 'top-right', label: 'Superior Dir.' },
                    { id: 'bottom-left', label: 'Inferior Esq.' },
                    { id: 'bottom-right', label: 'Inferior Dir.' },
                  ] as Array<{ id: FacecamCorner; label: string }>
                ).map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => onUpdateFacecam({ corner: pos.id })}
                    className={`py-1 rounded text-[10px] font-medium border cursor-pointer ${
                      facecamConfig.corner === pos.id
                        ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                        : 'bg-[#0c1220] border-white/[0.06] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-zinc-400">Tamanho</span>
                  <span className="font-mono text-zinc-200">
                    {facecamConfig.sizePercent}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Tamanho da Facecam"
                  min={14}
                  max={38}
                  step={2}
                  value={facecamConfig.sizePercent}
                  onChange={(e) =>
                    onUpdateFacecam({ sizePercent: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-zinc-400">Cantos</span>
                  <span className="font-mono text-zinc-200">
                    {facecamConfig.borderRadiusPx}px
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Arredondamento da Facecam"
                  min={0}
                  max={32}
                  step={2}
                  value={facecamConfig.borderRadiusPx}
                  onChange={(e) =>
                    onUpdateFacecam({ borderRadiusPx: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={facecamConfig.mirror}
                  onChange={(e) => onUpdateFacecam({ mirror: e.target.checked })}
                  className="w-3.5 h-3.5 accent-amber-400 cursor-pointer"
                />
                <span>Espelhar câmera</span>
              </label>

              <div className="flex items-center gap-1">
                {['#ff9d24', '#12cfe0', '#22C55E', '#F4F4F5'].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onUpdateFacecam({ borderColor: hex })}
                    aria-label={`Cor da borda ${hex}`}
                    style={{ backgroundColor: hex }}
                    className={`w-4 h-4 rounded-full border cursor-pointer ${
                      facecamConfig.borderColor === hex
                        ? 'border-white scale-110'
                        : 'border-black/50 opacity-75'
                    }`}
                  />
                ))}
              </div>
            </div>

            {facecamStatus && (
              <p className="text-[10px] text-zinc-400 leading-relaxed">
                {facecamStatus}
              </p>
            )}
          </div>
        )}
      </div>

      <ShutterSoundToggle />

      {/* Atalhos Globais de Teclado (Hotkeys) */}
      <div
        data-testid="hotkeys-section"
        className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
            <Keyboard className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            Atalhos de Teclado
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="reset-hotkeys-btn"
              onClick={() => {
                setRecordingHotkeyAction(null);
                setHotkeyNotice(null);
                onResetHotkeys();
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0c1220] border border-white/[0.08] text-[10px] text-zinc-400 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Redefinir</span>
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {HOTKEY_ACTION_LABELS.filter((item) => item.featuredInSidebar).map((item) => {
            const isListening = recordingHotkeyAction === item.id;
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 text-[11px]"
              >
                <span className="text-zinc-300 truncate" title={item.description}>
                  {item.label}
                </span>
                <button
                  type="button"
                  data-testid={`hotkey-btn-${item.id}`}
                  onClick={() => {
                    setHotkeyNotice(null);
                    setRecordingHotkeyAction(isListening ? null : item.id);
                  }}
                  className={`px-2 py-0.5 rounded font-mono text-[10px] border transition-colors shrink-0 cursor-pointer ${
                    isListening
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200 animate-pulse'
                      : 'bg-[#0c1220] border-white/[0.1] text-zinc-200 hover:border-cyan-400/50'
                  }`}
                >
                  {isListening ? 'Pressione...' : hotkeyBindings[item.id]}
                </button>
              </div>
            );
          })}
        </div>

        {hotkeyNotice && (
          <p className="text-[10px] text-amber-300 leading-snug">
            {hotkeyNotice}
          </p>
        )}

        {onOpenShortcutsModal && (
          <button
            type="button"
            data-testid="sidebar-open-shortcuts-modal-btn"
            onClick={onOpenShortcutsModal}
            className="w-full py-1.5 px-2.5 rounded-lg bg-[#0c1220] hover:bg-[#111827] border border-white/[0.1] hover:border-amber-400/40 text-[11px] font-medium text-amber-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ver todos ({HOTKEY_ACTION_LABELS.length}) & Perfis de Mercado</span>
          </button>
        )}
      </div>

      {/* Telemetria Completa do Sistema */}
      <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Activity
              className="w-3.5 h-3.5 text-emerald-400"
              aria-hidden="true"
            />
            <h3 className="text-xs font-semibold text-zinc-100">
              Monitor de Performance
            </h3>
          </div>
          <span
            data-testid="perf-load-badge"
            className={`text-[10px] font-mono px-2 py-0.5 rounded border ${badgeTone}`}
          >
            {load.label}
          </span>
        </div>

        {load.level !== 'normal' && (
          <div
            role="status"
            data-testid="perf-overload-alert"
            className={`rounded-lg border p-2.5 text-[11px] flex items-start gap-2 leading-snug ${
              load.level === 'overloaded'
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
            }`}
          >
            <AlertTriangle
              className="w-3.5 h-3.5 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{load.hint}</span>
          </div>
        )}

        {/* CPU Card */}
        <section
          aria-label="Uso de CPU"
          data-testid="telemetry-cpu-card"
          className="rounded-lg bg-[#0c1220] border border-white/[0.06] p-2.5 flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
              <Cpu
                className="w-3.5 h-3.5 text-emerald-400"
                aria-hidden="true"
              />
              CPU ({metrics.cpuCores} threads)
            </span>
            <span
              data-testid="telemetry-cpu-value"
              className="text-xs font-mono font-semibold tabular-nums text-zinc-100"
            >
              {cpuLabel}
            </span>
          </div>

          <progress
            aria-label="Percentual de uso da CPU"
            value={hostMetrics ? metrics.cpuPercent : 0}
            max={100}
            className={`w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-[#1a2334] [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full ${cpuBarTone}`}
          />

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <svg
              viewBox="0 0 120 28"
              className="w-24 h-5 text-emerald-400/80 shrink-0"
              aria-hidden="true"
            >
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={sparklinePoints}
              />
            </svg>
            <span
              className="text-[10px] text-zinc-500 truncate text-right"
              title={metrics.cpuModel}
            >
              {metrics.cpuModel}
            </span>
          </div>
        </section>

        {/* RAM Card */}
        <section
          aria-label="Uso de Memória"
          data-testid="telemetry-ram-card"
          className="rounded-lg bg-[#0c1220] border border-white/[0.06] p-2.5 flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
              <HardDrive
                className="w-3.5 h-3.5 text-sky-400"
                aria-hidden="true"
              />
              Memória RAM
            </span>
            <span
              data-testid="telemetry-ram-value"
              className="text-xs font-mono font-semibold tabular-nums text-zinc-100"
            >
              {memLabel}
            </span>
          </div>

          <progress
            aria-label="Percentual de uso da Memória RAM"
            value={hostMetrics ? metrics.memoryPercent : 0}
            max={100}
            className={`w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-[#1a2334] [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full ${memBarTone}`}
          />

          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400">
            <span>
              {metrics.memoryTotalMb > 0
                ? `${formatMemoryGb(metrics.memoryUsedMb)} / ${formatMemoryGb(metrics.memoryTotalMb)}`
                : 'Leitura local'}
            </span>
            {metrics.jsHeapUsedMb !== undefined && (
              <span className="text-zinc-500">
                App {metrics.jsHeapUsedMb} MB
              </span>
            )}
          </div>
        </section>

        {/* Renderização */}
        <section
          aria-label="Estabilidade da Captura"
          className="rounded-lg bg-[#0c1220] border border-white/[0.06] p-2.5 flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
              <Gauge
                className="w-3.5 h-3.5 text-sky-400"
                aria-hidden="true"
              />
              Renderização
            </span>
            <span className="text-xs font-mono tabular-nums text-zinc-200">
              {metrics.renderFps} / {effectivePreviewTargetFps} fps
            </span>
          </div>
          <div className="text-[10px] text-zinc-500 -mt-1.5">
            Taxa em que o app redesenha o preview (limitada pela taxa do monitor). Não é o
            FPS do jogo.
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Frametime</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {metrics.frameTimeMs.toFixed(1)} ms
            </span>
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Origem</span>
            <span className="font-mono text-zinc-300">
              {metrics.source === 'host'
                ? 'Sistema (CPU/RAM reais)'
                : 'Navegador (estimativa)'}
            </span>
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Atividade</span>
            <span className="font-mono text-zinc-300">
              {isRecording
                ? 'Gravando'
                : hasCaptureSignal
                ? 'Capturando vídeo'
                : 'Em espera'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};
