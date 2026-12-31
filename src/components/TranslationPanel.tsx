import React, { useMemo, useRef, useState } from 'react';
import { Download, Info, Languages, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useBuiltinGlossary } from '../hooks/useBuiltinGlossary';
import { copyTextToClipboard } from '../utils/diagnostics';
import type { TranslationStatus } from '../hooks/useGameTranslation';
import {
  DEFAULT_SUBTITLE_STYLE,
  GLOSSARY_MAX_CHARS,
  MAX_FIXED_REGIONS,
  MAX_GAME_PACKS,
  addGlossaryRule,
  newLocalId,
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
import { SwitchControl } from './inspector/controls';
import {
  clearTranslationHistory,
  requestTranslateNow,
  setRegionEditing,
  useRegionEditing,
  useTranslationHistory,
  useTranslationStatus,
} from '../utils/translationStore';

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const TEXT_COLOR_PRESETS: Array<{ label: string; value: string }> = [
  { label: 'Branco', value: '#F8FAFC' },
  { label: 'Amarelo', value: '#f4d52d' },
  { label: 'Ciano', value: '#67E8F9' },
  { label: 'Verde', value: '#86EFAC' },
  { label: 'Preto', value: '#111827' },
];

const BACKGROUND_COLOR_PRESETS: Array<{ label: string; value: string }> = [
  { label: 'Azul-escuro', value: '#111827' },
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
  translateNowHotkey?: string;
  /** Perfil de console/jogo em uso: um pacote de glossário pode ser ligado a ele. */
  activeProfileInfo?: { id: string; name: string; glossaryPackId?: string } | null;
  onLinkGlossaryPack?: (packId: string | null) => void;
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
}> = (props) => <SwitchControl {...props} />;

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
  translateNowHotkey,
  activeProfileInfo,
  onLinkGlossaryPack,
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
  const [confirmingClear, setConfirmingClear] = useState(false);

  // Glossário em edição: o geral ou o pacote do jogo ativo
  const activePack = config.gamePacks.find((p) => p.id === config.activePackId) ?? null;
  const [editTarget, setEditTarget] = useState<'general' | 'pack'>(activePack ? 'pack' : 'general');
  const editingPack = editTarget === 'pack' && activePack ? activePack : null;
  const targetText = editingPack ? editingPack.glossary : config.glossary;
  const setTargetText = (text: string) =>
    editingPack
      ? onUpdate({ gamePacks: config.gamePacks.map((p) => (p.id === editingPack.id ? { ...p, glossary: text } : p)) })
      : onUpdate({ glossary: text });
  const targetLabel = editingPack ? `pacote "${editingPack.name}"` : 'glossário geral';
  const glossaryCount = useMemo(() => parseGlossaryEntries(targetText).length, [targetText]);

  // Pacotes por jogo: criar, renomear e excluir (a confirmação fica na própria tela)
  const [packMode, setPackMode] = useState<null | 'new' | 'rename' | 'delete'>(null);
  const [packName, setPackName] = useState('');
  const handleSelectPack = (value: string) => {
    onUpdate({ activePackId: value || null });
    setEditTarget(value ? 'pack' : 'general');
    setPackMode(null);
  };
  const handleSavePackName = () => {
    const name = packName.trim();
    if (!name) return;
    if (packMode === 'new') {
      if (config.gamePacks.length >= MAX_GAME_PACKS) {
        setGlossaryFeedback(`Limite de ${MAX_GAME_PACKS} pacotes atingido.`);
        return;
      }
      const id = newLocalId('pack');
      onUpdate({ gamePacks: [...config.gamePacks, { id, name, glossary: '' }], activePackId: id });
      setEditTarget('pack');
    } else if (packMode === 'rename' && activePack) {
      onUpdate({ gamePacks: config.gamePacks.map((p) => (p.id === activePack.id ? { ...p, name } : p)) });
    }
    setPackMode(null);
    setPackName('');
  };
  const handleDeletePack = () => {
    if (!activePack) return;
    onUpdate({ gamePacks: config.gamePacks.filter((p) => p.id !== activePack.id), activePackId: null });
    setEditTarget('general');
    setPackMode(null);
    setGlossaryFeedback(`Pacote "${activePack.name}" excluído.`);
  };
  const linkedToProfile = Boolean(activePack && activeProfileInfo?.glossaryPackId === activePack.id);

  // Áreas fixas de leitura (desenhadas sobre o preview)
  const regionEditing = useRegionEditing();

  // Histórico de textos traduzidos, com correção e glossário em um clique
  const history = useTranslationHistory();
  const [historyFeedback, setHistoryFeedback] = useState<string | null>(null);
  const [editingHistoryId, setEditingHistoryId] = useState<number | null>(null);
  const [historyDraft, setHistoryDraft] = useState('');
  const saveRule = (source: string, target: string) => {
    const result = addGlossaryRule(targetText, source, target);
    if (result.status === 'invalid') {
      setHistoryFeedback('Não deu para salvar essa regra (texto vazio ou com "=").');
      return;
    }
    if (result.status === 'same') {
      setHistoryFeedback('Essa regra já está no glossário.');
    } else {
      setTargetText(result.text);
      setHistoryFeedback(
        `${result.status === 'added' ? 'Regra salva' : 'Regra atualizada'} no ${targetLabel}: ${source.trim()} = ${target.trim()}`
      );
    }
    setEditingHistoryId(null);
  };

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
      const merged = mergeGlossary(targetText, entries);
      if (merged.text.length > GLOSSARY_MAX_CHARS) {
        setGlossaryFeedback('O glossário ficaria grande demais. Importe um arquivo menor.');
        return;
      }
      setTargetText(merged.text);
      const parts = [`${merged.added} nova${merged.added === 1 ? '' : 's'}`];
      if (merged.updated > 0) parts.push(`${merged.updated} atualizada${merged.updated === 1 ? '' : 's'}`);
      if (ignored > 0) parts.push(`${ignored} linha${ignored === 1 ? '' : 's'} ignorada${ignored === 1 ? '' : 's'}`);
      setGlossaryFeedback(`Importado de ${file.name}: ${parts.join(', ')}.`);
    } catch {
      setGlossaryFeedback('Não foi possível ler o arquivo.');
    }
  };

  const handleExport = (format: 'txt' | 'csv') => {
    const entries = parseGlossaryEntries(targetText);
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
    if (!targetText.trim()) return;
    setConfirmingClear(true);
  };
  const handleConfirmClear = () => {
    setConfirmingClear(false);
    setTargetText('');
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
      <div className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-3">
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
        <button
          type="button"
          onClick={requestTranslateNow}
          data-testid="translate-now-btn"
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-400/15 border border-sky-400/40 hover:bg-sky-400/25 text-xs font-semibold text-sky-100 cursor-pointer"
        >
          <Languages className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Traduzir a tela agora{translateNowHotkey ? ` (${translateNowHotkey})` : ''}</span>
        </button>
        <p className="text-[11px] text-zinc-500 leading-snug -mt-1.5">
          Lê a tela inteira uma única vez e deixa a tradução na tela por alguns segundos. Boa para
          menus, inventário e tutoriais, e funciona mesmo com a tradução contínua desligada.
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

      <div className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-100">Onde ler o texto</span>
          <select
            data-testid="translation-region"
            value={config.region}
            onChange={(e) => onUpdate({ region: e.target.value as TranslationRegionPreset })}
            className="w-full rounded-lg bg-[#0c1220] border border-white/[0.1] px-2 py-1.5 text-xs text-zinc-100"
          >
            {REGION_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
            {config.regions.length > 0 && <option value="custom">Áreas fixas (as que você desenhou)</option>}
          </select>
          <span className="block text-[11px] text-zinc-500 leading-snug">
            Ler só onde ficam as legendas deixa mais rápido e evita traduzir o HUD.
          </span>
        </label>

        <div className="space-y-1.5" data-testid="translation-regions">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-100">Áreas fixas</span>
            <button
              type="button"
              onClick={() => setRegionEditing(!regionEditing)}
              disabled={!regionEditing && config.regions.length >= MAX_FIXED_REGIONS}
              data-testid="translation-region-draw"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>{regionEditing ? 'Concluir desenho' : 'Desenhar área'}</span>
            </button>
          </div>
          <p className="text-[11px] text-zinc-500 leading-snug">
            Marque na imagem só onde o jogo mostra texto (até {MAX_FIXED_REGIONS} áreas). O app lê apenas
            esses retângulos, o que é mais rápido e ignora o resto da tela.
          </p>
          {config.regions.map((r) => (
            <div
              key={r.id}
              data-testid="translation-region-item"
              className="flex items-center gap-2 rounded-lg bg-[#0c1220] border border-white/[0.08] px-2 py-1"
            >
              <input
                value={r.name}
                maxLength={40}
                aria-label="Nome da área"
                onChange={(e) =>
                  onUpdate({ regions: config.regions.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)) })
                }
                className="flex-1 min-w-0 bg-transparent text-xs text-zinc-100 outline-none"
              />
              <span className="text-[10px] text-zinc-500 tabular-nums">
                {Math.round(r.w * 100)}×{Math.round(r.h * 100)}%
              </span>
              <button
                type="button"
                aria-label={`Remover ${r.name}`}
                data-testid="translation-region-remove"
                onClick={() => onUpdate({ regions: config.regions.filter((x) => x.id !== r.id) })}
                className="p-1 rounded text-zinc-400 hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-zinc-100">Frequência</span>
          <select
            data-testid="translation-interval"
            value={config.intervalMs}
            onChange={(e) => onUpdate({ intervalMs: Number(e.target.value) })}
            className="w-full rounded-lg bg-[#0c1220] border border-white/[0.1] px-2 py-1.5 text-xs text-zinc-100"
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

      <div className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-medium text-zinc-100">Aparência da legenda</h3>
          <button
            type="button"
            onClick={() => onUpdate({ subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE } })}
            data-testid="translation-style-reset"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#0c1220] border border-white/[0.08] hover:bg-[#1a2334] text-[11px] text-zinc-300 cursor-pointer"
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
          <label htmlFor="translation-style-opacity" className="text-[11px] text-zinc-400 w-16 shrink-0">
            Opacidade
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
          <span className="text-[11px] text-zinc-300 w-28 shrink-0 whitespace-nowrap text-right tabular-nums">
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

      <div className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2" data-testid="translation-packs">
        <h3 className="text-xs font-medium text-zinc-100">Glossário por jogo</h3>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Cada jogo pode ter o seu glossário, sem misturar termos de um com o de outro. As regras do
          pacote ativo somam-se ao glossário geral e vencem em caso de conflito.
        </p>
        <div className="flex items-center gap-1.5">
          <select
            data-testid="translation-pack-select"
            value={config.activePackId ?? ''}
            onChange={(e) => handleSelectPack(e.target.value)}
            aria-label="Pacote de glossário do jogo"
            className="flex-1 min-w-0 rounded-lg bg-[#0c1220] border border-white/[0.1] px-2 py-1.5 text-xs text-zinc-100"
          >
            <option value="">Nenhum (só o glossário geral)</option>
            {config.gamePacks.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setPackMode('new');
              setPackName('');
            }}
            data-testid="translation-pack-new"
            title="Novo pacote"
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span>Novo</span>
          </button>
          {activePack && (
            <>
              <button
                type="button"
                onClick={() => {
                  setPackMode('rename');
                  setPackName(activePack.name);
                }}
                data-testid="translation-pack-rename"
                aria-label="Renomear pacote"
                title="Renomear"
                className="p-1.5 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-zinc-100 cursor-pointer"
              >
                <Pencil className="w-3 h-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setPackMode('delete')}
                data-testid="translation-pack-delete"
                aria-label="Excluir pacote"
                title="Excluir"
                className="p-1.5 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-zinc-100 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
        {(packMode === 'new' || packMode === 'rename') && (
          <div className="flex items-center gap-1.5">
            <input
              autoFocus
              value={packName}
              maxLength={40}
              onChange={(e) => setPackName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSavePackName();
                if (e.key === 'Escape') setPackMode(null);
              }}
              placeholder="Nome do jogo (ex.: Zelda, Pokémon)"
              data-testid="translation-pack-name"
              className="flex-1 min-w-0 rounded-lg bg-[#0c1220] border border-white/[0.1] px-2 py-1.5 text-xs text-zinc-100"
            />
            <button
              type="button"
              onClick={handleSavePackName}
              disabled={!packName.trim()}
              data-testid="translation-pack-save"
              className="px-2.5 py-1.5 rounded-md bg-sky-400 text-[11px] font-semibold text-slate-900 cursor-pointer disabled:opacity-40"
            >
              Salvar
            </button>
            <button
              type="button"
              onClick={() => setPackMode(null)}
              className="px-2 py-1.5 rounded-md bg-[#1a2334] text-[11px] text-zinc-200 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        )}
        {packMode === 'delete' && activePack && (
          <div
            role="alertdialog"
            aria-label="Confirmar exclusão do pacote"
            className="flex items-center gap-1.5 text-[11px] text-rose-200"
          >
            Excluir "{activePack.name}" e as regras dele?
            <button
              type="button"
              onClick={handleDeletePack}
              data-testid="translation-pack-delete-yes"
              className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-rose-100 font-semibold cursor-pointer"
            >
              Excluir
            </button>
            <button
              type="button"
              onClick={() => setPackMode(null)}
              className="px-2 py-0.5 rounded-md bg-[#1a2334] border border-white/[0.08] text-zinc-200 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        )}
        {activePack && activeProfileInfo && onLinkGlossaryPack && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0c1220] border border-white/[0.08] px-2 py-1.5">
            <span className="text-[11px] text-zinc-300 leading-snug">
              {linkedToProfile
                ? `Ligado ao perfil "${activeProfileInfo.name}": entra em uso quando ele for aplicado.`
                : `Ligar ao perfil "${activeProfileInfo.name}" para trocar de glossário junto com o perfil.`}
            </span>
            <button
              type="button"
              onClick={() => onLinkGlossaryPack(linkedToProfile ? null : activePack.id)}
              data-testid="translation-pack-link"
              className="shrink-0 px-2 py-1 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
            >
              {linkedToProfile ? 'Desligar' : 'Ligar'}
            </button>
          </div>
        )}
      </div>

      <div className="relative rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-1.5">
        <div className="flex items-center gap-1.5">
          <label htmlFor="translation-glossary" className="text-xs font-medium text-zinc-100">
            {editingPack ? `Pacote: ${editingPack.name}` : 'Glossário geral'}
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
                      className="px-2 py-1 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
                    >
                      Abrir pasta
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyGlossaryPath}
                      data-testid="translation-glossary-builtin-copy"
                      className="px-2 py-1 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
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
        {activePack && (
          <div className="inline-flex rounded-md overflow-hidden border border-white/[0.1]" role="group" aria-label="Qual glossário editar">
            {(['general', 'pack'] as const).map((target) => (
              <button
                key={target}
                type="button"
                aria-pressed={editTarget === target}
                data-testid={`translation-edit-${target}`}
                onClick={() => setEditTarget(target)}
                className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  editTarget === target ? 'bg-sky-400 text-slate-900' : 'bg-[#0c1220] text-zinc-300 hover:bg-[#1a2334]'
                }`}
              >
                {target === 'general' ? 'Geral' : activePack.name}
              </button>
            ))}
          </div>
        )}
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
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
            <span>Importar</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('txt')}
            data-testid="translation-glossary-export-txt"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            <span>Exportar .txt</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            data-testid="translation-glossary-export-csv"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-[11px] font-medium text-zinc-100 cursor-pointer"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            <span>Exportar .csv</span>
          </button>
          <button
            type="button"
            onClick={handleClear}
            data-testid="translation-glossary-clear"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0c1220] border border-white/[0.08] hover:bg-[#1a2334] text-[11px] font-medium text-zinc-300 cursor-pointer"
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
                className="px-2 py-0.5 rounded-md bg-[#1a2334] border border-white/[0.08] text-zinc-200 cursor-pointer"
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
          value={targetText}
          onChange={(e) => setTargetText(e.target.value)}
          rows={6}
          spellCheck={false}
          placeholder={'Super Mushroom = Super Cogumelo;\nStart Game = Iniciar jogo;'}
          className="w-full rounded-lg bg-[#0c1220] border border-white/[0.1] px-2 py-1.5 text-xs text-zinc-100 font-mono"
        />
      </div>

      <div className="rounded-xl bg-[#111827] border border-white/[0.08] p-3 space-y-2" data-testid="translation-history">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-medium text-zinc-100">Últimas traduções</h3>
          {history.length > 0 && (
            <button
              type="button"
              onClick={clearTranslationHistory}
              data-testid="translation-history-clear"
              className="px-2 py-1 rounded-md bg-[#0c1220] border border-white/[0.08] hover:bg-[#1a2334] text-[11px] text-zinc-300 cursor-pointer"
            >
              Limpar
            </button>
          )}
        </div>
        <p className="text-[11px] text-zinc-500 leading-snug">
          Errou um nome ou uma frase? Corrija e salve no {targetLabel} para valer nas próximas leituras.
        </p>
        {historyFeedback && (
          <p role="status" className="text-[11px] text-sky-300" data-testid="translation-history-feedback">
            {historyFeedback}
          </p>
        )}
        {history.length === 0 ? (
          <p className="text-[11px] text-zinc-500">As traduções aparecem aqui conforme o jogo mostra textos.</p>
        ) : (
          <ul className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
            {history.slice(0, 20).map((item) => (
              <li
                key={item.id}
                data-testid="translation-history-item"
                className="rounded-lg bg-[#0c1220] border border-white/[0.06] p-2 space-y-1"
              >
                <div className="text-[11px] text-zinc-500 break-words">{item.source}</div>
                {editingHistoryId === item.id ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      autoFocus
                      value={historyDraft}
                      onChange={(e) => setHistoryDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveRule(item.source, historyDraft);
                        if (e.key === 'Escape') setEditingHistoryId(null);
                      }}
                      data-testid="translation-history-edit-input"
                      aria-label="Tradução corrigida"
                      className="flex-1 min-w-0 rounded-md bg-[#111827] border border-white/[0.12] px-2 py-1 text-xs text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => saveRule(item.source, historyDraft)}
                      data-testid="translation-history-edit-save"
                      className="px-2 py-1 rounded-md bg-sky-400 text-[11px] font-semibold text-slate-900 cursor-pointer"
                    >
                      Salvar
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingHistoryId(null)}
                      className="px-2 py-1 rounded-md bg-[#1a2334] text-[11px] text-zinc-200 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start gap-1.5">
                    <div className="flex-1 min-w-0 text-xs text-zinc-100 break-words">{item.text}</div>
                    <button
                      type="button"
                      onClick={() => saveRule(item.source, item.text)}
                      data-testid="translation-history-add"
                      title={`Salvar no ${targetLabel}`}
                      aria-label={`Salvar "${item.source}" no ${targetLabel}`}
                      className="p-1 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-zinc-100 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingHistoryId(item.id);
                        setHistoryDraft(item.text);
                      }}
                      data-testid="translation-history-edit"
                      title="Corrigir a tradução"
                      aria-label={`Corrigir a tradução de "${item.source}"`}
                      className="p-1 rounded-md bg-[#1a2334] hover:bg-zinc-700 text-zinc-100 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-[11px] text-zinc-500 leading-relaxed">
        Tradução automática de inglês para português. Pode errar nomes e gírias e às vezes usa
        português de Portugal. Funciona melhor em menus e legendas com letra clara.
      </p>
    </div>
  );
};

export default TranslationPanel;
