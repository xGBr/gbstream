import React from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Eye,
  EyeOff,
  Gauge,
  HardDrive,
  PanelRightClose,
} from 'lucide-react';
import type { SystemPerformanceMetrics } from '../types/studio';
import { classifyPerformanceLoad, formatMemoryGb } from '../utils/studioLogic';

interface TelemetrySidebarProps {
  metrics: SystemPerformanceMetrics;
  cpuHistory: number[];
  targetFps: number;
  isRecording: boolean;
  isStreamingLive: boolean;
  perfOverlayVisible: boolean;
  onTogglePerfOverlay: () => void;
  onCollapse: () => void;
}

export const TelemetrySidebar: React.FC<TelemetrySidebarProps> = ({
  metrics,
  cpuHistory,
  targetFps,
  isRecording,
  isStreamingLive,
  perfOverlayVisible,
  onTogglePerfOverlay,
  onCollapse,
}) => {
  const load = classifyPerformanceLoad({
    cpuPercent: metrics.cpuPercent,
    memoryPercent: metrics.memoryPercent,
    renderFps: metrics.renderFps,
    targetFps,
  });

  const badgeTone =
    load.level === 'overloaded'
      ? 'bg-rose-500/20 border-rose-500/45 text-rose-300 animate-pulse'
      : load.level === 'elevated'
      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
      : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';

  const cpuBarTone =
    metrics.cpuPercent >= 85
      ? '[&::-webkit-progress-value]:bg-rose-500 [&::-moz-progress-bar]:bg-rose-500'
      : metrics.cpuPercent >= 65
      ? '[&::-webkit-progress-value]:bg-amber-400 [&::-moz-progress-bar]:bg-amber-400'
      : '[&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500';

  const memBarTone =
    metrics.memoryPercent >= 88
      ? '[&::-webkit-progress-value]:bg-rose-500 [&::-moz-progress-bar]:bg-rose-500'
      : metrics.memoryPercent >= 75
      ? '[&::-webkit-progress-value]:bg-amber-400 [&::-moz-progress-bar]:bg-amber-400'
      : '[&::-webkit-progress-value]:bg-sky-400 [&::-moz-progress-bar]:bg-sky-400';

  const points = (cpuHistory.length > 1 ? cpuHistory : [metrics.cpuPercent, metrics.cpuPercent])
    .map((val, idx, arr) => {
      const x = (idx / Math.max(1, arr.length - 1)) * 120;
      const y = 26 - (Math.min(100, Math.max(0, val)) / 100) * 22;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <aside
      aria-label="Barra lateral de telemetria do Studio"
      data-testid="studio-telemetry-sidebar"
      className="w-full lg:w-72 shrink-0 rounded-xl bg-[#12151B] border border-white/[0.08] p-3.5 flex flex-col gap-3 overflow-y-auto"
    >
      {/* Cabeçalho da Telemetria */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <h2 className="text-xs font-semibold text-zinc-100 truncate">
            Telemetria do Studio
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            data-testid="perf-load-badge"
            className={`text-[10px] font-mono px-2 py-0.5 rounded border ${badgeTone}`}
          >
            {load.label}
          </span>
          <button
            type="button"
            data-testid="collapse-telemetry-sidebar"
            onClick={onCollapse}
            aria-label="Ocultar barra lateral de telemetria"
            title="Recolher telemetria"
            className="p-1 rounded-md bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer"
          >
            <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Alerta imediato de sobrecarga */}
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
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{load.hint}</span>
        </div>
      )}

      {/* Monitor de CPU */}
      <section
        aria-label="Uso de CPU"
        data-testid="telemetry-cpu-card"
        className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-3 flex flex-col gap-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
            <Cpu className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            CPU ({metrics.cpuCores} threads)
          </span>
          <span
            data-testid="telemetry-cpu-value"
            className="text-sm font-mono font-semibold tabular-nums text-zinc-100"
          >
            {metrics.cpuPercent}%
          </span>
        </div>

        <progress
          aria-label="Percentual de uso da CPU"
          value={metrics.cpuPercent}
          max={100}
          className={`w-full h-2 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full ${cpuBarTone}`}
        />

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <svg
            viewBox="0 0 120 28"
            className="w-28 h-6 text-emerald-400/80 shrink-0"
            aria-hidden="true"
          >
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={points}
            />
          </svg>
          <span className="text-[10px] text-zinc-500 truncate text-right" title={metrics.cpuModel}>
            {metrics.cpuModel}
          </span>
        </div>
      </section>

      {/* Monitor de Memória RAM */}
      <section
        aria-label="Uso de Memória"
        data-testid="telemetry-ram-card"
        className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-3 flex flex-col gap-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
            <HardDrive className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            Memória RAM
          </span>
          <span
            data-testid="telemetry-ram-value"
            className="text-sm font-mono font-semibold tabular-nums text-zinc-100"
          >
            {metrics.memoryPercent}%
          </span>
        </div>

        <progress
          aria-label="Percentual de uso da Memória RAM"
          value={metrics.memoryPercent}
          max={100}
          className={`w-full h-2 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full ${memBarTone}`}
        />

        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400">
          <span>
            {metrics.memoryTotalMb > 0
              ? `${formatMemoryGb(metrics.memoryUsedMb)} / ${formatMemoryGb(metrics.memoryTotalMb)}`
              : 'Leitura local'}
          </span>
          {metrics.jsHeapUsedMb !== undefined && (
            <span className="text-zinc-500">App {metrics.jsHeapUsedMb} MB</span>
          )}
        </div>
      </section>

      {/* Desempenho da Captura & Frame Pacing */}
      <section
        aria-label="Estabilidade da Captura"
        className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-3 flex flex-col gap-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
            <Gauge className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
            Renderização
          </span>
          <span className="text-xs font-mono tabular-nums text-zinc-200">
            {metrics.renderFps} / {targetFps} fps
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span>Frametime</span>
          <span className="font-mono tabular-nums text-zinc-300">
            {metrics.frameTimeMs.toFixed(1)} ms
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span>Atividade</span>
          <span className="font-mono text-zinc-300">
            {isStreamingLive
              ? 'Live + Captura'
              : isRecording
              ? 'Gravando'
              : 'Monitorando'}
          </span>
        </div>
      </section>

      {/* Controle de Overlay de Performance no Vídeo */}
      <button
        type="button"
        data-testid="toggle-perf-overlay-btn"
        aria-pressed={perfOverlayVisible}
        onClick={onTogglePerfOverlay}
        className={`mt-auto w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
          perfOverlayVisible
            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200 hover:bg-emerald-500/20'
            : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white hover:bg-zinc-800'
        }`}
      >
        {perfOverlayVisible ? (
          <>
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Overlay Ativo no Vídeo</span>
          </>
        ) : (
          <>
            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exibir como Overlay</span>
          </>
        )}
      </button>
    </aside>
  );
};
