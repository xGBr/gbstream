import assert from 'node:assert/strict';
import test from 'node:test';
import { contentRect, dragToFractions } from '../components/RegionEditorOverlay';

test('palco mais largo que a imagem: contain deixa faixas dos lados, cover corta em cima e embaixo', () => {
  const contain = contentRect(2000, 1000, 16 / 9, 'contain');
  assert.ok(Math.abs(contain.height - 1000) < 0.001);
  assert.ok(Math.abs(contain.width - (1000 * 16) / 9) < 0.001);
  assert.ok(contain.left > 0 && contain.top === 0);

  const cover = contentRect(2000, 1000, 16 / 9, 'cover');
  assert.ok(Math.abs(cover.width - 2000) < 0.001);
  assert.ok(cover.height > 1000 && cover.top < 0);
});

test('arrasto vira fração da imagem, recortando o que cai fora dela', () => {
  const content = { left: 100, top: 0, width: 800, height: 450 };
  const r = dragToFractions({ x: 100, y: 225 }, { x: 900, y: 450 }, content);
  assert.deepEqual(r, { x: 0, y: 0.5, w: 1, h: 0.5 });

  const outside = dragToFractions({ x: 0, y: -50 }, { x: 5000, y: 100 }, content);
  assert.ok(outside);
  assert.equal(outside.x, 0);
  assert.equal(outside.w, 1);
  assert.equal(outside.y, 0);

  assert.equal(dragToFractions({ x: 300, y: 100 }, { x: 305, y: 102 }, content), null, 'muito pequeno');
});

test('modo retrô: área desenhada na tela vira fração da imagem ampliada', async () => {
  const { rectToContent } = await import('../components/RegionEditorOverlay');
  const inner = { x: 0.25, y: 0.1, w: 0.5, h: 0.8 };
  const r = rectToContent({ x: 0.25, y: 0.5, w: 0.5, h: 0.4 }, inner);
  assert.ok(r);
  assert.ok(Math.abs(r.x - 0) < 1e-9 && Math.abs(r.w - 1) < 1e-9);
  assert.ok(Math.abs(r.y - 0.5) < 1e-9 && Math.abs(r.h - 0.5) < 1e-9);
  // Arrastar só nas faixas pretas não marca nada
  assert.equal(rectToContent({ x: 0, y: 0.2, w: 0.2, h: 0.5 }, inner), null);
});
