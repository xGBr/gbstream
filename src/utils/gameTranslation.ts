/**
 * Lógica pura da tradução de jogos em tempo real:
 * OCR (linhas) → blocos de texto → filtro → glossário → caixas desenhadas no canvas.
 */

export type TranslationRegionPreset = 'full' | 'bottom' | 'top';

export interface TranslationConfig {
  enabled: boolean;
  region: TranslationRegionPreset;
  /** Quando falso, a tradução aparece só no preview e não vai para a live/gravação. */
  includeInLive: boolean;
  /** Intervalo mínimo entre leituras de OCR. */
  intervalMs: number;
  /** Uma entrada por linha: "termo original = tradução". */
  glossary: string;
}

export const DEFAULT_TRANSLATION_CONFIG: TranslationConfig = {
  enabled: false,
  region: 'bottom',
  includeInLive: false,
  intervalMs: 1000,
  glossary: '',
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
  const region = r.region === 'full' || r.region === 'bottom' || r.region === 'top' ? r.region : base.region;
  const interval = Number(r.intervalMs);
  return {
    enabled: r.enabled === true,
    region,
    includeInLive: r.includeInLive === true,
    intervalMs: Number.isFinite(interval) ? Math.min(3000, Math.max(500, Math.round(interval))) : base.intervalMs,
    glossary: typeof r.glossary === 'string' ? r.glossary.slice(0, GLOSSARY_MAX_CHARS) : '',
  };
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

let lastParsedRaw: string | null = null;
let lastParsed: GlossaryEntry[] = [];

/** Regras ordenadas para uso na tradução (termos maiores primeiro). Guarda o último resultado. */
export function parseGlossary(raw: string): GlossaryEntry[] {
  if (raw === lastParsedRaw) return lastParsed;
  // Termos maiores primeiro, para "Super Mushroom" ganhar de "Mushroom"
  lastParsed = parseGlossaryEntries(raw).sort((a, b) => b.source.length - a.source.length);
  lastParsedRaw = raw;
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

/** Se o texto inteiro é um termo do glossário, devolve a tradução direta. */
export function glossaryExactMatch(text: string, glossary: GlossaryEntry[]): string | null {
  const key = normalizeKey(text);
  for (const entry of glossary) {
    if (normalizeKey(entry.source) === key) return entry.target;
  }
  return null;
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
    // Evita montar uma regex para cada regra de um glossário grande
    if (!lowered.includes(entry.source.toLowerCase())) return;
    const re = new RegExp(`\\b${entry.source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    if (re.test(out)) {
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
  const words = text.split(/\s+/).filter(Boolean);
  const wrap = (fontSize: number): string[] => {
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && measure(candidate, fontSize) > boxWidth) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    return lines;
  };
  for (let size = maxFont; size >= minFont; size--) {
    const lines = wrap(size);
    if (lines.length * size * 1.2 <= boxHeight) return { fontSize: size, lines };
  }
  return { fontSize: minFont, lines: wrap(minFont) };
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
export function nextBoxesAfterRead(
  previous: TranslationBox[],
  emptyReads: number,
  current: TranslationBox[]
): { boxes: TranslationBox[]; emptyReads: number } {
  if (current.length > 0) return { boxes: current, emptyReads: 0 };
  const empties = emptyReads + 1;
  return { boxes: empties >= 2 ? [] : previous, emptyReads: empties };
}
