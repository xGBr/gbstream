import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyLiveHealth, LiveSessionSummary, nextReconnectDelayMs } from './liveDiagnostics';
import type { LiveEncoderStats } from './liveEncoder';

const base: LiveEncoderStats = {
  videoFps: 60, sentKbps: 3000, bitrateKbps: 3000, targetKbps: 3000,
  queuedKb: 10, backlogSeconds: 0.1, droppedFrames: 0,
};

test('classifyLiveHealth separa upload, bitrate e encoder lento', () => {
  assert.equal(classifyLiveHealth(base, 60).level, 'good');
  assert.equal(classifyLiveHealth({ ...base, backlogSeconds: 3 }, 60).level, 'bad');
  assert.match(classifyLiveHealth({ ...base, bitrateKbps: 1500 }, 60).message ?? '', /upload/);
  assert.match(classifyLiveHealth({ ...base, videoFps: 40 }, 60).message ?? '', /40 fps/);
});

test('LiveSessionSummary resume extremos', () => {
  const s = new LiveSessionSummary();
  assert.equal(s.describe(), null);
  s.add(base);
  s.add({ ...base, videoFps: 50, bitrateKbps: 2000, backlogSeconds: 1.5, droppedFrames: 7 });
  const text = s.describe() ?? '';
  assert.match(text, /fps médio=55\.0/);
  assert.match(text, /bitrate mínimo=2000kbps/);
  assert.match(text, /fila máxima=1\.5s/);
  assert.match(text, /descartados=7/);
});

test('nextReconnectDelayMs usa backoff exponencial e desiste após o limite', () => {
  assert.equal(nextReconnectDelayMs(1), 3000);
  assert.equal(nextReconnectDelayMs(2), 6000);
  assert.equal(nextReconnectDelayMs(4), 24000);
  assert.equal(nextReconnectDelayMs(5), 30000);
  assert.equal(nextReconnectDelayMs(6), null);
  assert.equal(nextReconnectDelayMs(0), null);
});
