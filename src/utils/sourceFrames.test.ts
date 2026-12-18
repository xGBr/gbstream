import assert from 'node:assert/strict';
import test from 'node:test';
import { hasVideoFrameCounter, readSourceFrames } from './sourceFrames';

type Callback = (now: number, metadata: { presentedFrames?: number }) => void;

function fakeVideo(withCounter: boolean) {
  const state = { currentTime: 0, callbacks: [] as Callback[] };
  const video = {
    get currentTime() {
      return state.currentTime;
    },
    ...(withCounter
      ? {
          requestVideoFrameCallback(cb: Callback) {
            state.callbacks.push(cb);
            return state.callbacks.length;
          },
        }
      : {}),
  };
  const deliver = (presentedFrames?: number) => {
    const pending = state.callbacks.splice(0);
    for (const cb of pending) cb(0, { presentedFrames });
  };
  return { video: video as unknown as HTMLVideoElement, state, deliver };
}

test('currentTime que avança a cada desenho não vira quadro novo com contador de quadros', () => {
  const { video, state, deliver } = fakeVideo(true);
  assert.equal(hasVideoFrameCounter(video), true);
  let last = -1;
  let frames = 0;
  // 165 desenhos por segundo, mas a placa só entrega 1 quadro a cada 3 desenhos (~55 fps)
  for (let draw = 0; draw < 165; draw++) {
    state.currentTime += 1 / 165; // WebView2: currentTime muda em todo desenho
    if (draw % 3 === 0) deliver(draw / 3 + 1);
    const reading = readSourceFrames(video, last);
    if (reading.frames > 0) last = reading.id;
    frames += reading.frames;
  }
  assert.ok(frames >= 54 && frames <= 56, `esperava ~55 quadros, veio ${frames}`);
});

test('quadros perdidos entre dois desenhos são contados pelo contador cumulativo', () => {
  const { video, deliver } = fakeVideo(true);
  deliver(); // sem leitura ainda: registra o callback na primeira leitura
  let reading = readSourceFrames(video, -1);
  assert.equal(reading.frames, 1);
  deliver(10);
  reading = readSourceFrames(video, reading.id);
  assert.equal(reading.id, 10);
  deliver(14);
  const next = readSourceFrames(video, reading.id);
  assert.equal(next.frames, 4);
  assert.equal(readSourceFrames(video, next.id).frames, 0);
});

test('sem requestVideoFrameCallback volta a comparar currentTime', () => {
  const { video, state } = fakeVideo(false);
  assert.equal(hasVideoFrameCounter(video), false);
  state.currentTime = 1;
  let reading = readSourceFrames(video, -1);
  assert.equal(reading.frames, 1);
  assert.equal(readSourceFrames(video, reading.id).frames, 0);
  state.currentTime = 1.02;
  reading = readSourceFrames(video, reading.id);
  assert.equal(reading.frames, 1);
});
