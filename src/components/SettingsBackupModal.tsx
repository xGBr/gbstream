import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Layers,
  Radio,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  ALL_BACKUP_CATEGORIES,
  buildBackupFileName,
  createSettingsBackupFile,
  parseSettingsBackup,
  type BackupCategoryId,
  type CapiViewBackupFile,
  type CapiViewSettingsSnapshot,
  type ParsedBackupSummary,
} from '../utils/settingsBackup';

interface SettingsBackupModalProps {
  open: boolean;
  onClose: () => void;
  getCurrentSnapshot: () => Required<CapiViewSettingsSnapshot>;
  onSaveAllNow: () => string;
  onApplyBackup: (backup: CapiViewBackupFile, categories: BackupCategoryId[]) => void;
  lastSavedAt: string | null;
}

const CATEGORY_META: Array<{
  id: BackupCategoryId;
  title: string;
  description: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}> = [
  {
    id: 'overlays',
    title: 'Overlays & Cenas',
    description: 'Camadas de texto, posições, metas, alertas e webcam nos 4 cantos',
    Icon: Layers,
  },
  {
    id: 'streaming',
    title: 'Transmissão & Gravação',
    description: 'Twitch, YouTube, Kick, TikTok, bitrate, encoder e pasta MKV/MP4',
    Icon: Radio,
  },
  {
    id: 'audio',
    title: 'Som & Mixer',
    description: 'Volume HDMI, microfone, Saída 2, Hi-Res/Surround, Latência Zero e limiter',
    Icon: Volume2,
  },
  {
    id: 'studio',
    title: 'Vídeo, Filtros & Atalhos',
    description: 'Perfis de console, filtros de cor e nitidez, Frame Gen, crop e atalhos',
    Icon: SlidersHorizontal,
  },
];

