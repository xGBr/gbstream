import React from 'react';
import type { NavTab } from '../types/studio';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  galleryCount?: number;
  /** FPS, CPU e resolução à direita (só aparece onde a medição está ligada). */
  readout?: React.ReactNode;
}

/** Ícone da Galeria no mesmo traço dos ícones da identidade (contorno claro + detalhes ciano e laranja). */
const GalleryNavIcon: React.FC = () => (
  <svg viewBox="0 0 32 32" width="24" height="24" fill="none" aria-hidden="true" className="shrink-0">
    <rect x="4" y="6" width="24" height="20" rx="4.5" stroke="#E5E7EB" strokeWidth="2" />
    <circle cx="12" cy="13.5" r="2.6" fill="#12CFE0" />
    <path
      d="M6.5 23l6.5-5.5 4.5 3.8 3-2.8 4.5 4.5"
      stroke="#FF9D24"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'studio', label: 'Captura USB', icon: <NavImg src="/assets/brand/icone-captura.png" /> },
  { id: 'audio', label: 'Configuração de Som', icon: <NavImg src="/assets/brand/icone-audio.png" /> },
  { id: 'recording', label: 'Gravação', icon: <NavImg src="/assets/brand/icone-gravacao.png" /> },
  { id: 'gallery', label: 'Galeria', icon: <GalleryNavIcon /> },
  { id: 'settings', label: 'Configurações', icon: <NavImg src="/assets/brand/icone-configuracoes.png" /> },
];

function NavImg({ src }: { src: string }) {
  return <img src={src} alt="" width={24} height={24} className="w-6 h-6 shrink-0 object-contain" />;
}

export const TopBar: React.FC<TopBarProps> = React.memo(({
  activeTab,
  onSelectTab,
  galleryCount = 0,
  readout,
}) => {
  return (
    <header className="relative h-[60px] border-b border-white/[0.08] bg-[#111827] pl-4 pr-5 flex items-center justify-between gap-6 shrink-0">
      <nav aria-label="Navegação principal" className="flex items-center gap-1 overflow-x-auto h-full min-w-0">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`nav-tab-${item.id}`}
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative inline-flex items-center gap-2.5 h-11 px-4 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                active
                  ? 'bg-sky-400/[0.12] text-white'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.id === 'gallery' && galleryCount > 0 && (
                <span
                  data-testid="topbar-gallery-count"
                  className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/35 text-[10px] font-mono tabular-nums text-amber-200 leading-none"
                >
                  {galleryCount}
                </span>
              )}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 -bottom-[7px] h-[2px] rounded-full bg-sky-400"
                />
              )}
            </button>
          );
        })}
      </nav>

      {readout}
    </header>
  );
});
TopBar.displayName = 'TopBar';

interface HeaderReadoutProps {
  hasSignal: boolean;
  /** FPS medido da fonte (0 enquanto não mediu). */
  fps: number;
  /** Uso de CPU em %, ou null enquanto não há leitura. */
  cpuPercent: number | null;
  /** "1080p60"; vazio se a placa não informou. */
  signalLabel: string;
  /** "1920x1080": para diagnóstico e testes. */
  signalSize: string;
}

/** FPS • CPU • resolução, no canto do cabeçalho. */
export const HeaderReadout: React.FC<HeaderReadoutProps> = ({
  hasSignal,
  fps,
  cpuPercent,
  signalLabel,
  signalSize,
}) => (
  <div
    data-testid="header-readout"
    data-signal={hasSignal ? signalSize : ''}
    className="hidden md:flex items-center gap-2 shrink-0 text-xs font-mono tabular-nums text-zinc-400 whitespace-nowrap"
  >
    {hasSignal ? (
      <>
        <span title="Quadros novos por segundo que a placa entrega">FPS: {fps > 0 ? fps : '—'}</span>
        <span aria-hidden="true" className="text-zinc-600">•</span>
      </>
    ) : null}
    <span title="Uso de CPU do computador">CPU: {cpuPercent === null ? '—' : `${cpuPercent.toFixed(1)}%`}</span>
    <span aria-hidden="true" className="text-zinc-600">•</span>
    <span title={hasSignal ? `Sinal da placa: ${signalSize}` : 'Sem sinal da placa de captura'}>
      {hasSignal ? signalLabel || '—' : 'Sem sinal'}
    </span>
  </div>
);
