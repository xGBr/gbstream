import React from 'react';
import { Languages } from 'lucide-react';
import type { TranslationStatus } from '../hooks/useGameTranslation';
import type { TranslationConfig, TranslationRegionPreset } from '../utils/gameTranslation';

interface TranslationPanelProps {
  config: TranslationConfig;
  status: TranslationStatus;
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
  status,
  onUpdate,
  toggleHotkey,
}) => {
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

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-zinc-100">Mostrar também na live</div>
            <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">
              Desligado: só você vê a tradução. Ligado: ela vai junto na transmissão e na gravação.
            </p>
          </div>
          <Switch
            checked={config.includeInLive}
            onChange={() => onUpdate({ includeInLive: !config.includeInLive })}
            label="Mostrar a tradução também na live"
            testId="translation-in-live"
          />
        </div>
      </div>

      <div className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-1.5">
        <label htmlFor="translation-glossary" className="text-xs font-medium text-zinc-100">
          Glossário do jogo
        </label>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Uma regra por linha, no formato <span className="text-zinc-200">original = tradução</span>.
          Serve para nomes de itens, personagens e menus.
        </p>
        <textarea
          id="translation-glossary"
          data-testid="translation-glossary"
          value={config.glossary}
          onChange={(e) => onUpdate({ glossary: e.target.value })}
          rows={6}
          spellCheck={false}
          placeholder={'Super Mushroom = Super Cogumelo\nStart Game = Iniciar jogo'}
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
