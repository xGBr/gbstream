import React, { useEffect, useRef, useState } from 'react';
import { MIN_REGION_FRACTION, type FixedRegion } from '../utils/gameTranslation';
import { setRegionEditing } from '../utils/translationStore';
import type { VideoFitMode } from '../types/studio';
import { screenFractionToContent } from '../utils/retroDisplay';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Retângulo que a imagem ocupa dentro do palco. O canvas é desenhado com object-contain ou
 * object-cover, então as frações da imagem não são as mesmas do palco quando há faixas ou corte.
 */
export function contentRect(
  stageW: number,
  stageH: number,
  contentAspect: number,
  fit: VideoFitMode,
  /** Tamanho fixo (em pixels) quando a imagem é ampliada por fatores inteiros, sem esticar até as bordas. */
  fixed?: { w: number; h: number } | null
): { left: number; top: number; width: number; height: number } {
  if (fixed) {
    return { left: (stageW - fixed.w) / 2, top: (stageH - fixed.h) / 2, width: fixed.w, height: fixed.h };
  }
  const stageAspect = stageW / stageH;
  const wider = contentAspect > stageAspect;
  const useWidth = fit === 'contain' ? wider : !wider;
  const width = useWidth ? stageW : stageH * contentAspect;
  const height = useWidth ? stageW / contentAspect : stageH;
  return { left: (stageW - width) / 2, top: (stageH - height) / 2, width, height };
}

/** Converte um arrasto (pixels do palco) em frações da imagem, recortando o que cair fora dela. */
export function dragToFractions(
  a: { x: number; y: number },
  b: { x: number; y: number },
  content: { left: number; top: number; width: number; height: number }
): Rect | null {
  const toFrac = (px: number, origin: number, size: number) => Math.min(1, Math.max(0, (px - origin) / size));
  const x1 = toFrac(Math.min(a.x, b.x), content.left, content.width);
  const x2 = toFrac(Math.max(a.x, b.x), content.left, content.width);
  const y1 = toFrac(Math.min(a.y, b.y), content.top, content.height);
  const y2 = toFrac(Math.max(a.y, b.y), content.top, content.height);
  if (x2 - x1 < MIN_REGION_FRACTION || y2 - y1 < MIN_REGION_FRACTION) return null;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

interface RegionEditorOverlayProps {
  regions: FixedRegion[];
  fitMode: VideoFitMode;
  contentAspect: number;
  fixedContent?: { w: number; h: number } | null;
  /**
   * No modo retrô a imagem ocupa só uma parte da tela (frações da tela). As áreas guardadas são
   * frações da imagem, então precisam ser convertidas nos dois sentidos.
   */
  innerRect?: Rect | null;
  onDrawn: (rect: Rect) => void;
}

/** Retângulo em frações da tela → frações da imagem que está dentro de `inner`; null se ficar pequeno demais. */
export function rectToContent(rect: Rect, inner: Rect): Rect | null {
  const x1 = screenFractionToContent(rect.x, inner.x, inner.w);
  const x2 = screenFractionToContent(rect.x + rect.w, inner.x, inner.w);
  const y1 = screenFractionToContent(rect.y, inner.y, inner.h);
  const y2 = screenFractionToContent(rect.y + rect.h, inner.y, inner.h);
  if (x2 - x1 < MIN_REGION_FRACTION || y2 - y1 < MIN_REGION_FRACTION) return null;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

const RegionEditorOverlay: React.FC<RegionEditorOverlayProps> = ({ regions, fitMode, contentAspect, fixedContent, innerRect, onDrawn }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  // Acompanha o tamanho do palco para desenhar as áreas já salvas no lugar certo
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const local = (event: React.PointerEvent) => {
    const box = ref.current?.getBoundingClientRect();
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) };
  };
  const content = () => {
    const box = ref.current?.getBoundingClientRect();
    return contentRect(box?.width ?? 1, box?.height ?? 1, contentAspect, fitMode, fixedContent);
  };

  const c = size.w > 0 && size.h > 0 ? contentRect(size.w, size.h, contentAspect, fitMode, fixedContent) : null;

  return (
    <div
      ref={ref}
      data-testid="region-editor-overlay"
      className="absolute inset-0 z-30 cursor-crosshair select-none touch-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = local(e);
        setDrag({ a: p, b: p });
      }}
      onPointerMove={(e) => drag && setDrag({ a: drag.a, b: local(e) })}
      onPointerUp={() => {
        if (drag) {
          const onScreen = dragToFractions(drag.a, drag.b, content());
          const rect = onScreen && innerRect ? rectToContent(onScreen, innerRect) : onScreen;
          if (rect) onDrawn(rect);
        }
        setDrag(null);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="absolute inset-0 bg-black/35 pointer-events-none" />
      {c &&
        regions.map((r) => {
          const fx = innerRect ? innerRect.x + r.x * innerRect.w : r.x;
          const fy = innerRect ? innerRect.y + r.y * innerRect.h : r.y;
          const fw = innerRect ? r.w * innerRect.w : r.w;
          const fh = innerRect ? r.h * innerRect.h : r.h;
          return (
          <div
            key={r.id}
            className="absolute border-2 border-dashed border-sky-300 bg-sky-300/10 pointer-events-none"
            style={{
              left: c.left + fx * c.width,
              top: c.top + fy * c.height,
              width: fw * c.width,
              height: fh * c.height,
            }}
          >
            <span className="absolute -top-5 left-0 rounded bg-sky-300 px-1 text-[10px] font-semibold text-slate-900">
              {r.name}
            </span>
          </div>
          );
        })}
      {drag && (
        <div
          className="absolute border-2 border-amber-400 bg-amber-400/15 pointer-events-none"
          style={{
            left: Math.min(drag.a.x, drag.b.x),
            top: Math.min(drag.a.y, drag.b.y),
            width: Math.abs(drag.a.x - drag.b.x),
            height: Math.abs(drag.a.y - drag.b.y),
          }}
        />
      )}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-lg bg-black/80 px-3 py-1.5 text-xs text-white shadow-lg pointer-events-auto">
        <span>Arraste sobre a tela para marcar onde ler o texto</span>
        <button
          type="button"
          data-testid="region-editor-done"
          onClick={() => setRegionEditing(false)}
          onPointerDown={(e) => e.stopPropagation()}
          className="rounded bg-sky-400 px-2 py-0.5 font-semibold text-slate-900 cursor-pointer"
        >
          Concluir
        </button>
      </div>
    </div>
  );
};

export default RegionEditorOverlay;
