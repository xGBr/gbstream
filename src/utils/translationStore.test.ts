import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getTranslationBoxes,
  getTranslationStatus,
  publishTranslationBoxes,
  publishTranslationStatus,
} from './translationStore';

test('a store guarda as caixas e o status mais recentes', () => {
  assert.deepEqual(getTranslationBoxes(), []);
  assert.equal(getTranslationStatus().kind, 'off');
  const boxes = [{ x: 1, y: 2, width: 3, height: 4, text: 'Olá' }];
  publishTranslationBoxes(boxes);
  assert.equal(getTranslationBoxes(), boxes, 'devolve o mesmo array, sem cópia');
  publishTranslationStatus({ kind: 'running', ocrMs: 10, translateMs: 20, blocks: 1 });
  assert.equal(getTranslationStatus().kind, 'running');
  publishTranslationBoxes([]);
  publishTranslationStatus({ kind: 'off' });
});
