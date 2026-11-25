import React from 'react';

interface MacawFlightHeaderProps {
  /** Optional override for deterministic positioning in reduced-motion or snapshots */
  className?: string;
}

/**
 * Sutil animação de "voo de arara" (Arara-Canindé) em SVG + CSS puro,
 * exibida apenas no cabeçalho TopBar quando o ARACAST está em modo de espera.
 */
export const MacawFlightHeader: React.FC<MacawFlightHeaderProps> = ({ className = '' }) => {
  return (
    <div
      data-testid="topbar-macaw-flight"
      aria-hidden="true"
      className={`pointer-events-none select-none absolute inset-0 overflow-hidden z-0 ${className}`}
    >
      {/* Brisa sutil no horizonte do cabeçalho em modo de espera */}
      <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-sky-400/40 to-transparent opacity-60" />

      {/* Trajetória horizontal suave da Arara-Canindé */}
      <div className="aracast-macaw-flight-track absolute inset-y-0 left-0 flex items-center will-change-transform">
        <div className="aracast-macaw-bob flex items-center will-change-transform">
          {/* Rastro aerodinâmico translúcido nas cores da Arara-Canindé */}
          <svg
            width="96"
            height="24"
            viewBox="0 0 96 24"
            fill="none"
            className="aracast-trail-shimmer -mr-3 shrink-0"
          >
            <defs>
              <linearGradient id="aracast-flight-trail" x1="0" y1="12" x2="96" y2="12" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0" />
                <stop offset="45%" stopColor="#38BDF8" stopOpacity="0.22" />
                <stop offset="78%" stopColor="#10B981" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#FACC15" stopOpacity="0.4" />
              </linearGradient>
            </defs>
            <path
              d="M2 15 C 24 19, 48 8, 94 12"
              stroke="url(#aracast-flight-trail)"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <path
              d="M18 11 C 42 15, 64 9, 92 10.5"
              stroke="url(#aracast-flight-trail)"
              strokeWidth="0.85"
              strokeLinecap="round"
              opacity="0.65"
            />
          </svg>

          {/* Arara-Canindé em voo de perfil (voando para a direita) */}
          <svg
            width="58"
            height="30"
            viewBox="0 0 58 30"
            fill="none"
            className="shrink-0 overflow-visible"
          >
            <defs>
              <linearGradient id="aracast-wing-top" x1="20" y1="2" x2="40" y2="18" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="55%" stopColor="#0EA5E9" />
                <stop offset="100%" stopColor="#10B981" />
              </linearGradient>
              <linearGradient id="aracast-wing-back" x1="22" y1="4" x2="38" y2="16" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0284C7" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#0F766E" stopOpacity="0.7" />
              </linearGradient>
              <linearGradient id="aracast-belly" x1="26" y1="15" x2="46" y2="19" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="60%" stopColor="#FACC15" />
                <stop offset="100%" stopColor="#FDE047" />
              </linearGradient>
              <linearGradient id="aracast-tail" x1="2" y1="19" x2="29" y2="16" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0284C7" stopOpacity="0.25" />
                <stop offset="55%" stopColor="#0EA5E9" />
                <stop offset="100%" stopColor="#38BDF8" />
              </linearGradient>
            </defs>

            {/* Asa traseira (bater em leve defasagem) */}
            <g className="aracast-wing-back">
              <path
                d="M32 14 C 28 7, 22 4, 15 3.5 C 19 8.5, 24 12.5, 30 15.5 Z"
                fill="url(#aracast-wing-back)"
              />
            </g>

            {/* Longa cauda pontiaguda típica da Arara */}
            <path
              d="M29 16.2 L 3 19.5 L 15 16.5 L 6 16.6 L 28.5 14.4 Z"
              fill="url(#aracast-tail)"
            />

            {/* Corpo aerodinâmico com dorso azul-esmeralda e peito dourado */}
            <path
              d="M27 15 C 32 12.2, 39.5 12.2, 44.8 14.3 C 42 17.8, 34.5 18.6, 27 16.4 Z"
              fill="url(#aracast-belly)"
            />
            <path
              d="M27.5 15 C 32.5 12, 39.5 11.8, 45.2 13.7 C 41.5 14.6, 34.5 15.2, 27.5 15 Z"
              fill="#0EA5E9"
            />

            {/* Cabeça com coroa esmeralda, face branca e bico curvo */}
            <circle cx="45.6" cy="14" r="2.7" fill="#10B981" />
            <ellipse cx="46.2" cy="14.4" rx="1.65" ry="1.35" fill="#F8FAFC" opacity="0.92" />
            <circle cx="46.5" cy="14.1" r="0.55" fill="#090C11" />
            <path
              d="M48 13.1 C 50.8 13.3, 52.2 14.8, 51.3 16.8 C 50.5 15.7, 49.4 15.3, 47.9 15.4 Z"
              fill="#CBD5E1"
            />

            {/* Asa principal em movimento fluido */}
            <g className="aracast-wing-front">
              <path
                d="M36 14.5 C 33 6.5, 25.5 2, 16.5 1.8 C 21.5 7.2, 26.5 12.2, 33.8 15.8 Z"
                fill="url(#aracast-wing-top)"
              />
              {/* Detalhe sutil de pena dourada na borda da asa */}
              <path
                d="M34.2 14.9 C 29.8 11.2, 24.8 7.5, 19.6 4.2"
                stroke="#FACC15"
                strokeOpacity="0.65"
                strokeWidth="0.9"
                strokeLinecap="round"
              />
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
};
