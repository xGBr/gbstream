import { useEffect, useRef } from 'react';
import { loadBuiltinGlossary } from '../utils/builtinGlossary';
import {
  TranslationCache,
  type GlossaryEntry,
  computeFrameSignature,
  glossaryExactMatch,
  groupOcrLines,
  looksTranslatable,
  mapBlockToCanvas,
  nextBoxesAfterRead,
  parseGlossary,
  effectiveGlossaryText,
  translationReadAreas,
  stabilizeBoxes,
  type TrackedBox,
  protectGlossaryTerms,
  signatureDistance,
  type OcrLine,
  type RegionFractions,
  type TranslationBox,
  type TranslationConfig,
} from '../utils/gameTranslation';
import { createEnPtTranslator, type OfflineTranslator } from '../utils/bergamotClient';
import { getInvoke } from '../utils/tauri';
import {
  clearPinnedTranslation,
  onTranslateNowRequest,
  pinTranslationBoxes,
  publishTranslationBoxes,
  publishTranslationStatus,
  pushTranslationHistory,
} from '../utils/translationStore';

export interface TranslationFrame {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export type TranslationFrameGrabber = (region: RegionFractions) => TranslationFrame | null;

export type { TranslationStatus } from '../utils/translationStore';


interface OcrStatusPayload {
  supported: boolean;
  hasEnglish: boolean;
}

interface OcrResultPayload {
  lines: OcrLine[];
}

const CHANGE_THRESHOLD = 1.2;
const FORCE_REFRESH_MS = 6000;
/** Quanto tempo a leitura de "Traduzir tela agora" fica na tela. */
const PIN_DURATION_MS = 20_000;
const LOOP_MAX_BLOCKS = 12;
const NOW_MAX_BLOCKS = 40;

type InvokeFn = NonNullable<ReturnType<typeof getInvoke>>;

declare global {
  interface Window {
    /** Gancho só dos testes automáticos: troca o tradutor (o modelo real não existe no navegador de teste). */
    __capiviewE2E?: { createTranslator?: () => Promise<OfflineTranslator> };
  }
}

function createTranslator(): Promise<OfflineTranslator> {
  const fake = typeof window !== 'undefined' ? window.__capiviewE2E?.createTranslator : undefined;
  return fake ? fake() : createEnPtTranslator();
}

interface ReadRegionArgs {
  invoke: InvokeFn;
  frame: TranslationFrame;
  region: RegionFractions;
  glossaryText: string;
  builtin: GlossaryEntry[];
  getTranslator: () => Promise<OfflineTranslator>;
  /** Chamado quando o próprio tradutor falha, para recriar o modelo na próxima tentativa. */
  onTranslatorFailure: () => void;
  cache: TranslationCache;
  maxBlocks: number;
}

/** Lê o texto de um recorte (OCR do Windows), traduz offline e devolve caixas no espaço do canvas. */
export async function readRegion(a: ReadRegionArgs): Promise<{ boxes: TranslationBox[]; ocrMs: number; translateMs: number }> {
  const t0 = performance.now();
  const result = await a.invoke<OcrResultPayload>(
    'ocr_recognize',
    new Uint8Array(a.frame.data.buffer, a.frame.data.byteOffset, a.frame.data.byteLength),
    { headers: { 'x-width': String(a.frame.width), 'x-height': String(a.frame.height) } }
  );
  const ocrMs = performance.now() - t0;

  const glossary = parseGlossary(a.glossaryText, a.builtin);
  const blocks = groupOcrLines(result.lines).filter((b) => looksTranslatable(b.text));
  const t1 = performance.now();
  let translatedBlocks: Array<{ block: (typeof blocks)[number]; translated: string }>;
  try {
    const translator = await a.getTranslator();
    // Os blocos vão juntos ao tradutor, que agrupa os pedidos em lotes por conta própria
    translatedBlocks = await Promise.all(
      blocks.slice(0, a.maxBlocks).map(async (block) => {
        let translated = glossaryExactMatch(block.text, glossary) ?? a.cache.get(block.text);
        if (translated === undefined) {
          const protectedText = protectGlossaryTerms(block.text, glossary);
          const raw = await translator.translate(protectedText.text);
          translated = protectedText.restore(raw);
          a.cache.set(block.text, translated);
        }
        return { block, translated };
      })
    );
  } catch (translationError) {
    // Só uma falha do próprio tradutor derruba o modelo (o worker pode ter caído):
    // recria na próxima tentativa. Erro de OCR não passa por aqui e o modelo continua carregado.
    a.onTranslatorFailure();
    throw translationError;
  }
  const boxes: TranslationBox[] = translatedBlocks.map(({ block, translated }) => ({
    ...mapBlockToCanvas(block, a.region, a.frame.width, a.frame.height),
    text: translated,
    source: block.text,
  }));
  return { boxes, ocrMs, translateMs: performance.now() - t1 };
}

interface AreaState {
  sig: Float32Array | null;
  regionKey: string;
  readAt: number;
  current: TrackedBox[];
  emptyReads: number;
}

/**
 * Laço da tradução: captura a região da tela (ou as áreas fixas), lê o texto (OCR do Windows),
 * traduz offline e devolve caixas no espaço do canvas. Só trabalha quando a imagem muda.
 * Também atende ao "Traduzir tela agora": uma leitura única da tela inteira, mesmo com o laço desligado.
 */
export function useGameTranslation(
  config: TranslationConfig,
  grabberRef: { current: TranslationFrameGrabber | null },
  /** Falso quando ninguém vê o resultado (app escondido ou fora do Studio, sem gravar): pausa a leitura. */
  shouldRead: () => boolean = () => true,
  /** Avisos curtos para o usuário (resultado da leitura única). */
  onNotice?: (message: string) => void
): void {
  const configRef = useRef(config);
  configRef.current = config;
  const shouldReadRef = useRef(shouldRead);
  shouldReadRef.current = shouldRead;
  const noticeRef = useRef(onNotice);
  noticeRef.current = onNotice;
  const cacheRef = useRef(new TranslationCache(500));
  const translatorRef = useRef<OfflineTranslator | null>(null);
  const builtinRef = useRef<GlossaryEntry[] | null>(null);
  const busyNowRef = useRef(false);

  const enabled = config.enabled;

  const getTranslator = async (): Promise<OfflineTranslator> => {
    if (!translatorRef.current) translatorRef.current = await createTranslator();
    return translatorRef.current;
  };
  const dropTranslator = () => {
    translatorRef.current?.dispose();
    translatorRef.current = null;
  };
  const loadBuiltin = async (): Promise<GlossaryEntry[]> => {
    if (!builtinRef.current) builtinRef.current = (await loadBuiltinGlossary())?.entries ?? [];
    return builtinRef.current;
  };

  useEffect(() => {
    if (!enabled) {
      publishTranslationStatus({ kind: 'off' });
      publishTranslationBoxes([]);
      return;
    }
    let cancelled = false;
    let timer: number | undefined;
    publishTranslationStatus({ kind: 'starting' });

    const run = async () => {
      const invoke = getInvoke();
      if (!invoke) {
        publishTranslationStatus({ kind: 'unsupported' });
        return;
      }
      let builtinGlossary: GlossaryEntry[] = [];
      try {
        const ocr = await invoke<OcrStatusPayload>('ocr_status');
        if (cancelled) return;
        if (!ocr.supported) {
          publishTranslationStatus({ kind: 'unsupported' });
          return;
        }
        if (!ocr.hasEnglish) {
          publishTranslationStatus({ kind: 'missing-english' });
          return;
        }
        await getTranslator();
        builtinGlossary = await loadBuiltin();
        if (cancelled) return;
      } catch (e) {
        if (!cancelled) publishTranslationStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
        return;
      }
      if (cancelled) return;

      const states = new Map<string, AreaState>();
      let lastGlossaryRaw = effectiveGlossaryText(configRef.current);

      const tick = async () => {
        if (cancelled) return;
        const tickStart = performance.now();
        const cfg = configRef.current;
        let nextDelay = cfg.intervalMs;
        const glossaryText = effectiveGlossaryText(cfg);
        if (glossaryText !== lastGlossaryRaw) {
          // Glossário editado ou jogo trocado: o cache guarda traduções já com os termos antigos, então recomeça
          lastGlossaryRaw = glossaryText;
          cacheRef.current.clear();
          states.forEach((st) => {
            st.sig = null;
          });
        }
        if (!shouldReadRef.current()) {
          timer = window.setTimeout(tick, 1000);
          return;
        }
        try {
          const areas = translationReadAreas(cfg);
          const keys = new Set(areas.map((area) => area.key));
          for (const key of [...states.keys()]) if (!keys.has(key)) states.delete(key);

          let anyFrame = false;
          let didRead = false;
          let ocrMs = 0;
          let translateMs = 0;
          const readBoxes: TranslationBox[] = [];

          for (const area of areas) {
            const frame = grabberRef.current?.(area.fractions) ?? null;
            if (!frame) continue;
            anyFrame = true;
            let st = states.get(area.key);
            if (!st) {
              st = { sig: null, regionKey: '', readAt: 0, current: [], emptyReads: 0 };
              states.set(area.key, st);
            }
            const f = area.fractions;
            const regionKey = `${area.key}:${f.x},${f.y},${f.w},${f.h}:${frame.width}x${frame.height}`;
            const sig = computeFrameSignature(frame.data, frame.width, frame.height);
            const changed =
              !st.sig ||
              regionKey !== st.regionKey ||
              signatureDistance(st.sig, sig) > CHANGE_THRESHOLD ||
              performance.now() - st.readAt > FORCE_REFRESH_MS;
            if (!changed) continue;
            st.sig = sig;
            st.regionKey = regionKey;
            st.readAt = performance.now();

            const read = await readRegion({
              invoke,
              frame,
              region: area.fractions,
              glossaryText,
              builtin: builtinGlossary,
              getTranslator,
              onTranslatorFailure: dropTranslator,
              cache: cacheRef.current,
              maxBlocks: LOOP_MAX_BLOCKS,
            });
            if (cancelled) return;
            didRead = true;
            ocrMs += read.ocrMs;
            translateMs += read.translateMs;
            readBoxes.push(...read.boxes);
            // Mantém a caixa firme quando o OCR varia um pouco entre leituras da mesma tela
            const next = nextBoxesAfterRead(st.current, st.emptyReads, stabilizeBoxes(st.current, read.boxes));
            st.current = next.boxes;
            st.emptyReads = next.emptyReads;
          }

          if (!anyFrame) {
            publishTranslationStatus({ kind: 'no-signal' });
          } else if (didRead) {
            const all = areas.flatMap((area) => states.get(area.key)?.current ?? []);
            publishTranslationBoxes(all);
            pushTranslationHistory(readBoxes);
            publishTranslationStatus({ kind: 'running', ocrMs, translateMs, blocks: readBoxes.length });
            nextDelay = Math.max(0, cfg.intervalMs - (performance.now() - tickStart));
          }
        } catch (e) {
          if (!cancelled) {
            publishTranslationStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
            nextDelay = 4000;
          }
        }
        if (!cancelled) timer = window.setTimeout(tick, nextDelay);
      };
      void tick();
    };
    void run();

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      publishTranslationBoxes([]);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, grabberRef]);

  // "Traduzir tela agora": lê a tela inteira uma vez e deixa o resultado fixo por alguns segundos
  useEffect(() => {
    const notice = (message: string) => noticeRef.current?.(message);
    const runNow = async () => {
      // Apertar de novo com a leitura na tela limpa a tradução fixada
      if (clearPinnedTranslation()) {
        notice('Tradução fixada removida');
        return;
      }
      if (busyNowRef.current) return;
      const invoke = getInvoke();
      if (!invoke) {
        notice('A tradução usa o OCR do Windows e só funciona no app instalado.');
        return;
      }
      busyNowRef.current = true;
      notice('Lendo a tela…');
      try {
        const ocr = await invoke<OcrStatusPayload>('ocr_status');
        if (!ocr.supported) {
          notice('O OCR do Windows não está disponível neste computador.');
          return;
        }
        if (!ocr.hasEnglish) {
          notice('O Windows não tem o OCR de inglês instalado (veja a aba Tradução).');
          return;
        }
        const builtin = await loadBuiltin();
        await getTranslator();
        const region = { x: 0, y: 0, w: 1, h: 1 };
        const frame = grabberRef.current?.(region) ?? null;
        if (!frame) {
          notice('Sem imagem da placa de captura.');
          return;
        }
        const read = await readRegion({
          invoke,
          frame,
          region,
          glossaryText: effectiveGlossaryText(configRef.current),
          builtin,
          getTranslator,
          onTranslatorFailure: dropTranslator,
          cache: cacheRef.current,
          maxBlocks: NOW_MAX_BLOCKS,
        });
        if (read.boxes.length === 0) {
          notice('Nenhum texto em inglês encontrado na tela.');
          return;
        }
        pinTranslationBoxes(read.boxes, PIN_DURATION_MS);
        pushTranslationHistory(read.boxes);
        const n = read.boxes.length;
        notice(`${n} ${n === 1 ? 'trecho traduzido' : 'trechos traduzidos'} · aperte o atalho de novo para limpar`);
      } catch (e) {
        notice(`Não foi possível traduzir: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        busyNowRef.current = false;
      }
    };
    return onTranslateNowRequest(() => {
      void runNow();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grabberRef]);

  // Ao desmontar, libera o modelo (WebAssembly) da memória
  useEffect(
    () => () => {
      translatorRef.current?.dispose();
      translatorRef.current = null;
    },
    []
  );
}
