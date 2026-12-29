import { useCallback, useEffect, useRef, useState } from 'react';

/** Tempo parado até o ponteiro sumir em tela cheia. */
const FULLSCREEN_CURSOR_IDLE_MS = 2500;

/**
 * Em tela cheia o ponteiro some depois de um tempo parado e volta assim que o mouse se mexe.
 * Fora da tela cheia ele nunca some.
 */
export function useFullscreenCursor(isFullscreen: boolean) {
  const [cursorHidden, setCursorHidden] = useState(false);
  const cursorTimerRef = useRef<number | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

  const scheduleCursorHide = useCallback(() => {
    if (cursorTimerRef.current) window.clearTimeout(cursorTimerRef.current);
    cursorTimerRef.current = window.setTimeout(() => setCursorHidden(true), FULLSCREEN_CURSOR_IDLE_MS);
  }, []);

  const handleStagePointerMove = useCallback(
    (event: React.MouseEvent) => {
      // O navegador dispara "mousemove" falsos quando a tela muda sob um mouse parado: só vale se moveu de verdade
      const last = lastPointerRef.current;
      lastPointerRef.current = { x: event.clientX, y: event.clientY };
      if (last && Math.abs(last.x - event.clientX) < 2 && Math.abs(last.y - event.clientY) < 2) return;
      setCursorHidden(false);
      scheduleCursorHide();
    },
    [scheduleCursorHide]
  );

  const handleStagePointerDown = useCallback(() => {
    setCursorHidden(false);
    scheduleCursorHide();
  }, [scheduleCursorHide]);

  useEffect(() => {
    if (!isFullscreen) {
      if (cursorTimerRef.current) window.clearTimeout(cursorTimerRef.current);
      cursorTimerRef.current = null;
      lastPointerRef.current = null;
      setCursorHidden(false);
      return;
    }
    scheduleCursorHide();
    return () => {
      if (cursorTimerRef.current) window.clearTimeout(cursorTimerRef.current);
    };
  }, [isFullscreen, scheduleCursorHide]);

  return { cursorHidden, handleStagePointerMove, handleStagePointerDown };
}
