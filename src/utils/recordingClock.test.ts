import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addBookmark,
  clockElapsedMs,
  clockElapsedSec,
  formatBookmarkTime,
  IDLE_CLOCK,
  pauseClock,
  resumeClock,
  startClock,
} from './recordingClock.ts';

test('o relógio não conta o tempo em pausa', () => {
  let clock = startClock(1_000);
  assert.equal(clockElapsedMs(clock, 11_000), 10_000);
  clock = pauseClock(clock, 11_000);
  // Parada: continua em 10 s por mais que o tempo passe.
  assert.equal(clockElapsedMs(clock, 60_000), 10_000);
  clock = resumeClock(clock, 41_000);
  assert.equal(clockElapsedMs(clock, 41_000), 10_000);
  assert.equal(clockElapsedMs(clock, 46_000), 15_000);
  assert.equal(clockElapsedSec(clock, 46_900), 15);
});

test('várias pausas se somam e pausar duas vezes não atrapalha', () => {
  let clock = startClock(0);
  clock = pauseClock(clock, 5_000);
  clock = pauseClock(clock, 9_000);
  clock = resumeClock(clock, 10_000);
  clock = resumeClock(clock, 12_000);
  clock = pauseClock(clock, 20_000);
  clock = resumeClock(clock, 30_000);
  // 5 s + 10 s gravados antes e depois das pausas de 5 s e 10 s.
  assert.equal(clockElapsedMs(clock, 35_000), 5_000 + 10_000 + 5_000);
});

test('fechar a gravação durante a pausa não conta a pausa', () => {
  const paused = pauseClock(startClock(0), 7_000);
  assert.equal(clockElapsedSec(paused, 99_000), 7);
});

test('relógio parado e usos sem início não quebram', () => {
  assert.equal(clockElapsedMs(IDLE_CLOCK, 1_000), 0);
  assert.equal(pauseClock(IDLE_CLOCK, 1_000), IDLE_CLOCK);
  assert.equal(resumeClock(startClock(0), 5_000).pausedMs, 0);
});

test('marcadores ficam em ordem, sem repetir e sem valores inválidos', () => {
  let marks: number[] = [];
  marks = addBookmark(marks, 42.04);
  marks = addBookmark(marks, 5);
  marks = addBookmark(marks, 5.4); // atalho apertado duas vezes: conta uma vez só
  marks = addBookmark(marks, -3);
  marks = addBookmark(marks, Number.NaN);
  marks = addBookmark(marks, 90);
  assert.deepEqual(marks, [5, 42, 90]);
});

test('formata o tempo do marcador', () => {
  assert.equal(formatBookmarkTime(5), '0:05');
  assert.equal(formatBookmarkTime(65.9), '1:05');
  assert.equal(formatBookmarkTime(3725), '1:02:05');
  assert.equal(formatBookmarkTime(-1), '0:00');
});
