/**
 * Lógica pura da tradução de jogos em tempo real:
 * OCR (linhas) → blocos de texto → filtro → glossário → caixas desenhadas no canvas.
 */

export type TranslationRegionPreset = 'full' | 'bottom' | 'top' | 'custom';

export interface TranslationConfig {
  enabled: boolean;
  region: TranslationRegionPreset;
  /** Intervalo mínimo entre leituras de OCR. */
  intervalMs: number;
  /** Uma entrada por linha: "termo original = tradução". */
  glossary: string;
  /** Aparência da caixa de tradução desenhada sobre o jogo. */
  subtitleStyle: SubtitleStyle;
  /** Glossários separados por jogo; o geral (`glossary`) vale para todos. */
  gamePacks: GamePack[];
  /** Pacote usado agora; as regras dele vencem as do glossário geral. */
  activePackId: string | null;
  /** Áreas fixas desenhadas pelo usuário (valem quando `region` é "custom"). */
  regions: FixedRegion[];
}

/** Glossário de um jogo, no mesmo formato do glossário geral. */
export interface GamePack {
  id: string;
  name: string;
  glossary: string;
}

/** Retângulo fixo de leitura, em frações da imagem já cortada (0 a 1). */
export interface FixedRegion {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MAX_GAME_PACKS = 30;
export const MAX_FIXED_REGIONS = 4;
export const MIN_REGION_FRACTION = 0.05;

/** Aparência da legenda: cores, transparência do fundo e tamanho do texto. */
export interface SubtitleStyle {
  /** Cor do texto, "#RRGGBB". */
  textColor: string;
  /** Cor do fundo da caixa, "#RRGGBB". */
  backgroundColor: string;
  /** Opacidade do fundo, de 0 (transparente) a 100 (sólido). */
  backgroundOpacity: number;
  /** Tamanho do texto em % do tamanho automático. */
  fontScale: number;
  /** Contorno colorido em volta da caixa. */
  border: boolean;
}

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  textColor: '#F8FAFC',
  backgroundColor: '#111827',
  backgroundOpacity: 96,
  fontScale: 100,
  border: true,
};

export const SUBTITLE_FONT_SCALE_MIN = 70;
export const SUBTITLE_FONT_SCALE_MAX = 200;

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function sanitizeSubtitleStyle(raw: unknown): SubtitleStyle {
  const base = DEFAULT_SUBTITLE_STYLE;
  if (!raw || typeof raw !== 'object') return { ...base };
  const r = raw as Record<string, unknown>;
  const opacity = Number(r.backgroundOpacity);
  const scale = Number(r.fontScale);
  return {
    textColor: typeof r.textColor === 'string' && HEX_COLOR.test(r.textColor) ? r.textColor : base.textColor,
    backgroundColor:
      typeof r.backgroundColor === 'string' && HEX_COLOR.test(r.backgroundColor)
        ? r.backgroundColor
        : base.backgroundColor,
    backgroundOpacity: Number.isFinite(opacity)
      ? Math.min(100, Math.max(0, Math.round(opacity)))
      : base.backgroundOpacity,
    fontScale: Number.isFinite(scale)
      ? Math.min(SUBTITLE_FONT_SCALE_MAX, Math.max(SUBTITLE_FONT_SCALE_MIN, Math.round(scale)))
      : base.fontScale,
    border: typeof r.border === 'boolean' ? r.border : base.border,
  };
}

export const DEFAULT_TRANSLATION_CONFIG: TranslationConfig = {
  enabled: false,
  region: 'bottom',
  intervalMs: 1000,
  glossary: '',
  subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE },
  gamePacks: [],
  activePackId: null,
  regions: [],
};