function formatDateTimePt(iso: string | null): string {
  if (!iso) return 'Ainda não salvo manualmente';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SettingsBackupModal: React.FC<SettingsBackupModalProps> = ({
  open,
  onClose,
  getCurrentSnapshot,
  onSaveAllNow,
  onApplyBackup,
  lastSavedAt,
}) => {
  const [exportCategories, setExportCategories] = useState<BackupCategoryId[]>([
    ...ALL_BACKUP_CATEGORIES,
  ]);
  const [includeSecrets, setIncludeSecrets] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [pendingFileName, setPendingFileName] = useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = useState<CapiViewBackupFile | null>(null);
  const [pendingSummary, setPendingSummary] = useState<ParsedBackupSummary | null>(null);
  const [importCategories, setImportCategories] = useState<BackupCategoryId[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setStatusMessage(null);
      setErrorMessage(null);
      setPendingFileName(null);
      setPendingBackup(null);
      setPendingSummary(null);
      setImportCategories([]);
      setIsDragging(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const toggleCategory = (
    list: BackupCategoryId[],
    setter: React.Dispatch<React.SetStateAction<BackupCategoryId[]>>,
    id: BackupCategoryId
  ) => {
    setter(list.includes(id) ? list.filter((c) => c !== id) : [...list, id]);
  };

  const handleSaveNow = () => {
    setErrorMessage(null);
    const savedIso = onSaveAllNow();
    setStatusMessage(
      `Todas as configurações foram salvas localmente (${formatDateTimePt(savedIso)}).`
    );
  };

  const handleExport = () => {
    setErrorMessage(null);
    if (exportCategories.length === 0) {
      setErrorMessage('Selecione pelo menos uma categoria para exportar.');
      return;
    }

    try {
      onSaveAllNow();
      const snapshot = getCurrentSnapshot();
      const backupFile = createSettingsBackupFile({
        snapshot,
        categories: exportCategories,
        includeSecrets,
      });
      const jsonString = JSON.stringify(backupFile, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
      const fileName = buildBackupFileName();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatusMessage(`Backup exportado com sucesso: ${fileName}`);
    } catch (err) {
      setErrorMessage(
        `Não foi possível gerar o arquivo de backup: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const loadBackupFile = async (file: File) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const result = parseSettingsBackup(text);
      if (!result.ok || !result.backup || !result.summary) {
        setPendingFileName(null);
        setPendingBackup(null);
        setPendingSummary(null);
        setImportCategories([]);
        setErrorMessage(result.error ?? 'Arquivo de backup inválido.');
        return;
      }

      setPendingFileName(file.name);
      setPendingBackup(result.backup);
      setPendingSummary(result.summary);
      setImportCategories([...result.summary.availableCategories]);
    } catch {
      setErrorMessage('Falha ao ler o arquivo selecionado.');
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void loadBackupFile(file);
    }
    e.target.value = '';
  };

  const handleConfirmRestore = () => {
    if (!pendingBackup) return;
    setErrorMessage(null);
    if (importCategories.length === 0) {
      setErrorMessage('Selecione pelo menos uma categoria do arquivo para restaurar.');
      return;
    }

    onApplyBackup(pendingBackup, importCategories);
    const restoredNames = CATEGORY_META.filter((c) => importCategories.includes(c.id))
      .map((c) => c.title)
      .join(', ');
    setPendingFileName(null);
    setPendingBackup(null);
    setPendingSummary(null);
    setImportCategories([]);
    setStatusMessage(`Backup restaurado com sucesso (${restoredNames}). Tudo já foi aplicado!`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
      data-testid="settings-backup-modal"
      data-hotkey-capture="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#0B1018] border border-white/[0.12] shadow-2xl overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.08] bg-[#080C12] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-sky-400/12 border border-sky-400/30 text-sky-300 flex items-center justify-center shrink-0">
              <FileJson className="w-4.5 h-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="backup-modal-title"
                className="text-base font-bold text-zinc-50 tracking-tight"
              >
                Backup & Restauração de Configurações
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                Salve, exporte ou restaure overlays, transmissão, som e filtros em um único arquivo .json.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de backup"
            className="w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Conteúdo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Barra de Salvamento Local Rápido */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#0E1520] border border-white/[0.08]">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-100">
                Salvamento Local Instantâneo
              </div>
              <p className="text-[11px] text-zinc-400">
                Último salvamento: <span className="text-zinc-200 font-mono">{formatDateTimePt(lastSavedAt)}</span>
              </p>
            </div>
            <button
              type="button"
              data-testid="backup-save-now-btn"
              onClick={handleSaveNow}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Salvar Tudo Agora</span>
            </button>
          </div>

          {/* Avisos de sucesso / erro */}
          {statusMessage && (
            <div
              role="status"
              data-testid="backup-status-banner"
              className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              data-testid="backup-error-banner"
              className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200"
            >
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Grid principal: Exportar vs Importar */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Exportar */}
            <section className="flex flex-col justify-between gap-4 p-4 rounded-xl bg-[#0D131D] border border-white/[0.08]">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-sky-400" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-zinc-50">
                    Exportar Backup (.json)
                  </h3>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Gera um arquivo portátil com todas as suas configurações para guardar em pendrive ou nuvem antes de formatar o computador.
                </p>

                <div className="space-y-2 pt-1">
                  {CATEGORY_META.map(({ id, title, description, Icon }) => {
                    const checked = exportCategories.includes(id);
                    return (
                      <label
                        key={id}
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-sky-500/[0.07] border-sky-400/30'
                            : 'bg-white/[0.02] border-white/[0.06] hover:border-white/[0.12]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            toggleCategory(exportCategories, setExportCategories, id)
                          }
                          className="mt-0.5 rounded border-zinc-600 bg-zinc-900 text-sky-400 focus:ring-sky-400"
                        />
                        <Icon
                          className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5"
                          aria-hidden={true}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-zinc-100">{title}</div>
                          <div className="text-[11px] text-zinc-400 leading-snug">
                            {description}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-amber-500/[0.07] border border-amber-400/25 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="backup-include-secrets-checkbox"
                    checked={includeSecrets}
                    onChange={(e) => setIncludeSecrets(e.target.checked)}
                    className="mt-0.5 rounded border-amber-500/50 bg-zinc-900 text-amber-400 focus:ring-amber-400"
                  />
                  <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-amber-100">
                      Incluir chaves de transmissão (Stream Keys) e tokens
                    </div>
                    <div className="text-[11px] text-amber-200/75 leading-snug">
                      {includeSecrets
                        ? 'Facilita restaurar Twitch/YouTube prontos para live. Guarde o arquivo em local privado.'
                        : 'As chaves e tokens serão removidos do arquivo exportado.'}
                    </div>
                  </div>
                </label>
              </div>

              <button
                type="button"
                data-testid="backup-export-btn"
                onClick={handleExport}
                disabled={exportCategories.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Exportar Arquivo (.json)</span>
              </button>
            </section>

            {/* Importar */}
            <section className="flex flex-col justify-between gap-4 p-4 rounded-xl bg-[#0D131D] border border-white/[0.08]">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Upload className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-zinc-50">
                    Importar / Restaurar Backup
                  </h3>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Carregue um arquivo <span className="font-mono text-zinc-300">CapiView_Backup_*.json</span> para restaurar seu setup completo instantaneamente.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  data-testid="backup-file-input"
                  onChange={handleFileInputChange}
                  className="hidden"
                />

                {!pendingBackup || !pendingSummary ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) void loadBackupFile(file);
                    }}
                    className={`flex flex-col items-center justify-center text-center gap-2.5 p-6 rounded-xl border-2 border-dashed transition-colors min-h-[220px] ${
                      isDragging
                        ? 'border-emerald-400 bg-emerald-500/10'
                        : 'border-white/[0.12] bg-white/[0.02] hover:border-white/[0.22]'
                    }`}
                  >
                    <span className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 flex items-center justify-center">
                      <Upload className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-zinc-100">
                        Arraste seu arquivo .json aqui
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Você verá um resumo do backup antes de aplicar qualquer alteração.
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="backup-select-file-btn"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-1 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] text-zinc-100 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <FileJson className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                      <span>Selecionar Arquivo (.json)</span>
                    </button>
                  </div>
                ) : (
                  <div
                    data-testid="backup-import-preview"
                    className="space-y-3 p-3.5 rounded-xl bg-emerald-500/[0.06] border border-emerald-400/30"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-emerald-200 truncate">
                          {pendingFileName}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Exportado em {formatDateTimePt(pendingSummary.exportedAt)} · v{pendingSummary.version}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingFileName(null);
                          setPendingBackup(null);
                          setPendingSummary(null);
                          setImportCategories([]);
                        }}
                        className="text-[11px] text-zinc-400 hover:text-zinc-200 underline cursor-pointer shrink-0"
                      >
                        Trocar arquivo
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[11px] text-zinc-300">
                      {pendingSummary.overlayCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-white/[0.06] border border-white/[0.08]">
                          {pendingSummary.overlayCount}{' '}
                          {pendingSummary.overlayCount === 1 ? 'overlay' : 'overlays'}
                        </span>
                      )}
                      {pendingSummary.availableCategories.includes('streaming') && (
                        <span className="px-2 py-0.5 rounded bg-white/[0.06] border border-white/[0.08]">
                          {pendingSummary.configuredPlatformCount > 0
                            ? `${pendingSummary.configuredPlatformCount} plataforma(s) c/ chave`
                            : 'Transmissão (sem chaves)'}
                        </span>
                      )}
                      {pendingSummary.hasCustomAudio && (
                        <span className="px-2 py-0.5 rounded bg-white/[0.06] border border-white/[0.08]">
                          Som & Mixer
                        </span>
                      )}
                      {pendingSummary.consoleProfileCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-white/[0.06] border border-white/[0.08]">
                          {pendingSummary.consoleProfileCount} perfis de vídeo
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-semibold text-zinc-300">
                        Escolha o que restaurar:
                      </div>
                      {CATEGORY_META.filter((c) =>
                        pendingSummary.availableCategories.includes(c.id)
                      ).map(({ id, title }) => {
                        const checked = importCategories.includes(id);
                        return (
                          <label
                            key={id}
                            className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                toggleCategory(importCategories, setImportCategories, id)
                              }
                              className="rounded border-emerald-500/50 bg-zinc-900 text-emerald-400 focus:ring-emerald-400"
                            />
                            <span>{title}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {pendingBackup ? (
                <button
                  type="button"
                  data-testid="backup-apply-import-btn"
                  onClick={handleConfirmRestore}
                  disabled={importCategories.length === 0}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Restaurar Configurações Selecionadas</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.12] text-zinc-100 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  <span>Importar Backup (.json)</span>
                </button>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
