import test from 'node:test';
import assert from 'node:assert/strict';
import { canConvertTo, convertedFileName } from './imageConvert.ts';

test('nome convertido troca só a extensão', () => {
  assert.equal(convertedFileName('CapiView_2027-01-01.png', 'jpg'), 'CapiView_2027-01-01.jpg');
  assert.equal(convertedFileName('foto.final.PNG', 'webp'), 'foto.final.webp');
  assert.equal(convertedFileName('semextensao', 'jpg'), 'semextensao.jpg');
});

test('só oferece converter quando o formato muda', () => {
  assert.equal(canConvertTo('a.png', 'jpg'), true);
  assert.equal(canConvertTo('a.png', 'webp'), true);
  assert.equal(canConvertTo('a.jpg', 'jpg'), false);
  assert.equal(canConvertTo('a.JPEG', 'jpg'), false);
  assert.equal(canConvertTo('a.jpg', 'webp'), true);
  assert.equal(canConvertTo('a.webp', 'webp'), false);
  assert.equal(canConvertTo('a.mkv', 'jpg'), false);
});
