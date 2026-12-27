import React, { useMemo, useRef, useState } from 'react';
import { Download, Info, Languages, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useBuiltinGlossary } from '../hooks/useBuiltinGlossary';
import { copyTextToClipboard } from '../utils/diagnostics';
import type { TranslationStatus } from '../hooks/useGameTranslation';
import {
  DEFAULT_SUBTITLE_STYLE,
  GLOSSARY_MAX_CHARS,
  SUBTITLE_FONT_SCALE_MAX,
  SUBTITLE_FONT_SCALE_MIN,
  sanitizeSubtitleStyle,
  type SubtitleStyle,
  glossaryToCsv,
  importGlossaryText,
  mergeGlossary,
  parseGlossaryEntries,
  serializeGlossary,
  type TranslationConfig,
  type TranslationRegionPreset,
} from '../utils/gameTranslation';
import { getInvoke } from '../utils/tauri';
import { useTranslationStatus } from '../utils/translationStore';

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const TEXT_COLOR_PRESETS: Array<{ label: string; value: string }> = [
  { label: 'Branco', value: '#F8FAFC' },
  { label: 'Amarelo', value: '#FDE047' },
  { label: 'Ciano', value: '#67E8F9' },
  { label: 'Verde', value: '#86EFAC' },
  { label: 'Preto', value: '#0B0F17' },
];

const BACKGROUND_COLOR_PRESETS: Array<{ label: string; value: string }> = [
  { label: 'Azul-escuro', value: '#0B0F17' },
  { label: 'Preto', value: '#000000' },
  { label: 'Cinza', value: '#3F3F46' },
  { label: 'Roxo', value: '#2E1065' },
  { label: 'Branco', value: '#FFFFFF' },
];

const ColorField: React.FC<{
  label: string;
  value: string;
  presets: Array<{ label: string; value: string }>;
  onChange: (value: string) => void;
  testId: string;
}> = ({ label, value, presets, onChange, testId }) => (
  <div className="flex items-center gap-2">
    <span className="text-[11px] text-zinc-400 w-12 shrink-0">{label}</span>
    <div className="flex items-center gap-1.5 flex-wrap">
      {presets.map((preset) => (
        <button
          key={preset.value}
          type="button"
          title={preset.label}
          aria-label={`${label}: ${preset.label}`}
          aria-pressed={value.toLowerCase() === preset.value.toLowerCase()}
          onClick={() => onChange(preset.value)}
          className={`w-5 h-5 rounded-full border cursor-pointer ${
            value.toLowerCase() === preset.value.toLowerCase()
              ? 'border-sky-400 ring-2 ring-sky-400/40'
              : 'border-white/30'
          }`}
          style={{ backgroundColor: preset.value }}
        />
      ))}
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        aria-label={`${label}: escolher outra cor`}
        data-testid={testId}
        className="w-6 h-6 p-0 bg-transparent border-0 cursor-pointer"
      />
    </div>
  </div>
);

function hexToRgbParts(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

function downloadTextFile(fileName: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

interface TranslationPanelProps {
  config: TranslationConfig;
  onUpdate: (patch: Partial<TranslationConfig>) => void;
  toggleHotkey?: string;
}

const OCR_INSTALL_COMMAND = 'Add-WindowsCapability -Online -Name "Language.OCR~~~en-US~0.0.1.0"';

const REGION_OPTIONS: Array<{ id: TranslationRegionPreset; label: string }> = [
  { id: 'bottom', label: 'Parte de baixo (diálogos e legendas)' },
  { id: 'top', label: 'Parte de cima' },
  { id: 'full', label: 'Tela toda (mais pesado)' },
];

const INTERVAL_OPTIONS = [
  { ms: 500, label: 'Rápido (0,5 s)' },
  { ms: 1000, label: 'Normal (1 s)' },
  { ms: 2000, label: 'Econômico (2 s)' },
];

const Switch: React.FC<{
  checked: boolean;
  onChange: () => void;
  label: string;
  testId?: string;
}> = ({ checked, onChange, label, testId }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    data-testid={testId}
    onClick={onChange}
    className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
      checked ? 'bg-sky-400' : 'bg-zinc-700'
    }`}
  >
    <span
      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
        checked ? 'translate-x-4' : ''
      }`}
    />
  </button>
);

