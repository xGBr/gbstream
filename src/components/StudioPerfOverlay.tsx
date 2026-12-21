import { AlertTriangle, Cpu, HardDrive } from 'lucide-react';
import type { SystemPerformanceMetrics } from '../types/studio';
import { classifyPerformanceLoad, formatMemoryGb } from '../utils/studioLogic';

interface StudioPerfOverlayProps {
  perfMetrics: SystemPerformanceMetrics;
  effectiveFps: number;
  monitorFps: number;
  hasSignal: boolean;
  isRecording: boolean;
  frameGenEnabled: boolean;
  frameGenMultiplier: number;
  frameGenOutputFps: number;
  measuredSourceFps: number;
}

/** Overlay de desempenho (CPU / RAM / FPS / Frame Gen) sobre o vídeo, extraído do PreviewCanvas. */
export function StudioPerfOverlay({
  perfMetrics,
  effectiveFps,
  monitorFps,
  hasSignal,
  isRecording,
  frameGenEnabled,
  frameGenMultiplier,
  frameGenOutputFps,
  measuredSourceFps,
}: StudioPerfOverlayProps) {
  const load = classifyPerformanceLoad({
    cpuPercent: perfMetrics.cpuPercent,
    memoryPercent: perfMetrics.memoryPercent,
    renderFps: perfMetrics.renderFps,
    targetFps: effectiveFps,
    monitorFps,
    isCaptureActive: hasSignal || isRecording,
    trusted: perfMetrics.source === 'host',
  });
  const trustedSystem = perfMetrics.source === 'host';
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
      className={`pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-md backdrop-blur-md border text-[11px] font-mono tabular-nums transition-colors ${frameTone}`}
    >
      <span className="inline-flex items-center gap-1">
        <Cpu className="w-3 h-3 text-emerald-400" aria-hidden="true" />
        <span
          title={
            trustedSystem
              ? 'Uso de CPU do computador (média da última leitura)'
              : 'Leitura do sistema indisponível'
          }
        >
          CPU {trustedSystem ? `${perfMetrics.cpuPercent}%` : '—'}
        </span>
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
        <HardDrive className="w-3 h-3 text-sky-400" aria-hidden="true" />
        <span>RAM {trustedSystem ? `${perfMetrics.memoryPercent}%` : '—'}</span>
      </span>
      <span aria-hidden="true" className="text-zinc-600">·</span>
      {hasSignal || isRecording ? (
        <span
          className="text-zinc-300"
          title="Taxa em que o app redesenha o preview (limitada pela taxa do monitor). Não é o FPS do jogo."
        >
          tela {perfMetrics.renderFps} fps
        </span>
      ) : (
        <span className="text-zinc-500">sem sinal</span>
      )}
      {frameGenEnabled && (
        <>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span className="text-emerald-300">
            FG {frameGenMultiplier}X ({frameGenOutputFps}fps)
          </span>
        </>
      )}
      {measuredSourceFps > 0 && (
        <>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span title="Quadros novos por segundo recebidos da placa de captura">
            fonte {measuredSourceFps} fps
          </span>
        </>
      )}
      {load.level !== 'normal' && (
        <>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide">
            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
            <span>{load.label}</span>
          </span>
        </>
      )}
    </div>
  );
}
