import React from 'react';

interface CapybaraStandbyHeaderProps {
  className?: string;
}

/**
 * Sutil animação temática de capivara com fones ciano e óculos escuros
 * deslizando sobre uma onda suave do Pantanal no cabeçalho TopBar,
 * exibida apenas quando o CapiView está em modo de espera.
 */
export const CapybaraStandbyHeader: React.FC<CapybaraStandbyHeaderProps> = ({
  className = '',
}) => {
  return (
    <div
      data-testid="topbar-capybara-standby"
      aria-hidden="true"
      className={`pointer-events-none select-none absolute inset-0 overflow-hidden z-0 ${className}`}
    >
      {/* Linha sutil verde-âmbar na base do cabeçalho em modo de espera */}
      <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-emerald-400/40 via-50% to-transparent opacity-60" />

      {/* Trajetória suave da capivara relaxando no cabeçalho */}
      <div className="capiview-capy-track absolute inset-y-0 left-0 flex items-center will-change-transform">
        <div className="capiview-capy-bob flex items-center will-change-transform">
          {/* Rastro suave de onda sonora / rio nas cores do CapiView */}
          <svg
            width="92"
            height="24"
            viewBox="0 0 92 24"
            fill="none"
            className="capiview-wave-shimmer -mr-2 shrink-0"
          >
            <defs>
              <linearGradient
                id="capiview-river-trail"
                x1="0"
                y1="14"
                x2="92"
                y2="14"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#22C55E" stopOpacity="0" />
                <stop offset="40%" stopColor="#22C55E" stopOpacity="0.25" />
                <stop offset="75%" stopColor="#F59E0B" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.45" />
              </linearGradient>
            </defs>
            <path
              d="M2 16 C 18 11, 34 20, 52 14 C 68 9, 78 16, 90 13"
              stroke="url(#capiview-river-trail)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M16 20 C 34 17, 52 22, 88 18"
              stroke="url(#capiview-river-trail)"
              strokeWidth="0.9"
              strokeLinecap="round"
              opacity="0.6"
            />
          </svg>

          {/* Capivara estilizada com fone ciano e óculos escuros */}
          <svg
            width="52"
            height="32"
            viewBox="0 0 52 32"
            fill="none"
            className="shrink-0 overflow-visible"
          >
            <defs>
              <linearGradient
                id="capiview-fur"
                x1="8"
                y1="8"
                x2="44"
                y2="26"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#FDBA74" />
                <stop offset="48%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#C2410C" />
              </linearGradient>
              <linearGradient
                id="capiview-visor"
                x1="31"
                y1="10"
                x2="45"
                y2="16"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="55%" stopColor="#0284C7" />
                <stop offset="100%" stopColor="#0F172A" />
              </linearGradient>
              <linearGradient
                id="capiview-ring"
                x1="10"
                y1="26"
                x2="46"
                y2="26"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#22C55E" stopOpacity="0.55" />
                <stop offset="55%" stopColor="#FACC15" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.55" />
              </linearGradient>
            </defs>

            {/* Corpo sereno da capivara deslizando */}
            <path
              d="M7 24.5 C 8 17.5, 14.5 13.5, 24.5 13.5 L 33 13.5 C 34.5 10.5, 37.5 9.2, 41.5 9.8 C 46 10.5, 48.2 13, 48 16.5 C 47.8 19.8, 45 21.5, 40.5 21.5 L 38 21.5 C 37.2 23.2, 35.4 24.5, 32.5 24.5 Z"
              fill="url(#capiview-fur)"
            />

            {/* Orelhinha redonda */}
            <circle cx="31.5" cy="11.2" r="2.2" fill="#D97706" />

            {/* Arco do headphone */}
            <path
              d="M27.5 14.2 C 28.2 7.2, 35.8 6.4, 38.2 10.5"
              stroke="#1E293B"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M28.3 13.5 C 29 8.2, 35.1 7.6, 37.2 10.6"
              stroke="#38BDF8"
              strokeWidth="0.9"
              strokeLinecap="round"
              opacity="0.8"
            />

            {/* Concha do headphone com anel ciano pulsante */}
            <circle cx="28.2" cy="15.4" r="4.1" fill="#0F172A" stroke="#334155" strokeWidth="1" />
            <circle
              cx="28.2"
              cy="15.4"
              r="2.4"
              stroke="#22D3EE"
              strokeWidth="1.2"
              className="capiview-headphone-pulse"
            />

            {/* Óculos escuros espelhados em azul ciano */}
            <path
              d="M35.4 11.4 L 44.5 11.7 C 45.4 11.8, 45.8 12.6, 45.4 13.8 C 44.8 15.2, 43.2 15.8, 40.2 15.7 L 36.2 15.4 C 35 15.2, 34.6 13.9, 34.8 12.4 C 34.9 11.8, 35.1 11.4, 35.4 11.4 Z"
              fill="url(#capiview-visor)"
              stroke="#0F172A"
              strokeWidth="1"
            />
            <path
              d="M37 12.3 L 39.8 12.4 L 38.6 14.8 L 36.4 14.6 Z"
              fill="#E0F2FE"
              opacity="0.45"
            />

            {/* Focinho e sorriso tranquilo da capivara */}
            <ellipse cx="46.4" cy="15.2" rx="1.2" ry="0.85" fill="#451A03" />
            <path
              d="M42.8 18.2 C 44 18.9, 45.4 18.7, 46.2 17.8"
              stroke="#451A03"
              strokeWidth="0.95"
              strokeLinecap="round"
            />

            {/* Marolinha brilhante sob a capivara */}
            <path
              d="M5 26.2 C 16 24.4, 32 24.4, 47 26.4"
              stroke="url(#capiview-ring)"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    </div>
  );
};
