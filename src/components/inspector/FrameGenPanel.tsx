import React from 'react';
import {
  AlertTriangle,
  Layers,
  RotateCcw,
} from 'lucide-react';
import type {
  FrameGenMethod,
  FrameGenMultiplier,
} from '../../types/studio';
import {
  DEFAULT_FRAME_GEN_CONFIG,
} from '../../utils/defaultState';

import type { InspectorPanelContext } from './context';
import { SwitchControl, ToggleRow } from './controls';

export const FrameGenPanel: React.FC<{ ctx: InspectorPanelContext }> = ({ ctx }) => {
  const {
    frameGenConfig,
    onUpdateFrameGen,
    onResetFrameGen,
    sourceFps,
    monitorFps,
    frameGenPlan,
  } = ctx;

  return (
    <div className="space-y-4" data-testid="inspector-panel-framegen">
      {/* Cartão Mestre do Frame Gen */}
      <div className="rounded-xl bg-[#0f1625] border border-white/[0.08] p-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
              frameGenConfig.enabled
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-[#0c1220] border-white/[0.08] text-zinc-400'
            }`}
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-zinc-100 leading-tight">
              Frame Gen
            </div>
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
              {frameGenConfig.enabled
                ? `${frameGenPlan.effectiveMultiplier}X · ${frameGenPlan.outputFps} fps (~+${frameGenPlan.estimatedLatencyMs} ms)`
                : 'Aplicado após filtros · Desativado'}
            </p>
          </div>
        </div>
        <SwitchControl
          checked={frameGenConfig.enabled}
          onChange={() =>
            onUpdateFrameGen({ enabled: !frameGenConfig.enabled })
          }
          label="Ativar Frame Gen"
          testId="toggle-framegen-master"
        />
      </div>

      {/* Método de geração */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="framegen-method"
            className="text-xs font-medium text-zinc-200"
          >
            Método de geração
          </label>
        </div>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Movimento compensado estima para onde cada bloco da imagem andou e desenha o quadro intermediário na GPU; Mistura simples só sobrepõe dois quadros (mais leve, com efeito fantasma).
        </p>
        <select
          id="framegen-method"
          data-testid="framegen-method-select"
          value={frameGenConfig.method}
          onChange={(e) =>
            onUpdateFrameGen({ method: e.target.value as FrameGenMethod })
          }
          className="w-full bg-[#0c1220] border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
        >
          <option value="temporal_blend">
            Mistura simples (leve)
          </option>
          <option value="optical_flow_gpu">
            Movimento compensado (GPU)
          </option>
          <option value="external_lossless">
            Lossless Scaling (Janela Externa)
          </option>
        </select>

        {frameGenConfig.method !== 'temporal_blend' && (
          <div className="rounded-lg bg-[#0c1220] border border-white/[0.08] px-2.5 py-2 text-[11px] text-zinc-400 leading-relaxed">
            {frameGenConfig.method === 'optical_flow_gpu'
              ? 'Usa WebGL2 na GPU; se não estiver disponível, cai automaticamente na mistura simples.'
              : 'Neste modo o CapiView não gera quadros. Dica: deixe o CapiView em janela sem borda ou Tela Cheia e aplique o LSFG do Lossless Scaling diretamente sobre a janela de captura.'}
          </div>
        )}
      </div>

      {/* No modo externo o CapiView não gera quadros: multiplicador, switches e qualidade não têm efeito e ficam ocultos */}
      {frameGenConfig.method !== 'external_lossless' && (
        <>
      {/* Multiplicador + Aviso dinâmico de taxa do monitor */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-zinc-200">
              Multiplicador
            </div>
            <div className="text-[11px] text-zinc-400 font-mono tabular-nums">
              Entrada {sourceFps} fps → Alvo {frameGenPlan.outputFps} fps
            </div>
          </div>
          <div className="inline-flex items-center rounded-lg bg-[#0c1220] p-0.5 border border-white/[0.08]">
            {([2, 3, 4] as FrameGenMultiplier[]).map((mult) => {
              const selected = frameGenConfig.multiplier === mult;
              return (
                <button
                  key={mult}
                  type="button"
                  data-testid={`framegen-mult-${mult}`}
                  onClick={() => onUpdateFrameGen({ multiplier: mult })}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                    selected
                      ? 'bg-sky-400 text-slate-950'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {mult}X
                </button>
              );
            })}
          </div>
        </div>

        {frameGenPlan.warningText && (
          <div
            role="status"
            data-testid="framegen-hz-warning"
            className="rounded-lg bg-amber-500/10 border border-amber-500/35 px-2.5 py-2 text-[11px] text-amber-300 leading-snug flex items-start gap-2"
          >
            <AlertTriangle
              className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400"
              aria-hidden="true"
            />
            <span>{frameGenPlan.warningText}</span>
          </div>
        )}
      </div>

      {/* Switches granulares de Frame Gen */}
      <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
        {frameGenConfig.method === 'optical_flow_gpu' && (
        <ToggleRow
          title="Modo Performance"
          description="Usa a busca de movimento mais leve (qualidade Baixa) para poupar a GPU."
          checked={frameGenConfig.performanceMode}
          onChange={() =>
            onUpdateFrameGen({
              performanceMode: !frameGenConfig.performanceMode,
            })
          }
        />
        )}

        <ToggleRow
          title="Multiplicador Adaptativo"
          description={`Trata o multiplicador como teto e limita automaticamente à taxa do monitor (${monitorFps} Hz).`}
          checked={frameGenConfig.adaptiveMultiplier}
          onChange={() =>
            onUpdateFrameGen({
              adaptiveMultiplier: !frameGenConfig.adaptiveMultiplier,
            })
          }
          testId="toggle-framegen-adaptive"
        />

        

        

        
      </div>

      {/* Qualidade da interpolação só existe no Fluxo Óptico GPU; na mistura simples não tem o que ajustar */}
      {frameGenConfig.method === 'optical_flow_gpu' && (
      <div className="rounded-xl bg-[#0f1625] border border-white/[0.08] p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-zinc-200">
            Estimativa de Movimento
          </span>
          <span className="text-[10px] font-mono text-zinc-500">
            Compensação de movimento
          </span>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] text-zinc-400">
            {frameGenConfig.performanceMode
              ? 'Qualidade da interpolação: o Modo Performance usa Baixa'
              : 'Qualidade da interpolação'}
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0b111c] p-1 border border-white/[0.06]">
            {(
              [
                { id: 'low', label: 'Baixa' },
                { id: 'medium', label: 'Média' },
                { id: 'high', label: 'Alta' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={frameGenConfig.performanceMode}
                onClick={() =>
                  onUpdateFrameGen({ motionQuality: opt.id })
                }
                className={`py-1 rounded text-[11px] font-medium transition-colors ${
                  frameGenConfig.performanceMode
                    ? 'cursor-not-allowed opacity-40 text-zinc-400'
                    : 'cursor-pointer'
                } ${
                  frameGenConfig.motionQuality === opt.id && !frameGenConfig.performanceMode
                    ? 'bg-[#243049] text-zinc-50 border border-white/[0.1]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      )}
        </>
      )}

      {/* Ação Redefinir Frame Gen */}
      <div className="flex items-center justify-between pt-1 border-t border-white/[0.08]">
        <span className="text-[11px] text-zinc-500">
          Padrão: Desativado · {DEFAULT_FRAME_GEN_CONFIG.multiplier}X
        </span>
        <button
          type="button"
          data-testid="reset-framegen-btn"
          onClick={onResetFrameGen}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0c1220] border border-white/[0.08] text-[11px] font-medium text-zinc-300 hover:text-white hover:border-white/20 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>Redefinir Frame Gen</span>
        </button>
      </div>
    </div>
  );
};
