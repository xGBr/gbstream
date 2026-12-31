import assert from 'node:assert/strict';
import test from 'node:test';
import { releasesBinding } from './useHotkeys';

test('soltar a tecla principal ou um modificador encerra o atalho de segurar', () => {
  assert.equal(releasesBinding('Alt+O', 'o'), true);
  assert.equal(releasesBinding('Alt+O', 'O'), true);
  assert.equal(releasesBinding('Alt+O', 'Alt'), true, 'soltou o Alt antes da letra');
  assert.equal(releasesBinding('Alt+Shift+P', 'Shift'), true);
  assert.equal(releasesBinding('Alt+O', 'Shift'), false, 'Shift não faz parte deste atalho');
  assert.equal(releasesBinding('Alt+O', 'x'), false);
  assert.equal(releasesBinding('F9', 'F9'), true);
  assert.equal(releasesBinding('', 'o'), false);
});
