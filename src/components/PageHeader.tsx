import React from 'react';

interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Botões do canto direito (opcional). */
  actions?: React.ReactNode;
}

/** Cabeçalho único das telas do app (Som, Gravação, Galeria e Configurações): faixa fixa com título, subtítulo e ações. */
export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, actions }) => (
  <div className="shrink-0 border-b border-white/[0.08] bg-[#0f1625] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
    <div className="min-w-0">
      <h1 className="font-display text-lg font-bold text-zinc-50 leading-tight">{title}</h1>
      {subtitle ? <p className="text-xs text-zinc-400 mt-0.5">{subtitle}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
);
