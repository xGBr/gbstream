import React, { useEffect, useMemo, useState } from 'react';
import { Keyboard, RotateCcw, X, Sparkles, Check } from 'lucide-react';
import type { HotkeyActionId, HotkeyBindings, HotkeyPresetId } from '../types/studio';
import {
  HOTKEY_ACTION_LABELS,
  HOTKEY_CATEGORY_LABELS,
  HOTKEY_PRESETS,
} from '../utils/defaultState';
import {
  detectActiveHotkeyPreset,
  findHotkeyConflict,
  formatHotkeyFromEvent,
} from '../utils/studioLogic';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  hotkeyBindings: HotkeyBindings;
  onUpdateHotkey: (action: HotkeyActionId, binding: string) => void;
  onApplyPreset: (presetId: HotkeyPresetId) => void;
  onResetHotkeys: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  open,
  onClose,
  hotkeyBindings,
  onUpdateHotkey,
  onApplyPreset,
  onResetHotkeys,
}) => {
  const [recordingAction, setRecordingAction] = useState<HotkeyActionId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activePreset = useMemo(
    () => detectActiveHotkeyPreset(hotkeyBindings, HOTKEY_PRESETS),
    [hotkeyBindings]
  );

  useEffect(() => {
    if (!open) {
      setRecordingAction(null);
      setNotice(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (recordingAction) {
        e.preventDefault();
        e.stopPropagation();

        if (e.key === 'Escape') {
          setRecordingAction(null);
          setNotice(null);
          return;
        }

        const formatted = formatHotkeyFromEvent(e);
        if (!formatted) {
          setNotice('Use Alt/Ctrl/Shift + tecla ou uma tecla F1–F12.');
          return;
        }

        const conflict = findHotkeyConflict(hotkeyBindings, recordingAction, formatted);
        if (conflict) {
          const conflictMeta = HOTKEY_ACTION_LABELS.find((item) => item.id === conflict);
          setNotice(
            `Atalho ${formatted} já está atribuído a "${conflictMeta?.label ?? conflict}".`
          );
          return;
        }

        onUpdateHotkey(recordingAction, formatted);
        setRecordingAction(null);
        setNotice(null);
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, recordingAction, hotkeyBindings, onUpdateHotkey, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      data-testid="shortcuts-modal"
      data-hotkey-capture="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setRecordingAction(null);
          onClose();
        }
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0B1018] border border-white/[0.12] shadow-2xl overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.08] bg-[#080C12] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-amber-400/12 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
              <Keyboard className="w-4.5 h-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="shortcuts-modal-title"
                className="text-base font-bold text-zinc-50 tracking-tight"
              >
                Atalhos de Teclado
              </h2>
              <p className="text-xs text-zinc-400">
                Clique em qualquer tecla para personalizar ou escolha um padrão de mercado abaixo.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="shortcuts-modal-reset"
              onClick={() => {
                setRecordingAction(null);
                setNotice(null);
                onResetHotkeys();
              }}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md bg-[#111622] border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white hover:border-white/25 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Redefinir Padrão</span>
            </button>

            <button
              type="button"
              data-testid="shortcuts-modal-close"
              onClick={onClose}
              aria-label="Fechar guia de atalhos"
              className="w-8 h-8 rounded-md bg-[#111622] border border-white/[0.1] text-zinc-400 hover:text-white hover:border-white/25 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Presets de Mercado */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#090D14] shrink-0">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              Perfis de Atalhos (Padrões de Mercado)
            </span>
            {activePreset === 'custom' && (
              <span className="text-[11px] font-mono text-cyan-300">
                Personalizado
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {HOTKEY_PRESETS.map((preset) => {
              const isSelected = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`hotkey-preset-${preset.id}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    setRecordingAction(null);
                    setNotice(null);
                    onApplyPreset(preset.id);
                  }}
                  className={`text-left px-3 py-2 rounded-lg border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400/12 border-amber-400/45 text-zinc-50'
                      : 'bg-[#0E1420] border-white/[0.08] text-zinc-300 hover:border-white/20 hover:bg-[#131B2A]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{preset.name}</span>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-zinc-400 leading-snug">
                    {preset.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Lista de Atalhos por Categoria */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {notice && (
            <div
              role="alert"
              data-testid="shortcuts-modal-notice"
              className="px-3 py-2 rounded-lg bg-amber-500/12 border border-amber-400/35 text-xs text-amber-200"
            >
              {notice}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {HOTKEY_CATEGORY_LABELS.map((category) => {
              const actions = HOTKEY_ACTION_LABELS.filter(
                (item) => item.category === category.id
              );
              return (
                <section
                  key={category.id}
                  className="rounded-xl bg-[#080C12] border border-white/[0.07] p-3.5 space-y-2.5"
                >
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 pb-1.5 border-b border-white/[0.06]">
                    {category.label}
                  </h3>

                  <div className="space-y-2.5">
                    {actions.map((item) => {
                      const isListening = recordingAction === item.id;
                      const binding = hotkeyBindings[item.id];
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-100 leading-snug">
                              {item.label}
                            </div>
                            <div className="text-[10.5px] text-zinc-500 leading-snug">
                              {item.description}
                            </div>
                          </div>

                          <button
                            type="button"
                            data-testid={`modal-hotkey-btn-${item.id}`}
                            onClick={() => {
                              setNotice(null);
                              setRecordingAction(isListening ? null : item.id);
                            }}
                            title={
                              isListening
                                ? 'Pressione a nova combinação ou Esc para cancelar'
                                : `Clique para alterar o atalho (${binding})`
                            }
                            className={`min-w-[82px] px-2.5 py-1 rounded-md font-mono text-[11px] font-semibold border transition-colors text-center shrink-0 cursor-pointer ${
                              isListening
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200 animate-pulse'
                                : 'bg-[#111722] border-white/[0.12] text-zinc-100 hover:border-amber-400/50 hover:text-amber-200'
                            }`}
                          >
                            {isListening ? 'Tecla...' : binding}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>

        {/* Rodapé informativo */}
        <div className="px-5 py-2.5 border-t border-white/[0.08] bg-[#080C12] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 shrink-0">
          <span>
            Dica: pressione <kbd className="px-1.5 py-0.5 rounded bg-[#141B28] border border-white/10 font-mono text-zinc-200">F1</kbd> ou{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-[#141B28] border border-white/10 font-mono text-zinc-200">Shift+?</kbd> em qualquer tela para abrir este guia.
          </span>
          <span className="text-zinc-500">
            Atalhos pausam automaticamente enquanto você digita em campos de texto.
          </span>
        </div>
      </div>
    </div>
  );
};