export interface RegionFractions {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function regionForPreset(preset: TranslationRegionPreset): RegionFractions {
  switch (preset) {
    case 'bottom':
      return { x: 0, y: 0.6, w: 1, h: 0.4 };
    case 'top':
      return { x: 0, y: 0, w: 1, h: 0.4 };
    default:
      return { x: 0, y: 0, w: 1, h: 1 };
  }
}

export function sanitizeTranslationConfig(raw: unknown): TranslationConfig {
  const base = DEFAULT_TRANSLATION_CONFIG;
  if (!raw || typeof raw !== 'object') return { ...base };
  const r = raw as Record<string, unknown>;
  const gamePacks = sanitizeGamePacks(r.gamePacks);
  const regions = sanitizeFixedRegions(r.regions);
  const rawRegion =
    r.region === 'full' || r.region === 'bottom' || r.region === 'top' || r.region === 'custom'
      ? r.region
      : base.region;
  // Sem nenhuma área desenhada, "custom" não tem o que ler: volta ao padrão
  const region = rawRegion === 'custom' && regions.length === 0 ? base.region : rawRegion;
  const interval = Number(r.intervalMs);
  return {
    enabled: r.enabled === true,
    region,
    gamePacks,
    activePackId:
      typeof r.activePackId === 'string' && gamePacks.some((p) => p.id === r.activePackId)
        ? r.activePackId
        : null,
    regions,
    intervalMs: Number.isFinite(interval) ? Math.min(3000, Math.max(500, Math.round(interval))) : base.intervalMs,
    glossary: typeof r.glossary === 'string' ? r.glossary.slice(0, GLOSSARY_MAX_CHARS) : '',
    subtitleStyle: sanitizeSubtitleStyle(r.subtitleStyle),
  };
}

function clampFraction(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function cleanName(value: unknown, fallback: string): string {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  return text || fallback;
}

export function sanitizeGamePacks(raw: unknown): GamePack[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const packs: GamePack[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id.trim().slice(0, 48) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    packs.push({
      id,
      name: cleanName(r.name, 'Jogo'),
      glossary: typeof r.glossary === 'string' ? r.glossary.slice(0, GLOSSARY_MAX_CHARS) : '',
    });
    if (packs.length >= MAX_GAME_PACKS) break;
  }
  return packs;
}

export function sanitizeFixedRegions(raw: unknown): FixedRegion[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const regions: FixedRegion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id.trim().slice(0, 48) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const x = clampFraction(r.x, 0, 1 - MIN_REGION_FRACTION, 0);
    const y = clampFraction(r.y, 0, 1 - MIN_REGION_FRACTION, 0);
    regions.push({
      id,
      name: cleanName(r.name, `Área ${regions.length + 1}`),
      x,
      y,
      w: clampFraction(r.w, MIN_REGION_FRACTION, 1 - x, MIN_REGION_FRACTION),
      h: clampFraction(r.h, MIN_REGION_FRACTION, 1 - y, MIN_REGION_FRACTION),
    });
    if (regions.length >= MAX_FIXED_REGIONS) break;
  }
  return regions;
}

export function newLocalId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Glossário que vale agora: o geral mais o do jogo ativo (as regras do jogo vencem). */
export function effectiveGlossaryText(config: Pick<TranslationConfig, 'glossary' | 'gamePacks' | 'activePackId'>): string {
  const pack = config.activePackId ? config.gamePacks.find((p) => p.id === config.activePackId) : undefined;
  return pack ? `${config.glossary}\n${pack.glossary}` : config.glossary;
}

/** Trechos da tela que o OCR lê: as áreas fixas ou, sem elas, a região escolhida. */
export function translationReadAreas(
  config: Pick<TranslationConfig, 'region' | 'regions'>
): Array<{ key: string; fractions: RegionFractions }> {
  if (config.region === 'custom' && config.regions.length > 0) {
    return config.regions.map((r) => ({
      key: `area:${r.id}`,
      fractions: { x: r.x, y: r.y, w: r.w, h: r.h },
    }));
  }
  const preset = config.region === 'custom' ? 'bottom' : config.region;
  return [{ key: preset, fractions: regionForPreset(preset) }];
}

export type AddRuleStatus = 'added' | 'updated' | 'same' | 'invalid';

/** Soma uma regra "original = tradução" a um glossário em texto. */
export function addGlossaryRule(
  currentRaw: string,
  source: string,
  target: string
): { text: string; status: AddRuleStatus } {
  const clean = (v: string) => v.replace(/[\r\n;]+/g, ' ').replace(/\s+/g, ' ').trim();
  const src = clean(source);
  const tgt = clean(target);
  if (!src || !tgt || src.includes('=') || tgt.includes('=')) return { text: currentRaw, status: 'invalid' };
  const merged = mergeGlossary(currentRaw, [{ source: src, target: tgt }]);
  if (merged.text.length > GLOSSARY_MAX_CHARS) return { text: currentRaw, status: 'invalid' };
  const status: AddRuleStatus = merged.added > 0 ? 'added' : merged.updated > 0 ? 'updated' : 'same';
  return { text: status === 'same' ? currentRaw : merged.text, status };
}

/** Linha reconhecida pelo OCR, em pixels da imagem enviada. */
export interface OcrLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Bloco de texto (uma ou mais linhas vizinhas), em pixels da imagem enviada. */
export interface TextBlock {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  lineCount: number;
}

/**
 * Junta linhas vizinhas (mesma caixa de diálogo) em um bloco só, para traduzir
 * a frase inteira em vez de pedaços soltos.
 */
export function groupOcrLines(lines: OcrLine[]): TextBlock[] {
  const sorted = lines
    .filter((l) => l.text.trim().length > 0 && l.width > 0 && l.height > 0)
    .slice()
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const blocks: TextBlock[] = [];
  for (const line of sorted) {
    const text = line.text.trim();
    const prev = blocks[blocks.length - 1];
    if (prev) {
      const lineH = Math.max(prev.height / prev.lineCount, line.height);
      const prevBottom = prev.y + prev.height;
      const gap = line.y - prevBottom;
      const leftAligned = Math.abs(line.x - prev.x) <= lineH * 1.5;
      const overlapsH = line.x < prev.x + prev.width && line.x + line.width > prev.x;
      if (gap <= lineH * 0.9 && gap >= -lineH * 0.5 && (leftAligned || overlapsH)) {
        const right = Math.max(prev.x + prev.width, line.x + line.width);
        const left = Math.min(prev.x, line.x);
        prev.text = `${prev.text} ${text}`;
        prev.x = left;
        prev.width = right - left;
        prev.height = Math.max(prevBottom, line.y + line.height) - prev.y;
        prev.lineCount += 1;
        continue;
      }
    }
    blocks.push({
      text,
      x: line.x,
      y: line.y,
      width: line.width,
      height: line.height,
      lineCount: 1,
    });
  }
  return blocks;
}

const PT_STOPWORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'que', 'não', 'nao', 'para', 'uma', 'um', 'com', 'os', 'as',
  'você', 'voce', 'em', 'por', 'mais', 'se', 'foi', 'ele', 'ela', 'isso', 'está', 'esta', 'são',
  'pelo', 'pela', 'meu', 'minha', 'tem', 'como', 'ao', 'aos', 'seu', 'sua',
]);