function statusText(status: TranslationStatus): { tone: 'ok' | 'warn' | 'info'; text: string } {
  switch (status.kind) {
    case 'off':
      return { tone: 'info', text: 'Desligada.' };
    case 'starting':
      return { tone: 'info', text: 'Carregando o tradutor… na primeira vez leva alguns segundos.' };
    case 'running':
      return {
        tone: 'ok',
        text: `Lendo a tela: OCR ${Math.round(status.ocrMs)} ms · tradução ${Math.round(
          status.translateMs
        )} ms · ${status.blocks} ${status.blocks === 1 ? 'trecho' : 'trechos'} em inglês.`,
      };
    case 'no-signal':
      return { tone: 'warn', text: 'Sem imagem da placa de captura.' };
    case 'unsupported':
      return {
        tone: 'warn',
        text: 'Disponível só no app instalado do Windows (usa o OCR do próprio Windows).',
      };
    case 'missing-english':
      return {
        tone: 'warn',
        text: 'O Windows não tem o OCR de inglês instalado. Veja o comando abaixo.',
      };
    case 'error':
      return { tone: 'warn', text: `Erro: ${status.message}` };
  }
}

const TranslationPanel: React.FC<TranslationPanelProps> = ({
  config,
  onUpdate,
  toggleHotkey,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [glossaryFeedback, setGlossaryFeedback] = useState<string | null>(null);
  const builtinGlossary = useBuiltinGlossary();
  const builtinCount = builtinGlossary?.entries.length ?? 0;

  const handleCopyGlossaryPath = async () => {
    if (!builtinGlossary) return;
    const ok = await copyTextToClipboard(builtinGlossary.path);
    setGlossaryFeedback(ok ? 'Caminho do arquivo copiado.' : 'Não consegui copiar o caminho.');
  };

  const handleOpenGlossaryFolder = () => {
    if (!builtinGlossary) return;
    const invoke = getInvoke();
    void invoke?.('open_output_folder', { path: builtinGlossary.folder }).catch(() =>
      setGlossaryFeedback('Não consegui abrir a pasta. Copie o caminho e abra pelo Explorador.')
    );
  };
  const glossaryCount = useMemo(() => parseGlossaryEntries(config.glossary).length, [config.glossary]);
  const [confirmingClear, setConfirmingClear] = useState(false);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setGlossaryFeedback('Arquivo grande demais (máximo 2 MB).');
      return;
    }
    try {
      const { entries, ignored } = importGlossaryText(await file.text());
      if (entries.length === 0) {
        setGlossaryFeedback(
          'Nenhuma regra encontrada. Use "original = tradução" ou duas colunas separadas por ";".'
        );
        return;
      }
      const merged = mergeGlossary(config.glossary, entries);
      if (merged.text.length > GLOSSARY_MAX_CHARS) {
        setGlossaryFeedback('O glossário ficaria grande demais. Importe um arquivo menor.');
        return;
      }
      onUpdate({ glossary: merged.text });
      const parts = [`${merged.added} nova${merged.added === 1 ? '' : 's'}`];
      if (merged.updated > 0) parts.push(`${merged.updated} atualizada${merged.updated === 1 ? '' : 's'}`);
      if (ignored > 0) parts.push(`${ignored} linha${ignored === 1 ? '' : 's'} ignorada${ignored === 1 ? '' : 's'}`);
      setGlossaryFeedback(`Importado de ${file.name}: ${parts.join(', ')}.`);
    } catch {
      setGlossaryFeedback('Não foi possível ler o arquivo.');
    }
  };

  const handleExport = (format: 'txt' | 'csv') => {
    const entries = parseGlossaryEntries(config.glossary);
    if (entries.length === 0) {
      setGlossaryFeedback('O glossário está vazio, não há o que exportar.');
      return;
    }
    if (format === 'csv') {
      downloadTextFile('glossario-capiview.csv', glossaryToCsv(entries), 'text/csv;charset=utf-8');
    } else {
      downloadTextFile(
        'glossario-capiview.txt',
        `${serializeGlossary(entries)}\n`,
        'text/plain;charset=utf-8'
      );
    }
    setGlossaryFeedback(`${entries.length} regra${entries.length === 1 ? '' : 's'} exportada${entries.length === 1 ? '' : 's'} em .${format}.`);
  };

  // "Limpar" pede uma confirmação dentro da própria tela (sem a janela do sistema, que destoa do tema)
  const handleClear = () => {
    if (!config.glossary.trim()) return;
    setConfirmingClear(true);
  };
  const handleConfirmClear = () => {
    setConfirmingClear(false);
    onUpdate({ glossary: '' });
    setGlossaryFeedback('Glossário apagado.');
  };

  const style = config.subtitleStyle;
  const updateStyle = (patch: Partial<SubtitleStyle>) =>
    onUpdate({ subtitleStyle: sanitizeSubtitleStyle({ ...style, ...patch }) });

  const status = useTranslationStatus();
  const info = statusText(status);
  const toneClass =
    info.tone === 'ok'
      ? 'text-emerald-300'
      : info.tone === 'warn'
      ? 'text-amber-300'
      : 'text-zinc-400';

  return (
    <div className="space-y-4" data-testid="inspector-panel-translate">
      <div className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-3">
        <div className="flex items-center gap-1.5">
          <Languages className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
          <h2 className="text-xs font-semibold text-zinc-100">Tradução de jogos (beta)</h2>
        </div>

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-zinc-100">Traduzir texto do jogo</div>
            <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">
              Lê o texto em inglês da tela e coloca a tradução em português por cima, tudo no seu
              computador, sem internet.
              {toggleHotkey ? ` Atalho: ${toggleHotkey}.` : ''}
            </p>
          </div>
          <Switch
            checked={config.enabled}
            onChange={() => onUpdate({ enabled: !config.enabled })}
            label="Traduzir texto do jogo"
            testId="translation-toggle"
          />
        </div>

        <p data-testid="translation-status" className={`text-[11px] leading-relaxed ${toneClass}`}>
          {info.text}
        </p>
        {status.kind === 'missing-english' && (
          <div className="space-y-1">
            <p className="text-[11px] text-zinc-400">
              Abra o PowerShell como administrador, cole o comando e tente de novo:
            </p>
            <code className="block select-all break-all rounded bg-black/40 px-2 py-1.5 text-[10px] text-sky-200">
              {OCR_INSTALL_COMMAND}
            </code>
          </div>
        )}
      </div>

      <div className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-100">Onde ler o texto</span>
          <select
            data-testid="translation-region"
            value={config.region}
            onChange={(e) => onUpdate({ region: e.target.value as TranslationRegionPreset })}
            className="w-full rounded-lg bg-[#090C11] border border-white/[0.1] px-2 py-1.5 text-xs text-zinc-100"
          >
            {REGION_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <span className="block text-[11px] text-zinc-500 leading-snug">
            Ler só onde ficam as legendas deixa mais rápido e evita traduzir o HUD.
          </span>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-100">Frequência</span>
          <select
            data-testid="translation-interval"
            value={config.intervalMs}
            onChange={(e) => onUpdate({ intervalMs: Number(e.target.value) })}
            className="w-full rounded-lg bg-[#090C11] border border-white/[0.1] px-2 py-1.5 text-xs text-zinc-100"
          >
            {INTERVAL_OPTIONS.map((opt) => (
              <option key={opt.ms} value={opt.ms}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <p className="text-[11px] text-zinc-400 leading-relaxed">
          A tradução aparece no preview e também entra nos prints e nas gravações.
        </p>
      </div>

      <div className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-medium text-zinc-100">Aparência da legenda</h3>
          <button
            type="button"
            onClick={() => onUpdate({ subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE } })}
            data-testid="translation-style-reset"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] hover:bg-zinc-800 text-[11px] text-zinc-300 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Padrão</span>
          </button>
        </div>

        <div
          data-testid="translation-style-preview"
          className="rounded-lg p-3 flex items-center justify-center min-h-[72px] overflow-hidden"
          style={{
            background:
              'linear-gradient(135deg, #7DD3FC 0%, #86EFAC 45%, #FDE68A 100%)',
          }}
        >
          <span
            className="inline-block rounded-md px-2.5 py-1.5 font-semibold leading-tight text-center"
            style={{
              color: style.textColor,
              backgroundColor: `rgba(${hexToRgbParts(style.backgroundColor)}, ${style.backgroundOpacity / 100})`,
              fontSize: `${(14 * style.fontScale) / 100}px`,
              border: style.border ? '1.5px solid rgba(56, 189, 248, 0.55)' : '1.5px solid transparent',
              textShadow:
                style.backgroundOpacity < 60
                  ? '0 0 3px rgba(0,0,0,0.9), 0 0 3px rgba(0,0,0,0.9)'
                  : undefined,
            }}
          >
            Você encontrou um Super Cogumelo!
          </span>
        </div>

        <ColorField
          label="Texto"
          value={style.textColor}
          presets={TEXT_COLOR_PRESETS}
          onChange={(value) => updateStyle({ textColor: value })}
          testId="translation-style-text-color"
        />
        <ColorField
          label="Fundo"
          value={style.backgroundColor}
          presets={BACKGROUND_COLOR_PRESETS}
          onChange={(value) => updateStyle({ backgroundColor: value })}
          testId="translation-style-bg-color"
        />

        <div className="flex items-center gap-2">
          <label htmlFor="translation-style-opacity" className="text-[11px] text-zinc-400 w-12 shrink-0">
            Fundo
          </label>
          <input
            id="translation-style-opacity"
            data-testid="translation-style-opacity"
            type="range"
            min={0}
            max={100}
            step={1}
            value={style.backgroundOpacity}
            onChange={(e) => updateStyle({ backgroundOpacity: Number(e.target.value) })}
            className="flex-1 accent-sky-400"
            aria-label="Opacidade do fundo da legenda"
          />
          <span className="text-[11px] text-zinc-300 w-24 text-right tabular-nums">
            {style.backgroundOpacity === 0
              ? 'sem fundo'
              : `${style.backgroundOpacity}% sólido`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="translation-style-size" className="text-[11px] text-zinc-400 w-12 shrink-0">
            Tamanho
          </label>
          <input
            id="translation-style-size"
            data-testid="translation-style-size"
            type="range"
            min={SUBTITLE_FONT_SCALE_MIN}
            max={SUBTITLE_FONT_SCALE_MAX}
            step={5}
            value={style.fontScale}
            onChange={(e) => updateStyle({ fontScale: Number(e.target.value) })}
            className="flex-1 accent-sky-400"
            aria-label="Tamanho do texto da legenda"
          />
          <span className="text-[11px] text-zinc-300 w-24 text-right tabular-nums">
            {style.fontScale}% {style.fontScale === 100 ? '(automático)' : ''}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-300">Contorno colorido em volta da caixa</span>
          <Switch
            checked={style.border}
            onChange={() => updateStyle({ border: !style.border })}
            label="Contorno colorido em volta da caixa"
            testId="translation-style-border"
          />
        </div>
      </div>

      <div className="relative rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-1.5">
        <div className="flex items-center gap-1.5">
          <label htmlFor="translation-glossary" className="text-xs font-medium text-zinc-100">
            Glossário do jogo
          </label>
          {builtinGlossary && (
            <span className="group inline-flex" data-testid="translation-glossary-builtin-info">
              <button
                type="button"
                aria-label="Sobre o glossário padrão que já vem com o app"
                aria-describedby="translation-glossary-builtin-tip"
                className="p-0.5 rounded text-sky-300 hover:text-sky-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 cursor-help"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span
                id="translation-glossary-builtin-tip"
                role="tooltip"
                className="hidden group-hover:block group-focus-within:block absolute inset-x-1 bottom-[calc(100%-2rem)] z-40"
              >
                <span className="block rounded-lg bg-zinc-950 border border-white/[0.12] shadow-xl p-3 space-y-2 text-[11px] leading-relaxed text-zinc-300 font-normal">
                  <span className="block">
                    O app já traz um glossário padrão com{' '}
                    <strong className="text-zinc-100">{builtinCount.toLocaleString('pt-BR')} regras</strong>{' '}
                    (menus, itens e nomes de jogos da Nintendo e de outros). Ele não aparece na caixa
                    abaixo, mas está sempre valendo.
                  </span>
                  <span className="block">
                    O que você digitar aqui <strong className="text-zinc-100">soma-se</strong> a ele e,
                    se repetir um termo, o seu vence.
                  </span>
                  <span className="block">
                    Para editar o arquivo padrão, ele está em:
                    <span
                      data-testid="translation-glossary-builtin-path"
                      className="mt-1 block rounded bg-black/50 border border-white/[0.08] px-2 py-1 font-mono text-[10px] text-sky-200 break-all select-all"
                    >
                      {builtinGlossary.path}
                    </span>
                  </span>
                  <span className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={handleOpenGlossaryFolder}
                      data-testid="translation-glossary-builtin-open"
                      className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
                    >
                      Abrir pasta
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyGlossaryPath}
                      data-testid="translation-glossary-builtin-copy"
                      className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
                    >
                      Copiar caminho
                    </button>
                  </span>
                  <span className="block text-zinc-400">
                    Reinicie o CapiView depois de editar o arquivo. Atualizar o app restaura o arquivo
                    original, então guarde suas regras pessoais na caixa abaixo.
                  </span>
                  <span className="block text-zinc-400">
                    Termos de uma palavra só ("Use", "Take") valem quando aparecem sozinhos na tela,
                    para não estragar frases de diálogo.
                  </span>
                </span>
              </span>
            </span>
          )}
        </div>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Formato <span className="text-zinc-200">original = tradução</span>, uma regra por linha ou
          várias separadas por <span className="text-zinc-200">;</span>. Serve para nomes de itens,
          personagens e menus. Também dá para importar um .txt ou .csv (duas colunas, com ";").
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.csv,.tsv,text/plain,text/csv"
            onChange={handleImportFile}
            className="hidden"
            data-testid="translation-glossary-file"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            data-testid="translation-glossary-import"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
            <span>Importar</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('txt')}
            data-testid="translation-glossary-export-txt"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            <span>Exportar .txt</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            data-testid="translation-glossary-export-csv"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            <span>Exportar .csv</span>
          </button>
          <button
            type="button"
            onClick={handleClear}
            data-testid="translation-glossary-clear"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 border border-white/[0.08] hover:bg-zinc-800 text-[11px] font-medium text-zinc-300 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" aria-hidden="true" />
            <span>Limpar</span>
          </button>
          {confirmingClear && (
            <span
              role="alertdialog"
              aria-label="Confirmar limpeza do glossário"
              data-testid="translation-glossary-clear-confirm"
              className="inline-flex items-center gap-1.5 text-[11px] text-rose-200"
            >
              Apagar todas as regras?
              <button
                type="button"
                onClick={handleConfirmClear}
                data-testid="translation-glossary-clear-yes"
                className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-rose-100 font-semibold cursor-pointer"
              >
                Apagar
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                data-testid="translation-glossary-clear-no"
                className="px-2 py-0.5 rounded-md bg-zinc-800 border border-white/[0.08] text-zinc-200 cursor-pointer"
              >
                Cancelar
              </button>
            </span>
          )}
          <span className="ml-auto text-[11px] text-zinc-500" data-testid="translation-glossary-count">
            {glossaryCount} regra{glossaryCount === 1 ? '' : 's'}{builtinCount > 0 ? ` + ${builtinCount.toLocaleString('pt-BR')} padrão` : ''}
          </span>
        </div>
        {glossaryFeedback && (
          <p role="status" className="text-[11px] text-sky-300" data-testid="translation-glossary-feedback">
            {glossaryFeedback}
          </p>
        )}
        <textarea
          id="translation-glossary"
          data-testid="translation-glossary"
          value={config.glossary}
          onChange={(e) => onUpdate({ glossary: e.target.value })}
          rows={6}
          spellCheck={false}
          placeholder={'Super Mushroom = Super Cogumelo;\nStart Game = Iniciar jogo;'}
          className="w-full rounded-lg bg-[#090C11] border border-white/[0.1] px-2 py-1.5 text-xs text-zinc-100 font-mono"
        />
      </div>

      <p className="text-[11px] text-zinc-500 leading-relaxed">
        Tradução automática de inglês para português. Pode errar nomes e gírias e às vezes usa
        português de Portugal. Funciona melhor em menus e legendas com letra clara.
      </p>
    </div>
  );
};

export default TranslationPanel;
