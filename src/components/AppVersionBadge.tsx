import React, { useEffect, useRef, useState } from 'react';
import type { AppUpdater } from '../hooks/useAppUpdater';
import { describeUpdaterState, explainUpdaterError, formatVersion } from '../utils/appUpdate';

interface AppVersionBadgeProps {
  updater: AppUpdater;
  /** Gravação em andamento: a instalação fica bloqueada. */
  busy: boolean;
}

/** Versão atual, discreta, no rodapé. Clique para ver o estado e verificar atualizações. */
const AppVersionBadge: React.FC<AppVersionBadgeProps> = ({ updater, busy }) => {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ bottom: number; right: number }>({ bottom: 0, right: 8 });
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!updater.supported || !updater.version) return null;

  const { state } = updater;
  const hasUpdate = state.kind === 'available' || state.kind === 'installing';
  const hasError = state.kind === 'error';
  const checking = state.kind === 'checking';
  const installing = state.kind === 'installing';

  return (
    <div ref={rootRef} className="relative z-20 shrink-0">
      <button
        type="button"
        data-testid="app-version-badge"
        onClick={(e) => {
          // O selo fica no rodapé: o painel usa posição fixa e abre para cima, alinhado à direita do botão.
          const rect = e.currentTarget.getBoundingClientRect();
          setAnchor({
            bottom: window.innerHeight - rect.top + 8,
            right: Math.max(8, window.innerWidth - rect.right),
          });
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Versão do CapiView"
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      >
        <span>{formatVersion(updater.version)}</span>
        {(hasUpdate || hasError) && (
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full ${hasUpdate ? 'bg-amber-400' : 'bg-red-400'}`}
          />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Versão e atualizações"
          data-testid="app-version-popover"
          style={{ bottom: anchor.bottom, right: anchor.right }}
          className="fixed z-50 w-72 rounded-lg bg-[#141c2c] border border-white/[0.1] shadow-xl p-3 space-y-2 text-xs"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-zinc-400">Versão instalada</span>
            <span className="font-mono text-zinc-100">{formatVersion(updater.version)}</span>
          </div>
          <p data-testid="app-update-status" className="text-zinc-300 leading-relaxed">
            {describeUpdaterState(state)}
          </p>
          {state.kind === 'error' && (
            <div className="space-y-1">
              <p className="text-amber-300 leading-relaxed">{explainUpdaterError(state.message)}</p>
              <code className="block break-all rounded bg-black/40 px-2 py-1 text-[10px] text-zinc-400">
                {state.message}
              </code>
            </div>
          )}
          {state.kind === 'available' && busy && (
            <p className="text-zinc-500 leading-relaxed">
              Instale depois da gravação.
            </p>
          )}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              data-testid="app-update-check-btn"
              disabled={checking || installing}
              onClick={updater.check}
              className="px-2.5 py-1 rounded-md bg-white/[0.06] text-zinc-100 hover:bg-white/[0.1] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {checking ? 'Verificando…' : 'Verificar agora'}
            </button>
            {state.kind === 'available' && (
              <button
                type="button"
                data-testid="app-update-install-btn"
                disabled={busy}
                onClick={updater.install}
                className="px-2.5 py-1 rounded-md bg-sky-400 text-slate-950 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Atualizar agora
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AppVersionBadge;
