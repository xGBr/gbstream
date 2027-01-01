/**
 * Relógio da gravação: conta só o tempo em que ela realmente gravou, sem os intervalos de pausa.
 * É o mesmo tempo que o vídeo salvo tem, então os marcadores e a duração batem com o arquivo.
 */
export interface RecordingClock {
  startedAt: number | null;
  /** Quando a pausa atual começou; null se não está pausada. */
  pausedAt: number | null;
  /** Soma das pausas que já terminaram. */
  pausedMs: number;
}

export const IDLE_CLOCK: RecordingClock = { startedAt: null, pausedAt: null, pausedMs: 0 };

export function startClock(now: number): RecordingClock {
  return { startedAt: now, pausedAt: null, pausedMs: 0 };
}

export function pauseClock(clock: RecordingClock, now: number): RecordingClock {
  if (clock.startedAt === null || clock.pausedAt !== null) return clock;
  return { ...clock, pausedAt: now };
}

export function resumeClock(clock: RecordingClock, now: number): RecordingClock {
  if (clock.pausedAt === null) return clock;
  return { ...clock, pausedAt: null, pausedMs: clock.pausedMs + Math.max(0, now - clock.pausedAt) };
}

/** Milissegundos gravados até agora (parado, enquanto pausada). */
export function clockElapsedMs(clock: RecordingClock, now: number): number {
  if (clock.startedAt === null) return 0;
  const end = clock.pausedAt ?? now;
  return Math.max(0, end - clock.startedAt - clock.pausedMs);
}

export function clockElapsedSec(clock: RecordingClock, now: number): number {
  return Math.floor(clockElapsedMs(clock, now) / 1000);
}

export const MAX_BOOKMARKS = 500;
/** Dois marcadores mais próximos que isso contam como um só (o atalho foi apertado duas vezes). */
const MIN_BOOKMARK_GAP_SEC = 1;

/** Acrescenta um marcador (em segundos, com uma casa) mantendo a lista em ordem e sem repetidos. */
export function addBookmark(marks: readonly number[], seconds: number): number[] {
  if (!Number.isFinite(seconds) || seconds < 0) return [...marks];
  const rounded = Math.round(seconds * 10) / 10;
  if (marks.some((m) => Math.abs(m - rounded) < MIN_BOOKMARK_GAP_SEC)) return [...marks];
  if (marks.length >= MAX_BOOKMARKS) return [...marks];
  return [...marks, rounded].sort((a, b) => a - b);
}

/** "1:05" ou, de uma hora para cima, "1:02:05". */
export function formatBookmarkTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