export function isLikelyPortuguese(text: string): boolean {
  const words = text.toLowerCase().match(/[a-zà-ú]+/g) ?? [];
  if (words.length === 0) return false;
  if (/[ãõçáéíóúâêô]/i.test(text)) {
    const hits = words.filter((w) => PT_STOPWORDS.has(w)).length;
    if (hits >= 1) return true;
  }
  const hits = words.filter((w) => PT_STOPWORDS.has(w)).length;
  return words.length >= 3 && hits / words.length >= 0.3;
}

/**
 * Decide se vale traduzir: ignora HUD numérico, símbolos, ruído do OCR e o que já está em português.
 */
export function looksTranslatable(text: string): boolean {
  const t = text.trim();
  if (t.length < 3) return false;
  const letters = (t.match(/[A-Za-zÀ-ÿ]/g) ?? []).length;
  if (letters < 3) return false;
  if (letters / t.replace(/\s/g, '').length < 0.6) return false;
  const words = t.match(/[A-Za-zÀ-ÿ']{2,}/g) ?? [];
  if (words.length === 0) return false;
  // Texto com caracteres não latinos dominando (japonês etc.) não é inglês
  const nonLatin = (t.match(/[぀-ヿ㐀-鿿가-힯]/g) ?? []).length;
  if (nonLatin > 0) return false;
  if (isLikelyPortuguese(t)) return false;
  return true;
}

export interface GlossaryEntry {
  source: string;
  target: string;
  /** Veio do glossário padrão do app (não do que o usuário digitou). */
  builtin?: boolean;
  /** Só vale quando o texto inteiro da caixa é o termo (menus); nunca dentro de frases. */
  exactOnly?: boolean;
}

export const GLOSSARY_MAX_CHARS = 200_000;

function parseEntry(piece: string): GlossaryEntry | null {
  const idx = piece.indexOf('=');
  if (idx <= 0) return null;
  const source = piece.slice(0, idx).trim();
  const target = piece.slice(idx + 1).trim();
  return source && target ? { source, target } : null;
}

/**
 * Lê o glossário na ordem escrita. Cada regra é "original = tradução", separada por
 * quebra de linha ou por ";". Repetidos (sem diferenciar maiúsculas) ficam com a última.
 */
export function parseGlossaryEntries(raw: string): GlossaryEntry[] {
  const byKey = new Map<string, GlossaryEntry>();
  for (const line of raw.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    for (const piece of line.split(';')) {
      const entry = parseEntry(piece);
      if (!entry) continue;
      const key = entry.source.toLowerCase();
      byKey.delete(key);
      byKey.set(key, entry);
    }
  }
  return [...byKey.values()];
}

/**
 * Prepara as regras do glossário padrão: termos de uma palavra só valem sozinhos na tela
 * ("Use", "Take"), porque dentro de uma frase estragariam o diálogo. Termos de mais de uma
 * palavra e nomes que não mudam na tradução ("Bowser") continuam valendo também em frases.
 */
export function markBuiltinGlossary(entries: GlossaryEntry[]): GlossaryEntry[] {
  return entries.map((entry) => {
    const oneWord = !/\s/.test(entry.source.trim());
    const sameName = entry.source.trim().toLowerCase() === entry.target.trim().toLowerCase();
    return { ...entry, builtin: true, exactOnly: oneWord && !sameName };
  });
}

let lastParsedRaw: string | null = null;
let lastParsedBuiltin: GlossaryEntry[] | null = null;
let lastParsed: GlossaryEntry[] = [];

/**
 * Regras ordenadas para uso na tradução (termos maiores primeiro): glossário padrão somado ao
 * que o usuário digitou. Se o mesmo termo existe nos dois, vale o do usuário.
 */
export function parseGlossary(raw: string, builtin: GlossaryEntry[] = []): GlossaryEntry[] {
  if (raw === lastParsedRaw && builtin === lastParsedBuiltin) return lastParsed;
  const byKey = new Map<string, GlossaryEntry>();
  for (const entry of builtin) byKey.set(entry.source.toLowerCase(), entry);
  for (const entry of parseGlossaryEntries(raw)) byKey.set(entry.source.toLowerCase(), entry);
  // Termos maiores primeiro, para "Super Mushroom" ganhar de "Mushroom"
  lastParsed = [...byKey.values()].sort((a, b) => b.source.length - a.source.length);
  lastParsedRaw = raw;
  lastParsedBuiltin = builtin;
  return lastParsed;
}

/** Divide uma linha de CSV respeitando aspas ("a;b" e "" dentro de campos). */
function splitCsvRow(line: string, delimiter: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

const HEADER_SOURCE = /^(original|source|origem|ingl[eê]s|english|en|termo|texto)$/i;
const HEADER_TARGET = /^(tradu[cç][aã]o|traducao|translation|target|portugu[eê]s|portuguese|pt|pt-br)$/i;

export interface GlossaryImportResult {
  entries: GlossaryEntry[];
  /** Linhas não vazias que não viraram regra. */
  ignored: number;
}

/**
 * Lê um arquivo de glossário em qualquer um destes formatos:
 *  - "original = tradução" (uma por linha e/ou separadas por ";")
 *  - CSV/planilha de duas colunas, separada por ";", tabulação ou vírgula (com ou sem aspas)
 * Linhas começando com # ou // são comentários; um cabeçalho "original;tradução" é ignorado.
 */
export function importGlossaryText(raw: string): GlossaryImportResult {
  const entries: GlossaryEntry[] = [];
  let ignored = 0;
  const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    if (line.includes('=')) {
      for (const piece of line.split(';')) {
        if (!piece.trim()) continue;
        const entry = parseEntry(piece);
        if (entry) entries.push(entry);
        else ignored++;
      }
      continue;
    }

    const delimiter = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const cols = splitCsvRow(line, delimiter);
    const source = cols[0] ?? '';
    const target = cols[1] ?? '';
    if (!source || !target) {
      ignored++;
      continue;
    }
    if (entries.length === 0 && HEADER_SOURCE.test(source) && HEADER_TARGET.test(target)) continue;
    entries.push({ source, target });
  }
  return { entries, ignored };
}

export interface GlossaryMergeResult {
  text: string;
  added: number;
  updated: number;
}

/** Soma regras novas ao glossário atual; se o termo já existe, a tradução importada vence. */
export function mergeGlossary(currentRaw: string, incoming: GlossaryEntry[]): GlossaryMergeResult {
  const byKey = new Map<string, GlossaryEntry>();
  for (const entry of parseGlossaryEntries(currentRaw)) byKey.set(entry.source.toLowerCase(), entry);
  let added = 0;
  let updated = 0;
  for (const entry of incoming) {
    const key = entry.source.toLowerCase();
    const existing = byKey.get(key);
    if (!existing) added++;
    else if (existing.target !== entry.target) updated++;
    byKey.set(key, entry);
  }
  return { text: serializeGlossary([...byKey.values()]), added, updated };
}

/** Texto padrão do glossário: uma regra "original = tradução" por linha. */
export function serializeGlossary(entries: GlossaryEntry[]): string {
  return entries.map((e) => `${e.source} = ${e.target}`).join('\n');
}

function csvField(value: string): string {
  return /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** CSV com ";" (abre direto no Excel em português) e BOM para manter os acentos. */
export function glossaryToCsv(entries: GlossaryEntry[]): string {
  const rows = entries.map((e) => `${csvField(e.source)};${csvField(e.target)}`);
  return `\uFEFForiginal;tradução\r\n${rows.join('\r\n')}\r\n`;
}

function normalizeKey(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').replace(/[.!?…]+$/, '').trim();
}

const exactIndexCache = new WeakMap<GlossaryEntry[], Map<string, string>>();

/** Se o texto inteiro é um termo do glossário, devolve a tradução direta. */
export function glossaryExactMatch(text: string, glossary: GlossaryEntry[]): string | null {
  let index = exactIndexCache.get(glossary);
  if (!index) {
    index = new Map();
    for (const entry of glossary) {
      const key = normalizeKey(entry.source);
      if (!index.has(key)) index.set(key, entry.target);
    }
    exactIndexCache.set(glossary, index);
  }
  return index.get(normalizeKey(text)) ?? null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Troca termos do glossário por marcadores neutros antes de traduzir. */
export function protectGlossaryTerms(
  text: string,
  glossary: GlossaryEntry[]
): { text: string; restore: (translated: string) => string } {
  const used: GlossaryEntry[] = [];
  let out = text;
  const lowered = out.toLowerCase();
  glossary.forEach((entry) => {
    if (entry.exactOnly) return;
    // Evita montar uma regex para cada regra de um glossário grande
    if (entry.builtin ? !out.includes(entry.source) : !lowered.includes(entry.source.toLowerCase())) return;
    // O padrão do app respeita maiúsculas ("Pick Up" do menu não pega "pick up" de um diálogo)
    const re = new RegExp(`\\b${escapeRegExp(entry.source)}\\b`, entry.builtin ? 'g' : 'gi');
    if (re.test(out)) {
      re.lastIndex = 0;
      const token = `Zq${used.length}x`;
      out = out.replace(re, token);
      used.push(entry);
    }
  });
  return {
    text: out,
    restore: (translated: string) => {
      let result = translated;
      used.forEach((entry, i) => {
        result = result.replace(new RegExp(`Zq${i}x`, 'gi'), () => entry.target);
      });
      return result;
    },
  };
}

/** Cache simples (mais antigo sai primeiro) para não traduzir a mesma frase duas vezes. */
export class TranslationCache {
  private readonly map = new Map<string, string>();
  constructor(private readonly limit = 500) {}

  get(text: string): string | undefined {
    return this.map.get(normalizeKey(text));
  }

  set(text: string, translation: string): void {
    const key = normalizeKey(text);
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, translation);
    if (this.map.size > this.limit) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
  }

  clear(): void {
    this.map.clear();
  }

  get size(): number {
    return this.map.size;
  }
}

/** Caixa de tradução em coordenadas lógicas do canvas (1280x720). */
export interface TranslationBox {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  /** Texto original em inglês que gerou esta tradução (usado no histórico). */
  source?: string;
}

/** Converte um bloco da imagem do OCR (recorte da região) para o espaço lógico do canvas. */
export function mapBlockToCanvas(
  block: Pick<TextBlock, 'x' | 'y' | 'width' | 'height'>,
  region: RegionFractions,
  imageWidth: number,
  imageHeight: number,
  canvasWidth = 1280,
  canvasHeight = 720
): { x: number; y: number; width: number; height: number } {
  const regionW = region.w * canvasWidth;
  const regionH = region.h * canvasHeight;
  const sx = regionW / imageWidth;
  const sy = regionH / imageHeight;
  return {
    x: region.x * canvasWidth + block.x * sx,
    y: region.y * canvasHeight + block.y * sy,
    width: block.width * sx,
    height: block.height * sy,
  };
}

/** Assinatura leve do quadro (luminância em grade) para saber se a tela mudou. */
export function computeFrameSignature(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  cols = 48,
  rows = 27
): Float32Array {
  const sig = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const y = Math.min(height - 1, Math.floor(((r + 0.5) / rows) * height));
    for (let c = 0; c < cols; c++) {
      const x = Math.min(width - 1, Math.floor(((c + 0.5) / cols) * width));
      const i = (y * width + x) * 4;
      sig[r * cols + c] = rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114;
    }
  }
  return sig;
}

/** Diferença média (0 a 255) entre duas assinaturas. */
export function signatureDistance(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length || a.length === 0) return 255;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

/** Quebra o texto em linhas que cabem em `width` (uma palavra maior que a largura fica sozinha). */
export function wrapText(
  text: string,
  width: number,
  fontSize: number,
  measure: (text: string, fontSize: number) => number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && measure(candidate, fontSize) > width) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface FittedText {
  fontSize: number;
  lines: string[];
}

/**
 * Escolhe o maior tamanho de fonte em que a tradução cabe na caixa (quebrando linhas).
 * `measure` devolve a largura do texto para um tamanho de fonte.
 */
export function fitTextToBox(
  text: string,
  boxWidth: number,
  boxHeight: number,
  measure: (text: string, fontSize: number) => number,
  minFont = 12,
  maxFont = 44
): FittedText {
  const wrap = (fontSize: number): string[] => wrapText(text, boxWidth, fontSize, measure);
  const fits = (lines: string[], size: number) => lines.length * size * 1.2 <= boxHeight;
  // Fonte maior nunca ocupa menos espaço, então o maior tamanho que cabe sai por busca binária
  // (no máximo ~6 medições de texto em vez de até 33).
  let low = minFont;
  let high = maxFont;
  let best: FittedText | null = null;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const lines = wrap(mid);
    if (fits(lines, mid)) {
      best = { fontSize: mid, lines };
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best ?? { fontSize: minFont, lines: wrap(minFont) };
}

/**
 * A caixa de tradução cobre o texto original e cresce um pouco, para
 * esconder as bordas das letras e dar espaço à tradução (que costuma ser mais longa).
 */
export function expandTranslationBox(
  box: { x: number; y: number; width: number; height: number },
  canvasWidth = 1280,
  canvasHeight = 720
): { x: number; y: number; width: number; height: number } {
  const padX = Math.max(10, box.width * 0.04);
  const padY = Math.max(6, box.height * 0.12);
  const x = Math.max(0, box.x - padX);
  const y = Math.max(0, box.y - padY);
  const right = Math.min(canvasWidth, box.x + box.width + padX);
  const bottom = Math.min(canvasHeight, box.y + box.height + padY);
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * Decide quais caixas mostrar depois de uma nova leitura. Uma leitura vazia
 * isolada não apaga a tela (o OCR falha em quadros com transição);
 * duas seguidas apagam.
 */
export function nextBoxesAfterRead<T extends TranslationBox>(
  previous: T[],
  emptyReads: number,
  current: T[]
): { boxes: T[]; emptyReads: number } {
  if (current.length > 0) return { boxes: current, emptyReads: 0 };
  const empties = emptyReads + 1;
  return { boxes: empties >= 2 ? [] : previous, emptyReads: empties };
}

/* ------------------------------------------------------------------ */
/* Estabilidade da caixa                                               */
/* ------------------------------------------------------------------ */

type Geometry = Pick<TranslationBox, 'x' | 'y' | 'width' | 'height'>;

/** Caixa acompanhada entre leituras: guarda uma mudança de tamanho que ainda precisa se confirmar. */
export interface TrackedBox extends TranslationBox {
  pending?: Geometry & { count: number };
}

function normalizeBoxText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function overlapRatio(a: Geometry, b: Geometry): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.min(a.width * a.height, b.width * b.height);
}

/** Diferença pequena o bastante para ser só variação do OCR na mesma caixa de texto. */
export function isSameBoxGeometry(a: Geometry, b: Geometry): boolean {
  const tx = Math.max(24, a.width * 0.12);
  const ty = Math.max(14, a.height * 0.15);
  return (
    Math.abs(a.x - b.x) <= tx &&
    Math.abs(a.y - b.y) <= ty &&
    Math.abs(a.width - b.width) <= tx * 2 &&
    Math.abs(a.height - b.height) <= ty * 1.5
  );
}

function unionGeometry(a: Geometry, b: Geometry): Geometry {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/**
 * Evita que a caixa fique "respirando" com a tela parada. O OCR devolve o retângulo do texto com
 * pequenas diferenças a cada leitura (letras de borda, linhas que entram e saem), e antes cada
 * leitura redesenhava a caixa e trocava o tamanho da fonte.
 *
 * - texto novo na mesma caixa: usa a medida nova na hora (é outra frase);
 * - mesmo texto e medida quase igual: mantém a caixa e só a amplia para cobrir o maior retângulo visto;
 * - mesmo texto e medida bem diferente: só muda depois de 2 leituras seguidas parecidas entre si.
 */
export function stabilizeBoxes(previous: TrackedBox[], current: TranslationBox[]): TrackedBox[] {
  const used = new Set<number>();
  return current.map((c) => {
    let best = -1;
    let bestScore = 0;
    previous.forEach((p, i) => {
      if (used.has(i)) return;
      const score = overlapRatio(p, c);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best < 0 || bestScore < 0.5) return { ...c };
    used.add(best);
    const p = previous[best];

    if (normalizeBoxText(p.text) !== normalizeBoxText(c.text)) return { ...c };

    if (isSameBoxGeometry(p, c)) {
      const union = unionGeometry(p, c);
      // Nada mudou: devolve o mesmo objeto, assim o layout guardado da legenda continua valendo
      if (
        !p.pending &&
        p.text === c.text &&
        union.x === p.x &&
        union.y === p.y &&
        union.width === p.width &&
        union.height === p.height
      ) {
        return p;
      }
      return { ...union, text: c.text };
    }
    const pending = p.pending && isSameBoxGeometry(p.pending, c) ? p.pending : null;
    if (pending && pending.count + 1 >= 2) return { ...c };
    return {
      x: p.x,
      y: p.y,
      width: p.width,
      height: p.height,
      text: c.text,
      pending: { x: c.x, y: c.y, width: c.width, height: c.height, count: (pending?.count ?? 0) + 1 },
    };
  });
}

/* ------------------------------------------------------------------ */
/* Layout da legenda                                                   */
/* ------------------------------------------------------------------ */

export interface SubtitleLayout {
  area: { x: number; y: number; width: number; height: number };
  fontSize: number;
  lines: string[];
}

/**
 * Calcula a caixa final, o tamanho da fonte e as linhas de uma tradução.
 * Com tamanho 100% a fonte é a automática (a maior que cabe sobre o texto original).
 * Maior que 100%: o texto cresce e a caixa se amplia (para cima e para os lados) para caber.
 * Menor que 100%: o texto diminui dentro da mesma caixa, que continua cobrindo o original.
 */
export function layoutTranslationBox(
  box: TranslationBox,
  style: Pick<SubtitleStyle, 'fontScale'>,
  measure: (text: string, fontSize: number) => number,
  canvasWidth = 1280,
  canvasHeight = 720
): SubtitleLayout {
  const area = expandTranslationBox(box, canvasWidth, canvasHeight);
  const innerW = Math.max(20, area.width - 20);
  const innerH = Math.max(16, area.height - 10);
  const base = fitTextToBox(
    box.text,
    innerW,
    innerH,
    measure,
    12,
    Math.max(14, Math.min(44, Math.round(box.height)))
  );
  const scale = style.fontScale / 100;
  if (Math.abs(scale - 1) < 0.005) return { area, fontSize: base.fontSize, lines: base.lines };

  const fontSize = Math.max(9, Math.min(96, Math.round(base.fontSize * scale)));
  if (scale < 1) {
    return { area, fontSize, lines: wrapText(box.text, innerW, fontSize, measure) };
  }

  const margin = 8;
  // Amplia primeiro para os lados (até 40% mais larga), depois para cima
  const maxWidth = Math.min(canvasWidth - margin * 2, area.width * 1.4);
  let width = area.width;
  let lines = wrapText(box.text, width - 20, fontSize, measure);
  const needed = (count: number) => count * fontSize * 1.2 + 10;
  while (needed(lines.length) > area.height && width < maxWidth) {
    width = Math.min(maxWidth, width + Math.max(40, area.width * 0.1));
    lines = wrapText(box.text, width - 20, fontSize, measure);
  }
  const height = Math.max(area.height, needed(lines.length));
  const centerX = area.x + area.width / 2;
  let x = centerX - width / 2;
  x = Math.max(margin, Math.min(canvasWidth - margin - width, x));
  const bottom = area.y + area.height;
  const y = Math.max(margin, bottom - height);
  return {
    area: { x, y, width, height: Math.min(height, canvasHeight - margin * 2) },
    fontSize,
    lines,
  };
}
