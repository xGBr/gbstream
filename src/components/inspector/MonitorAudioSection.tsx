import React from 'react';
import { Moon, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  EQ_LIMIT_DB,
  EQ_PRESETS,
  NIGHT_LEVELS,
  type MonitorAudioConfig,
} from '../../utils/monitorAudio';
import { resetMonitorAudio, updateMonitorAudio, useMonitorAudio } from '../../utils/monitorAudioStore';
import { ToggleRow } from './controls';

const BANDS: ReadonlyArray<{ key: 'eqLowDb' | 'eqMidDb' | 'eqHighDb'; label: string; hz: string }> = [
  { key: 'eqLowDb', label: 'Graves', hz: '120 Hz' },
  { key: 'eqMidDb', label: 'Médios', hz: '1 kHz' },
  { key: 'eqHighDb', label: 'Agudos', hz: '6 kHz' },
];

const signed = (db: number) => `${db > 0 ? '+' : ''}${db} dB`;

const matchesPreset = (c: MonitorAudioConfig, p: { low: number; mid: number; high: number }) =>
  c.eqLowDb === p.low && c.eqMidDb === p.mid && c.eqHighDb === p.high;

/** Modo Noite e equalizador: mexem só no que você ouve, a gravação continua com o som original. */
export const MonitorAudioSection: React.FC<{ zeroLatency: boolean }> = ({ zeroLatency }) => {
  const config = useMonitorAudio();
  return (
    <div className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-3" data-testid="monitor-audio-section">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
            <Moon className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            Som para ouvir
          </div>
          <p className="text-[11px] text-zinc-500 mt-0.5">Vale só para o que sai nas caixas ou no fone. A gravação não muda.</p>
        </div>
        <button
          type="button"
          data-testid="monitor-audio-reset"
          onClick={resetMonitorAudio}
          title="Desliga o Modo Noite e zera o equalizador"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-2">
        <ToggleRow
          title="Modo Noite"
          description={
            zeroLatency && config.nightMode
              ? 'Desligado enquanto o Modo Latência Zero estiver ativo (ele atrasa alguns milissegundos).'
              : 'Segura explosões e gritos e mantém as vozes audíveis, para jogar sem acordar ninguém.'
          }
          checked={config.nightMode}
          onChange={() => updateMonitorAudio({ nightMode: !config.nightMode })}
          testId="toggle-night-mode"
        />
        {config.nightMode && (
          <div role="radiogroup" aria-label="Intensidade do Modo Noite" className="grid grid-cols-3 gap-1.5">
            {NIGHT_LEVELS.map((level) => {
              const active = config.nightLevel === level.id;
              return (
                <button
                  key={level.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`night-level-${level.id}`}
                  title={level.hint}
                  onClick={() => updateMonitorAudio({ nightLevel: level.id })}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                    active
                      ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                      : 'bg-[#0c1220] border-white/[0.1] text-zinc-300 hover:bg-[#1a2334]'
                  }`}
                >
                  {level.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <ToggleRow
          title="Equalizador (3 bandas)"
          description="Reforça graves, vozes ou agudos conforme o jogo e o seu fone."
          checked={config.eqEnabled}
          onChange={() => updateMonitorAudio({ eqEnabled: !config.eqEnabled })}
          testId="toggle-eq"
        />
        {config.eqEnabled && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {EQ_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`eq-preset-${preset.id}`}
                  aria-pressed={matchesPreset(config, preset)}
                  onClick={() =>
                    updateMonitorAudio({ eqLowDb: preset.low, eqMidDb: preset.mid, eqHighDb: preset.high })
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] border cursor-pointer transition-colors ${
                    matchesPreset(config, preset)
                      ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                      : 'bg-[#0c1220] border-white/[0.1] text-zinc-300 hover:bg-[#1a2334]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            {BANDS.map((band) => (
              <label key={band.key} className="block space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-zinc-400">
                    <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                    {band.label} <span className="text-zinc-600">{band.hz}</span>
                  </span>
                  <span className="font-mono tabular-nums text-sky-300">{signed(config[band.key])}</span>
                </div>
                <input
                  type="range"
                  data-testid={`eq-${band.key}`}
                  aria-label={`${band.label} em decibéis`}
                  min={-EQ_LIMIT_DB}
                  max={EQ_LIMIT_DB}
                  step={1}
                  value={config[band.key]}
                  onChange={(e) => updateMonitorAudio({ [band.key]: Number(e.target.value) })}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </label>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
