import React from 'react';
import { SPLIT_MAX, SPLIT_MIN, setCompareHold, setCompareSplit, setCompareSplitPos, useCompareState } from '../utils/compareStore';

interface CompareControlsProps {
  holdHotkey?: string;
  splitHotkey?: string;
  /** Sem imagem da placa ou gravando: o comparador não funciona. */
  disabledReason?: string | null;
}

/** Comparar a imagem ajustada com o sinal original da placa: segurar para ver o original ou dividir a tela. */
const CompareControls: React.FC<CompareControlsProps> = ({ holdHotkey, splitHotkey, disabledReason }) => {
  const compare = useCompareState();
  const disabled = Boolean(disabledReason);

  return (
    <div className="space-y-1.5" data-testid="compare-controls">
      <div className="px-2.5 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
        Comparar com o original
      </div>
      <button
        type="button"
        data-testid="compare-hold-btn"
        disabled={disabled}
        aria-pressed={compare.hold}
        title={holdHotkey ? `Ou segure ${holdHotkey}` : undefined}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setCompareHold(true);
        }}
        onPointerUp={() => setCompareHold(false)}
        onPointerCancel={() => setCompareHold(false)}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) setCompareHold(true);
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') setCompareHold(false);
        }}
        onBlur={() => setCompareHold(false)}
        className={`w-full px-2.5 py-2 rounded-lg border text-xs font-medium select-none touch-none ${
          disabled
            ? 'border-white/[0.06] text-zinc-600 cursor-not-allowed'
            : compare.hold
            ? 'bg-amber-400/20 border-amber-400/50 text-amber-100 cursor-pointer'
            : 'border-white/[0.1] text-zinc-200 hover:bg-white/[0.06] cursor-pointer'
        }`}
      >
        Segurar para ver o original{holdHotkey ? ` (${holdHotkey})` : ''}
      </button>

      <label className="flex items-center justify-between gap-2 px-2.5 py-1 text-xs text-zinc-200 cursor-pointer">
        <span>
          Dividir a tela (antes | depois){splitHotkey ? ` (${splitHotkey})` : ''}
        </span>
        <input
          type="checkbox"
          data-testid="compare-split-toggle"
          checked={compare.split}
          disabled={disabled}
          onChange={(e) => setCompareSplit(e.target.checked)}
          className="accent-sky-400 w-4 h-4"
        />
      </label>

      {compare.split && (
        <div className="flex items-center gap-2 px-2.5">
          <input
            type="range"
            data-testid="compare-split-pos"
            aria-label="Posição da divisória"
            min={SPLIT_MIN}
            max={SPLIT_MAX}
            value={compare.splitPos}
            onChange={(e) => setCompareSplitPos(Number(e.target.value))}
            className="flex-1 accent-sky-400"
          />
          <span className="text-[11px] text-zinc-400 tabular-nums w-9 text-right">{compare.splitPos}%</span>
        </div>
      )}

      <p className="px-2.5 pb-1 text-[11px] leading-snug text-zinc-500">
        {disabledReason ?? 'Serve para calibrar brilho, contraste e nitidez. Não entra nas gravações.'}
      </p>
    </div>
  );
};

export default CompareControls;
