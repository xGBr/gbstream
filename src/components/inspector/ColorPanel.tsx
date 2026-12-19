import React from 'react';
import {
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DEFAULT_IMAGE_CONFIG,
  IMAGE_PRESET_OPTIONS,
} from '../../utils/defaultState';

import type { InspectorPanelContext } from './context';

export const ColorPanel: React.FC<{ ctx: InspectorPanelContext }> = ({ ctx }) => {
  const {
    imageConfig,
    onChangeImageConfig,
    applyPreset,
    activePresetMeta,
  } = ctx;

  return (
    <div className="space-y-4" data-testid="inspector-panel-color">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal
              className="w-3.5 h-3.5 text-emerald-400 shrink-0"
              aria-hidden="true"
            />
            <h2 className="text-xs font-semibold text-zinc-100">
              Correção de Cor &amp; Preto
            </h2>
          </div>
          <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
            {activePresetMeta
              ? activePresetMeta.description
              : 'Ajuste manual aplicado em tempo real no preview e na gravação.'}
          </p>
        </div>
      </div>

      {/* Presets genéricos */}
      <div className="space-y-1.5">
        {IMAGE_PRESET_OPTIONS.map((preset) => {
          const active = imageConfig.preset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`color-preset-${preset.id}`}
              onClick={() => applyPreset(preset.id)}
              className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                active
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 font-medium'
                  : 'bg-[#0B0D10] border-white/[0.06] text-zinc-300 hover:border-white/15 hover:text-white'
              }`}
            >
              <span className="truncate">{preset.label}</span>
              <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                {preset.brightness}/{preset.contrast}/{preset.saturate}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sliders manuais */}
      <div className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-3 space-y-3">
        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-300">Brilho (Nível de Preto)</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {imageConfig.brightness}%
            </span>
          </div>
          <input
            type="range"
            aria-label="Brilho da imagem"
            min={70}
            max={130}
            value={imageConfig.brightness}
            onChange={(e) =>
              onChangeImageConfig({
                ...imageConfig,
                preset: 'custom',
                brightness: Number(e.target.value),
              })
            }
            className="w-full accent-sky-400 cursor-pointer"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-300">Contraste (Expansão RGB)</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {imageConfig.contrast}%
            </span>
          </div>
          <input
            type="range"
            aria-label="Contraste da imagem"
            min={80}
            max={160}
            value={imageConfig.contrast}
            onChange={(e) =>
              onChangeImageConfig({
                ...imageConfig,
                preset: 'custom',
                contrast: Number(e.target.value),
              })
            }
            className="w-full accent-sky-400 cursor-pointer"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-300">Saturação de Cores</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {imageConfig.saturate}%
            </span>
          </div>
          <input
            type="range"
            aria-label="Saturação da imagem"
            min={60}
            max={160}
            value={imageConfig.saturate}
            onChange={(e) =>
              onChangeImageConfig({
                ...imageConfig,
                preset: 'custom',
                saturate: Number(e.target.value),
              })
            }
            className="w-full accent-sky-400 cursor-pointer"
          />
        </label>
      </div>

      <div className="rounded-lg bg-[#0B0D10] border border-white/[0.06] p-2.5 text-[11px] text-zinc-400 space-y-1 leading-relaxed">
        <p className="text-zinc-200 font-medium">
          Dica de calibração HDMI (Imagem Lavada):
        </p>
        <p>
          • No console ou GPU de origem, teste alternar a{' '}
          <span className="text-zinc-300">Faixa RGB (Completa / Limitada)</span>{' '}
          e desative HDR ao usar captura SDR.
        </p>
        <p>
          • Em monitores com painel VA/IPS, reduza o{' '}
          <span className="text-zinc-300">Equalizador de Preto</span> para evitar cinza nas sombras.
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.08]">
        <button
          type="button"
          data-testid="reset-color-config-btn"
          onClick={() => onChangeImageConfig({ ...DEFAULT_IMAGE_CONFIG })}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0D10] border border-white/[0.08] text-[11px] font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>Redefinir Padrão</span>
        </button>
        <button
          type="button"
          onClick={() => applyPreset('original')}
          className="px-2.5 py-1.5 rounded-lg bg-[#0B0D10] border border-white/[0.08] text-[11px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          Sem Filtro
        </button>
      </div>
    </div>
  );
};
