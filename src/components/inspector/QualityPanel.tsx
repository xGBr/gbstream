import React from 'react';
import {
  Check,
  Crop,
  Gamepad2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AntiAliasingLevel,
  CapturePixelFormat,
  CaptureProfile,
} from '../../types/studio';
import {
  FILTER_PRESETS,
} from '../../utils/defaultState';

import type { SignalClass } from '../../types/studio';
import { SIGNAL_CLASSES, SIGNAL_CLASS_LABELS } from '../../utils/signalProfiles';
import type { InspectorPanelContext } from './context';
import { ToggleRow } from './controls';

export const QualityPanel: React.FC<{ ctx: InspectorPanelContext }> = ({ ctx }) => {
  const {
    captureProfile,
    onUpdateCaptureProfile,
    enhancements,
    onUpdateEnhancements,
    onApplyFilterPreset,
    onResetQuality,
    signalInfo,
    consoleProfiles,
    activeConsoleProfileId,
    onApplyConsoleProfile,
    onSaveConsoleProfile,
    onDeleteConsoleProfile,
    onResetConsoleProfiles,
    cropConfig,
    onUpdateCropConfig,
    onResetCropConfig,
    newProfileName,
    setNewProfileName,
    systemOptions,
    onUpdateSystemOptions,
    onSetProfileSignal,
  } = ctx;

  return (
    <div className="space-y-4" data-testid="inspector-panel-quality">
      {/* Perfis por Console / Jogo (Auto-Switch 1 clique) */}
      <div
        data-testid="console-profiles-section"
        className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Gamepad2
              className="w-3.5 h-3.5 text-sky-400 shrink-0"
              aria-hidden="true"
            />
            <h2 className="text-xs font-semibold text-zinc-100">
              Perfis por Console / Jogo
            </h2>
          </div>
          <button
            type="button"
            data-testid="reset-console-profiles-btn"
            onClick={onResetConsoleProfiles}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0c1220] border border-white/[0.08] text-[10px] text-zinc-400 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
            <span>Redefinir</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {consoleProfiles.map((prof) => {
            const active = activeConsoleProfileId === prof.id;
            return (
              <div
                key={prof.id}
                className={`flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 transition-colors ${
                  active
                    ? 'bg-sky-500/12 border-sky-400/50 text-sky-100'
                    : 'bg-[#0c1220] border-white/[0.06] text-zinc-300 hover:border-white/20'
                }`}
              >
                <button
                  type="button"
                  data-testid={`console-profile-btn-${prof.id}`}
                  onClick={() => onApplyConsoleProfile(prof.id)}
                  className="flex-1 min-w-0 text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-xs font-medium truncate">{prof.name}</span>
                  <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                    {prof.tag}
                  </span>
                </button>
                {onSetProfileSignal && (
                  <select
                    data-testid={`profile-signal-${prof.id}`}
                    aria-label={`Usar o perfil ${prof.name} quando o sinal for…`}
                    title="Entra em uso sozinho quando a resolução do sinal mudar para esta"
                    value={prof.signalMatch ?? ''}
                    onChange={(e) =>
                      onSetProfileSignal(prof.id, e.target.value ? (e.target.value as SignalClass) : null)
                    }
                    className="shrink-0 max-w-[7.5rem] rounded bg-[#111827] border border-white/[0.08] px-1 py-0.5 text-[10px] text-zinc-300"
                  >
                    <option value="">Sem auto</option>
                    {SIGNAL_CLASSES.map((cls) => (
                      <option key={cls} value={cls}>
                        Auto: {SIGNAL_CLASS_LABELS[cls]}
                      </option>
                    ))}
                  </select>
                )}
                {!prof.builtIn && (
                  <button
                    type="button"
                    onClick={() => onDeleteConsoleProfile(prof.id)}
                    aria-label={`Remover perfil ${prof.name}`}
                    className="p-1 rounded text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <ToggleRow
          title="Trocar de perfil sozinho pelo sinal"
          description="Quando a resolução que a placa entrega muda (por exemplo de 1080p para 720p), entra o perfil marcado com “Auto” para essa resolução e um aviso discreto aparece na tela."
          checked={systemOptions.autoProfile}
          onChange={() => onUpdateSystemOptions({ autoProfile: !systemOptions.autoProfile })}
          testId="toggle-auto-profile"
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = newProfileName.trim();
            if (!trimmed) return;
            onSaveConsoleProfile(trimmed);
            setNewProfileName('');
          }}
          className="flex items-center gap-1.5 pt-1"
        >
          <input
            type="text"
            data-testid="new-console-profile-input"
            value={newProfileName}
            onChange={(e) => setNewProfileName(e.target.value)}
            placeholder="Novo perfil (ex: PS5, Zelda)..."
            className="flex-1 min-w-0 bg-[#0c1220] border border-white/[0.08] rounded-md px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
          />
          <button
            type="submit"
            data-testid="save-console-profile-btn"
            disabled={!newProfileName.trim()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-500/15 border border-sky-400/40 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span>Salvar</span>
          </button>
        </form>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles
            className="w-4 h-4 text-sky-400 shrink-0"
            aria-hidden="true"
          />
          <h2 className="text-xs font-semibold text-zinc-100">
            Qualidade &amp; Nitidez
          </h2>
        </div>
        <button
          type="button"
          data-testid="reset-quality-btn"
          onClick={onResetQuality}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#0c1220] border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>Redefinir</span>
        </button>
      </div>

      {/* Predefinições de filtros de imagem e nitidez */}
      <div
        data-testid="sidebar-filter-presets-section"
        className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles
              className="w-3.5 h-3.5 text-sky-400 shrink-0"
              aria-hidden="true"
            />
            <h2 className="text-xs font-semibold text-zinc-100">
              Filtros de Imagem &amp; Nitidez
            </h2>
          </div>
          <span className="text-[10px] font-mono text-sky-300">
            {FILTER_PRESETS.find((p) => p.id === enhancements.filterPreset)?.badge ?? '60 FPS'}
          </span>
        </div>

        <div className="space-y-1">
          {FILTER_PRESETS.map((preset) => {
            const active = enhancements.filterPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`sidebar-filter-preset-${preset.id}`}
                onClick={() => onApplyFilterPreset(preset.id)}
                title={preset.description}
                className={`w-full px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500/12 border-sky-400/45 text-zinc-50'
                    : 'bg-[#0c1220] border-white/[0.06] text-zinc-300 hover:border-white/20 hover:text-white'
                }`}
              >
                <span className="text-xs font-medium truncate">{preset.label}</span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-mono text-zinc-400">
                    {preset.badge}
                  </span>
                  {active && (
                    <Check className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Suavização de bordas (desfoque leve + nitidez; não é FXAA) */}
        <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
          <div className="flex items-center justify-between text-[11px]">
            <span
              className="text-zinc-300 font-medium"
              title="Desfoque leve nas bordas seguido de nitidez. Reduz serrilhado de forma simples; não é o algoritmo FXAA."
            >
              Suavizar bordas
            </span>
            <span
              data-testid="sidebar-aa-value"
              className="font-mono text-sky-300"
            >
              {enhancements.antiAliasing === 'strong'
                ? 'Forte'
                : enhancements.antiAliasing === 'smart'
                ? 'Adaptativo'
                : enhancements.antiAliasing === 'subtle'
                ? 'Suave'
                : 'Desligado'}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0b111c] p-1 border border-white/[0.06]">
            {(
              [
                { id: 'off', label: 'Desligado' },
                { id: 'subtle', label: 'Suave' },
                { id: 'smart', label: 'Smart' },
                { id: 'strong', label: 'Forte' },
              ] as Array<{ id: AntiAliasingLevel; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`sidebar-aa-btn-${opt.id}`}
                onClick={() => onUpdateEnhancements({ antiAliasing: opt.id })}
                className={`py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  enhancements.antiAliasing === opt.id
                    ? 'bg-[#1D2432] text-sky-200 border border-sky-400/35'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Clareza / Micro-Contraste */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-300 font-medium">Clareza / Micro-Contraste</span>
            <span className="font-mono tabular-nums text-emerald-300">
              {enhancements.clarityBoost}%
            </span>
          </div>
          <input
            type="range"
            aria-label="Clareza e micro-contraste do filtro de imagem"
            min={0}
            max={100}
            step={5}
            value={enhancements.clarityBoost}
            onChange={(e) =>
              onUpdateEnhancements({ clarityBoost: Number(e.target.value) })
            }
            className="w-full accent-sky-400 cursor-pointer"
          />
        </div>
      </div>

      {/* Nitidez em tempo real */}
      <div className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-200">
            Nitidez em Tempo Real (Sharpening)
          </span>
          <span
            data-testid="sharpness-value"
            className="font-mono tabular-nums text-emerald-300"
          >
            {enhancements.sharpness}%
          </span>
        </div>
        <input
          type="range"
          aria-label="Nitidez da imagem em tempo real"
          data-testid="sharpness-slider"
          min={0}
          max={100}
          step={5}
          value={enhancements.sharpness}
          onChange={(e) =>
            onUpdateEnhancements({ sharpness: Number(e.target.value) })
          }
          className="w-full accent-sky-400 cursor-pointer"
        />
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Aplica filtro de realce de bordas 3×3 (unsharp mask) no vídeo ao vivo para compensar escalonamento 1080p→1440p/4K.
        </p>
      </div>

      <ToggleRow
        title="Modo Baixa Latência"
        description="Prioriza resposta direta da placa de captura reduzindo buffers extras de composição."
        checked={enhancements.lowLatencyMode}
        onChange={() =>
          onUpdateEnhancements({
            lowLatencyMode: !enhancements.lowLatencyMode,
          })
        }
      />

      {/* Parâmetros de sinal da captura */}
      <div className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Perfil do Sinal USB/HDMI
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] text-zinc-300">Tamanho de saída (preview, print e gravação)</span>
          <select
            aria-label="Resolução da captura"
            value={captureProfile.resolution}
            onChange={(e) =>
              onUpdateCaptureProfile({
                resolution: e.target.value as CaptureProfile['resolution'],
              })
            }
            className="w-full bg-[#0c1220] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
          >
            <option value="native">
              {signalInfo
                ? `Automática — tamanho do sinal (${signalInfo.width}×${signalInfo.height})`
                : 'Automática — tamanho do sinal da placa'}
            </option>
            <option value="3840x2160">3840×2160 (4K UHD)</option>
            <option value="2560x1440">2560×1440 (Quad HD)</option>
            <option value="1920x1080">1920×1080 (Full HD)</option>
            <option value="1280x720">1280×720 (HD)</option>
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className="text-[11px] text-zinc-300">Taxa (FPS)</span>
            <select
              aria-label="Taxa de quadros da captura"
              value={String(captureProfile.fps)}
              onChange={(e) => {
                const v = e.target.value;
                onUpdateCaptureProfile({
                  fps: v === 'auto' ? 'auto' : (Number(v) as 30 | 60 | 120 | 144),
                });
              }}
              className="w-full bg-[#0c1220] border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
            >
              <option value="auto">
                {signalInfo ? `Auto — taxa do sinal (${signalInfo.fps} fps)` : 'Auto — taxa do sinal da placa'}
              </option>
              <option value="30">30 fps</option>
              <option value="60">60 fps</option>
              <option value="120">120 fps</option>
              <option value="144">144 fps</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] text-zinc-300">Formato UVC</span>
            <select
              aria-label="Formato de pixel UVC"
              value={captureProfile.pixelFormat}
              onChange={(e) =>
                onUpdateCaptureProfile({
                  pixelFormat: e.target.value as CapturePixelFormat,
                })
              }
              className="w-full bg-[#0c1220] border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
            >
              <option value="NV12">NV12 (4:2:0)</option>
              <option value="YUY2">YUY2 (4:2:2)</option>
              <option value="MJPEG">MJPEG</option>
            </select>
          </label>
        </div>
      </div>

      {/* Recorte Fino (Crop / Overscan) */}
      <div
        data-testid="video-crop-section"
        className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
            <Crop className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            Recorte / Overscan
          </span>
          <button
            type="button"
            data-testid="reset-crop-btn"
            onClick={onResetCropConfig}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0c1220] border border-white/[0.08] text-[10px] text-zinc-400 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
            <span>Zerar</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() =>
              onUpdateCropConfig({
                topPercent: 0,
                bottomPercent: 0,
                leftPercent: 0,
                rightPercent: 0,
              })
            }
            className="py-1 rounded bg-[#0c1220] border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white hover:border-cyan-400/40 cursor-pointer"
          >
            Sem Recorte
          </button>
          <button
            type="button"
            data-testid="crop-preset-overscan"
            onClick={() =>
              onUpdateCropConfig({
                topPercent: 2,
                bottomPercent: 2,
                leftPercent: 2,
                rightPercent: 2,
              })
            }
            className="py-1 rounded bg-[#0c1220] border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white hover:border-cyan-400/40 cursor-pointer"
          >
            Overscan 2%
          </button>
          <button
            type="button"
            data-testid="crop-preset-retro43"
            onClick={() =>
              onUpdateCropConfig({
                topPercent: 1,
                bottomPercent: 1,
                leftPercent: 12,
                rightPercent: 12,
              })
            }
            className="py-1 rounded bg-[#0c1220] border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white hover:border-cyan-400/40 cursor-pointer"
          >
            Retrô 4:3
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-0.5">
          {(
            [
              { key: 'topPercent', label: 'Topo' },
              { key: 'bottomPercent', label: 'Base' },
              { key: 'leftPercent', label: 'Esquerda' },
              { key: 'rightPercent', label: 'Direita' },
            ] as const
          ).map((side) => (
            <label key={side.key} className="block space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-zinc-400">{side.label}</span>
                <span className="font-mono text-cyan-300">
                  {cropConfig[side.key]}%
                </span>
              </div>
              <input
                type="range"
                aria-label={`Recorte ${side.label}`}
                min={0}
                max={25}
                step={1}
                value={cropConfig[side.key]}
                onChange={(e) =>
                  onUpdateCropConfig({ [side.key]: Number(e.target.value) })
                }
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
};
