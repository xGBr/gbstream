import React, { useState } from 'react';
import { Eye, EyeOff, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { CaptureTelemetry, TextOverlay } from '../types/studio';
import { DEFAULT_OVERLAYS } from '../utils/defaultState';
import {
  buildDefaultOverlayResetPatch,
  resolveOverlayTokens,
} from '../utils/studioLogic';

interface OverlaysViewProps {
  overlays: TextOverlay[];
  telemetry: CaptureTelemetry;
  overlaysHidden: boolean;
  onToggleOverlaysHidden: () => void;
  onAddOverlay: (overlay: TextOverlay) => void;
  onUpdateOverlay: (id: string, patch: Partial<TextOverlay>) => void;
  onDeleteOverlay: (id: string) => void;
  onResetAllOverlays: () => void;
}

const TOKENS = [
  { token: '{{uptime}}', label: 'Tempo de Sessão' },
  { token: '{{fps}}', label: 'FPS' },
  { token: '{{bitrate}}', label: 'Bitrate' },
  { token: '{{cpu}}', label: 'CPU %' },
  { token: '{{ram}}', label: 'Memória %' },
  { token: '{{meta}}', label: 'Meta de Doações' },
  { token: '{{meta_pct}}', label: '% da Meta' },
  { token: '{{ultimo_alerta}}', label: 'Último Alerta' },
];

export const OverlaysView: React.FC<OverlaysViewProps> = ({
  overlays,
  telemetry,
  overlaysHidden,
  onToggleOverlaysHidden,
  onAddOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  onResetAllOverlays,
}) => {
  const [selectedId, setSelectedId] = useState<string>(overlays[0]?.id ?? '');
  const selected = overlays.find((o) => o.id === selectedId) ?? overlays[0] ?? null;

  const handleCreate = () => {
    const newItem: TextOverlay = {
      id: `ov-${Date.now()}`,
      label: `Sobreposição ${overlays.length + 1}`,
      text: 'Captura · {{fps}} FPS',
      visible: true,
      xPercent: 8,
      yPercent: 18,
      fontSize: 20,
      fontFamily: 'Plus Jakarta Sans',
      textColor: '#FFFFFF',
      bgColor: '#12151B',
      bgOpacity: 0.85,
    };
    onAddOverlay(newItem);
    setSelectedId(newItem.id);
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-100">
            Sobreposições de Texto (Opcional)
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Por padrão as sobreposições ficam desativadas para manter a tela limpa. Pressione <kbd className="font-mono text-zinc-200">O</kbd> ou clique abaixo para ativar quando precisar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="reset-all-overlays-btn"
            onClick={onResetAllOverlays}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Redefinir Todas</span>
          </button>

          <button
            type="button"
            onClick={onToggleOverlaysHidden}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              overlaysHidden
                ? 'bg-zinc-900 border-white/[0.1] text-zinc-200 hover:bg-zinc-800'
                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
            }`}
          >
            {overlaysHidden ? (
              <>
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ativar na Tela</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Desativar na Tela</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Nova Sobreposição</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 rounded-xl bg-[#12151B] border border-white/[0.08] p-3 flex flex-col gap-2">
          <h2 className="text-xs font-semibold text-zinc-400 px-2 py-1">
            Camadas ({overlays.length})
          </h2>

          {overlays.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-xs text-zinc-400 mb-3">
                Nenhuma sobreposição criada.
              </p>
              <button
                type="button"
                onClick={handleCreate}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs text-zinc-100 cursor-pointer"
              >
                Criar primeira camada
              </button>
            </div>
          ) : (
            overlays.map((ov) => {
              const isSelected = selected?.id === ov.id;
              return (
                <div
                  key={ov.id}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 border transition-colors ${
                    isSelected
                      ? 'bg-zinc-800/80 border-white/20'
                      : 'bg-zinc-900/40 border-white/[0.05] hover:border-white/[0.12]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(ov.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <span className="block text-xs font-medium text-zinc-100 truncate">
                      {ov.label}
                    </span>
                    <span className="block text-[11px] text-zinc-500 truncate">
                      {ov.text}
                    </span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateOverlay(ov.id, { visible: !ov.visible })
                      }
                      aria-label={
                        ov.visible
                          ? `Ocultar ${ov.label}`
                          : `Mostrar ${ov.label}`
                      }
                      className={`p-1.5 rounded-md cursor-pointer ${
                        ov.visible
                          ? 'text-zinc-200 hover:bg-zinc-700'
                          : 'text-zinc-500 hover:bg-zinc-800'
                      }`}
                    >
                      {ov.visible ? (
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteOverlay(ov.id)}
                      aria-label={`Excluir ${ov.label}`}
                      className="p-1.5 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-8 flex flex-col gap-5">
          {selected ? (
            <>
              <div className="relative w-full aspect-video rounded-xl bg-[#0D1117] border border-white/[0.08] overflow-hidden">
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="text-xs font-mono text-zinc-600">
                    Pré-visualização 16:9 das Sobreposições
                  </span>
                </div>
                {overlays
                  .filter((o) => o.visible)
                  .map((ov) => (
                    <div
                      key={ov.id}
                      style={{
                        left: `${ov.xPercent}%`,
                        top: `${ov.yPercent}%`,
                        fontSize: `${Math.max(11, Math.round(ov.fontSize * 0.65))}px`,
                        fontFamily: ov.fontFamily,
                        color: ov.textColor,
                        backgroundColor: ov.bgColor,
                        opacity: Math.max(0.25, ov.bgOpacity),
                      }}
                      className={`absolute px-3 py-1.5 rounded-md border whitespace-nowrap ${
                        ov.id === selected.id
                          ? 'border-rose-500'
                          : 'border-white/15'
                      }`}
                    >
                      {resolveOverlayTokens(ov.text, telemetry)}
                    </div>
                  ))}
              </div>

              <div className="rounded-xl bg-[#12151B] border border-white/[0.08] p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2 flex items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
                  <span className="text-xs font-semibold text-zinc-200">
                    Propriedades da Camada
                  </span>
                  <button
                    type="button"
                    data-testid="reset-selected-overlay-btn"
                    onClick={() =>
                      onUpdateOverlay(
                        selected.id,
                        buildDefaultOverlayResetPatch(selected, DEFAULT_OVERLAYS)
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Redefinir Camada</span>
                  </button>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-400">Nome da Camada</span>
                  <input
                    type="text"
                    value={selected.label}
                    onChange={(e) =>
                      onUpdateOverlay(selected.id, { label: e.target.value })
                    }
                    className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-400">Fonte</span>
                  <select
                    value={selected.fontFamily}
                    onChange={(e) =>
                      onUpdateOverlay(selected.id, {
                        fontFamily: e.target.value as TextOverlay['fontFamily'],
                      })
                    }
                    className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                    <option value="DM Sans">DM Sans</option>
                    <option value="JetBrains Mono">JetBrains Mono</option>
                  </select>
                </label>

                <div className="md:col-span-2 flex flex-col gap-1.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-zinc-400">Texto da Sobreposição</span>
                    <input
                      type="text"
                      value={selected.text}
                      onChange={(e) =>
                        onUpdateOverlay(selected.id, { text: e.target.value })
                      }
                      className="bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] text-zinc-500">Variáveis:</span>
                    {TOKENS.map((t) => (
                      <button
                        key={t.token}
                        type="button"
                        onClick={() =>
                          onUpdateOverlay(selected.id, {
                            text: `${selected.text} ${t.token}`.trim(),
                          })
                        }
                        className="px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] font-mono text-zinc-300 hover:text-white cursor-pointer"
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-400">
                    Posição Horizontal (X: {selected.xPercent}%)
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={85}
                    step={0.5}
                    value={selected.xPercent}
                    onChange={(e) =>
                      onUpdateOverlay(selected.id, {
                        xPercent: Number(e.target.value),
                      })
                    }
                    className="accent-rose-500 cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-400">
                    Posição Vertical (Y: {selected.yPercent}%)
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={92}
                    step={0.5}
                    value={selected.yPercent}
                    onChange={(e) =>
                      onUpdateOverlay(selected.id, {
                        yPercent: Number(e.target.value),
                      })
                    }
                    className="accent-rose-500 cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-400">
                    Tamanho da Fonte ({selected.fontSize}px)
                  </span>
                  <input
                    type="range"
                    min={12}
                    max={42}
                    value={selected.fontSize}
                    onChange={(e) =>
                      onUpdateOverlay(selected.id, {
                        fontSize: Number(e.target.value),
                      })
                    }
                    className="accent-rose-500 cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs text-zinc-400">
                    Opacidade do Fundo ({Math.round(selected.bgOpacity * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={selected.bgOpacity}
                    onChange={(e) =>
                      onUpdateOverlay(selected.id, {
                        bgOpacity: Number(e.target.value),
                      })
                    }
                    className="accent-rose-500 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2">
                  <span className="text-xs text-zinc-300">Cor do Texto</span>
                  <input
                    type="color"
                    value={selected.textColor}
                    onChange={(e) =>
                      onUpdateOverlay(selected.id, { textColor: e.target.value })
                    }
                    className="w-7 h-7 rounded bg-transparent cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between bg-zinc-900 border border-white/[0.08] rounded-lg px-3 py-2">
                  <span className="text-xs text-zinc-300">Cor de Fundo</span>
                  <input
                    type="color"
                    value={selected.bgColor}
                    onChange={(e) =>
                      onUpdateOverlay(selected.id, { bgColor: e.target.value })
                    }
                    className="w-7 h-7 rounded bg-transparent cursor-pointer"
                  />
                </label>
              </div>
            </>
          ) : (
            <div className="rounded-xl bg-[#12151B] border border-white/[0.08] p-8 text-center text-sm text-zinc-400">
              Selecione ou crie uma sobreposição para editar.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
