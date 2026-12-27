import React from 'react';
import { HardDriveDownload, Keyboard } from 'lucide-react';
import {
  StudioInspectorSidebar,
  type StudioInspectorSidebarProps,
} from './StudioInspectorSidebar';

export type SettingsViewProps = StudioInspectorSidebarProps & {
  onOpenBackup: () => void;
};

/** Configurações: backup, atalhos e o painel de ajustes do Studio (qualidade, Frame Gen, cor, áudio, tela, tradução). */
const SettingsView: React.FC<SettingsViewProps> = ({ onOpenBackup, ...panels }) => {
  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0d121e]" data-testid="settings-view">
      <div className="shrink-0 border-b border-white/[0.08] bg-[#0f1625] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-bold text-zinc-50 leading-tight">Configurações</h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Qualidade, Frame Gen, cor, áudio, tela e tradução. Backup e atalhos ficam aqui também.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="settings-backup-btn"
            onClick={onOpenBackup}
            title="Salvar, exportar e importar as configurações (.json)"
            className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-white/[0.1] bg-white/[0.04] text-[13px] font-medium text-zinc-100 hover:bg-white/[0.08] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <HardDriveDownload className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <span>Backup e restauração</span>
          </button>
          <button
            type="button"
            data-testid="settings-shortcuts-btn"
            onClick={panels.onOpenShortcutsModal}
            title="Atalhos de teclado (F1 ou Shift+?)"
            className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-white/[0.1] bg-white/[0.04] text-[13px] font-medium text-zinc-100 hover:bg-white/[0.08] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <Keyboard className="w-4 h-4 text-amber-300" aria-hidden="true" />
            <span>Atalhos de teclado</span>
          </button>
        </div>
      </div>

      <StudioInspectorSidebar {...panels} />
    </div>
  );
};

export default SettingsView;
