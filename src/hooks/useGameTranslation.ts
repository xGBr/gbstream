import { useEffect, useRef, useState } from 'react';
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
  stabilizeBoxes,
  type TrackedBox,
  protectGlossaryTerms,
  regionForPreset,
  signatureDistance,
  type OcrLine,
  type RegionFractions,
  type TranslationBox,
  type TranslationConfig,
} from '../utils/gameTranslation';
import { createEnPtTranslator, type OfflineTranslator } from '../utils/bergamotClient';

export interface TranslationFrame {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export type TranslationFrameGrabber = (region: RegionFractions) => TranslationFrame | null;

export type TranslationStatus =
  | { kind: 'off' }
  | { kind: 'starting' }
  | { kind: 'running'; ocrMs: number; translateMs: number; blocks: number }
  | { kind: 'no-signal' }
  | { kind: 'unsupported' }
  | { kind: 'missing-english' }
  | { kind: 'error'; message: string };

type TauriInvoke = <T>(
  cmd: string,
  args?: unknown,
  options?: { headers?: Record<string, string> }
) => Promise<T>;

function getInvoke(): TauriInvoke | null {
  return (
    (window as unknown as { __TAURI_INTERNALS__?: { invoke?: TauriInvoke } }).__TAURI_INTERNALS__
      ?.invoke ?? null
  );
}

interface OcrStatusPayload {
  supported: boolean;
  hasEnglish: boolean;
}

interface OcrResultPayload {
  lines: OcrLine[];
}

const CHANGE_THRESHOLD = 1.2;
const FORCE_REFRESH_MS = 6000;

/**
 * Laço da tradução: captura a região da tela, lê o texto (OCR do Windows), traduz offline
 * e devolve caixas no espaço do canvas. Só trabalha quando a imagem muda.
 */
export function useGameTranslation(
  config: TranslationConfig,
  grabberRef: { current: TranslationFrameGrabber | null },
  onBoxes: (boxes: TranslationBox[]) => void,
  /** Falso quando ninguém vê o resultado (app escondido ou fora do Studio, sem gravar): pausa a leitura. */
  shouldRead: () => boolean = () => true
): TranslationStatus {
  const [status, setStatus] = useState<TranslationStatus>({ kind: 'off' });
  const configRef = useRef(config);
  configRef.current = config;
  const onBoxesRef = useRef(onBoxes);
  onBoxesRef.current = onBoxes;
  const shouldReadRef = useRef(shouldRead);
  shouldReadRef.current = shouldRead;
  const cacheRef = useRef(new TranslationCache(500));
  const translatorRef = useRef<OfflineTranslator | null>(null);

  const enabled = config.enabled;

  useEffect(() => {
    if (!enabled) {
      setStatus({ kind: 'off' });
      onBoxesRef.current([]);
      return;
    }
    let cancelled = false;
    let timer: number | undefined;
    let builtinGlossary: GlossaryEntry[] = [];
    setStatus({ kind: 'starting' });

    const run = async () => {
      const invoke = getInvoke();
      if (!invoke) {
        setStatus({ kind: 'unsupported' });
        return;
      }
      try {
        const ocr = await invoke<OcrStatusPayload>('ocr_status');
        if (cancelled) return;
        if (!ocr.supported) {
          setStatus({ kind: 'unsupported' });
          return;
        }
        if (!ocr.hasEnglish) {
          setStatus({ kind: 'missing-english' });
          return;
        }
        if (!translatorRef.current) translatorRef.current = await createEnPtTranslator();
        builtinGlossary = (await loadBuiltinGlossary())?.entries ?? [];
        if (cancelled) return;
      } catch (e) {
        if (!cancelled) setStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
        return;
      }
      if (cancelled) return;

      let lastSig: Float32Array | null = null;
      let lastGlossaryRaw = configRef.current.glossary;
      let lastRegionKey = '';
      let lastReadAt = 0;
      let current: TrackedBox[] = [];
      let emptyReads = 0;

      const tick = async () => {
        if (cancelled) return;
        const cfg = configRef.current;
        let nextDelay = cfg.intervalMs;
        if (cfg.glossary !== lastGlossaryRaw) {
          // Glossário editado: o cache guarda traduções já com os termos antigos, então recomeça
          lastGlossaryRaw = cfg.glossary;
          cacheRef.current.clear();
          lastSig = null;
        }
        if (!shouldReadRef.current()) {
          timer = window.setTimeout(tick, 1000);
          return;
        }
        try {
          const region = regionForPreset(cfg.region);
          const frame = grabberRef.current?.(region) ?? null;
          if (!frame) {
            setStatus({ kind: 'no-signal' });
          } else {
            const regionKey = `${cfg.region}:${frame.width}x${frame.height}`;
            const sig = computeFrameSignature(frame.data, frame.width, frame.height);
            const changed =
              !lastSig ||
              regionKey !== lastRegionKey ||
              signatureDistance(lastSig, sig) > CHANGE_THRESHOLD ||
              performance.now() - lastReadAt > FORCE_REFRESH_MS;
            if (changed) {
              lastSig = sig;
              lastRegionKey = regionKey;
              lastReadAt = performance.now();

              const t0 = performance.now();
              const result = await invoke<OcrResultPayload>(
                'ocr_recognize',
                new Uint8Array(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength),
                { headers: { 'x-width': String(frame.width), 'x-height': String(frame.height) } }
              );
              const ocrMs = performance.now() - t0;
              if (cancelled) return;

              const glossary = parseGlossary(cfg.glossary, builtinGlossary);
              const blocks = groupOcrLines(result.lines).filter((b) => looksTranslatable(b.text));
              const t1 = performance.now();
              if (!translatorRef.current) translatorRef.current = await createEnPtTranslator();
              const translator = translatorRef.current;
              // Os blocos vão juntos ao tradutor, que agrupa os pedidos em lotes por conta própria
              const translatedBlocks = await Promise.all(
                blocks.slice(0, 12).map(async (block) => {
                  let translated =
                    glossaryExactMatch(block.text, glossary) ?? cacheRef.current.get(block.text);
                  if (translated === undefined) {
                    const protectedText = protectGlossaryTerms(block.text, glossary);
                    const raw = await translator.translate(protectedText.text);
                    translated = protectedText.restore(raw);
                    cacheRef.current.set(block.text, translated);
                  }
                  return { block, translated };
                })
              );
              if (cancelled) return;
              const boxes: TranslationBox[] = translatedBlocks.map(({ block, translated }) => ({
                ...mapBlockToCanvas(block, region, frame.width, frame.height),
                text: translated,
              }));
              const translateMs = performance.now() - t1;

              // Mantém a caixa firme quando o OCR varia um pouco entre leituras da mesma tela
              const next = nextBoxesAfterRead(current, emptyReads, stabilizeBoxes(current, boxes));
              current = next.boxes;
              emptyReads = next.emptyReads;
              onBoxesRef.current(current.map(({ pending: _pending, ...box }) => box));
              setStatus({ kind: 'running', ocrMs, translateMs, blocks: boxes.length });
              nextDelay = Math.max(0, cfg.intervalMs - (performance.now() - t0));
            }
          }
        } catch (e) {
          // O motor pode ter caído (ex.: o worker do tradutor): recria na próxima tentativa
          translatorRef.current?.dispose();
          translatorRef.current = null;
          if (!cancelled) {
            setStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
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
      onBoxesRef.current([]);
    };
  }, [enabled, grabberRef]);

  // Ao desmontar, libera o modelo (WebAssembly) da memória
  useEffect(
    () => () => {
      translatorRef.current?.dispose();
      translatorRef.current = null;
    },
    []
  );

  return status;
}
