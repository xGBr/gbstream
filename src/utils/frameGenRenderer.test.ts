import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldGenerateFrames } from './frameGenRenderer';

test('shouldGenerateFrames só gera quando a fonte está abaixo de ~95% do alvo', () => {
  assert.equal(shouldGenerateFrames(0, 60), false); // ainda sem medição
  assert.equal(shouldGenerateFrames(1000 / 30, 60), true); // 30 → 60
  assert.equal(shouldGenerateFrames(1000 / 60, 60), false); // já em 60
  assert.equal(shouldGenerateFrames(1000 / 58, 60), false); // dentro da tolerância
  assert.equal(shouldGenerateFrames(1000 / 50, 60), true);
});
