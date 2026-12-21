import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canSkipPreviewDraw, type PreviewDrawState } from './previewDraw.ts';

const idle: PreviewDrawState = {
  isRecording: false,
  replayEnabled: false,
  frameGenEnabled: false,
  facecamEnabled: false,
  hasFrameCounter: true,
  newSourceFrames: 0,
  dirty: false,
  msSinceLastDraw: 6,
};

test('pula o desenho quando nada mudou no preview', () => {
  assert.equal(canSkipPreviewDraw(idle), true);
});

test('não pula com quadro novo, interface alterada ou imagem velha', () => {
  assert.equal(canSkipPreviewDraw({ ...idle, newSourceFrames: 1 }), false);
  assert.equal(canSkipPreviewDraw({ ...idle, dirty: true }), false);
  assert.equal(canSkipPreviewDraw({ ...idle, msSinceLastDraw: 250 }), false);
});

test('nunca pula gravando, com replay, Frame Gen ou facecam', () => {
  assert.equal(canSkipPreviewDraw({ ...idle, isRecording: true }), false);
  assert.equal(canSkipPreviewDraw({ ...idle, replayEnabled: true }), false);
  assert.equal(canSkipPreviewDraw({ ...idle, frameGenEnabled: true }), false);
  assert.equal(canSkipPreviewDraw({ ...idle, facecamEnabled: true }), false);
});

test('sem contador real de quadros não arrisca pular', () => {
  assert.equal(canSkipPreviewDraw({ ...idle, hasFrameCounter: false }), false);
});
