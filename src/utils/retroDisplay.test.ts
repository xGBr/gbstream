import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cssIntegerScale,
  integerScaleRect,
  remapBoxesToRect,
  scanlineBackground,
  scanlinePlan,
  screenFractionToContent,
} from './retroDisplay';
import {
  SPLIT_MAX,
  SPLIT_MIN,
  getCompareState,
  isComparing,
  setCompareHold,
  setCompareSplit,
  setCompareSplitPos,
  toggleCompareSplit,
} from './compareStore';

test('escala inteira: SNES 256x224 em 1920x1080 amplia 4x e centraliza', () => {
  const r = integerScaleRect(256, 224, 1920, 1080);
  assert.equal(r.scale, 4);
  assert.equal(r.integer, true);
  assert.deepEqual([r.w, r.h], [1024, 896]);
  assert.deepEqual([r.x, r.y], [448, 92]);
});

test('escala inteira: 720p em 1080p não cabe em 2x, então fica 1x centralizado', () => {
  const r = integerScaleRect(1280, 720, 1920, 1080);
  assert.equal(r.scale, 1);
  assert.deepEqual([r.x, r.y, r.w, r.h], [320, 180, 1280, 720]);
});

test('escala inteira: imagem maior que a tela reduz proporcional e não é inteira', () => {
  const r = integerScaleRect(3840, 2160, 1920, 1080);
  assert.equal(r.integer, false);
  assert.equal(r.scale, 0.5);
  assert.deepEqual([r.w, r.h], [1920, 1080]);
});

test('escala inteira: entrada inválida preenche a tela', () => {
  assert.deepEqual(integerScaleRect(0, 0, 800, 600), { x: 0, y: 0, w: 800, h: 600, scale: 1, integer: false });
});

test('caixas da tradução vão para dentro da imagem ampliada', () => {
  const inner = { x: 0.25, y: 0.1, w: 0.5, h: 0.8 };
  const [b] = remapBoxesToRect([{ x: 640, y: 360, width: 128, height: 72, text: 'oi', source: 'hi' }], inner);
  assert.ok(Math.abs(b.x - (0.25 + 0.5 * 0.5) * 1280) < 1e-9);
  assert.ok(Math.abs(b.y - (0.1 + 0.5 * 0.8) * 720) < 1e-9);
  assert.ok(Math.abs(b.width - 128 * 0.5) < 1e-9);
  assert.ok(Math.abs(b.height - 72 * 0.8) < 1e-9);
  assert.equal(b.text, 'oi');
  assert.equal(b.source, 'hi');
});

test('ponto da tela vira ponto da imagem e fica dentro de 0 a 1', () => {
  assert.equal(screenFractionToContent(0.5, 0.25, 0.5), 0.5);
  assert.equal(screenFractionToContent(0, 0.25, 0.5), 0);
  assert.equal(screenFractionToContent(1, 0.25, 0.5), 1);
});

test('escala inteira no preview: maior fator que cabe no palco, ou nenhum', () => {
  assert.equal(cssIntegerScale(1300, 700, 320, 180), 3);
  assert.equal(cssIntegerScale(1920, 1080, 640, 360), 3);
  assert.equal(cssIntegerScale(1000, 700, 640, 360), 1);
  assert.equal(cssIntegerScale(500, 300, 640, 360), null, 'palco menor que a imagem');
  assert.equal(cssIntegerScale(0, 0, 640, 360), null);
});

test('scanlines só valem com 2 ou mais pixels da tela por linha e número inteiro', () => {
  const plan = scanlinePlan(4, 50);
  assert.ok(plan);
  assert.equal(plan.period, 4);
  assert.equal(plan.darkRows, 2);
  assert.ok(plan.alpha > 0.12 && plan.alpha < 0.7);
  assert.ok(scanlinePlan(4, 100)!.alpha > scanlinePlan(4, 10)!.alpha, 'mais força, mais escuro');

  assert.equal(scanlinePlan(4, 0), null, 'força zero desliga');
  assert.equal(scanlinePlan(1, 80), null, '1 pixel por linha não tem o que marcar');
  assert.equal(scanlinePlan(2.5, 80), null, 'fator quebrado vira listra irregular');
  assert.equal(scanlinePlan(NaN, 80), null);
});

test('fundo CSS das scanlines deixa o trecho escuro no fim de cada linha', () => {
  const css = scanlineBackground(scanlinePlan(4, 50)!);
  assert.match(css, /^repeating-linear-gradient\(to bottom, transparent 0px, transparent 2px, rgba\(0, 0, 0, [\d.]+\) 2px, rgba\(0, 0, 0, [\d.]+\) 4px\)$/);
});

test('comparador: segurar, dividir e limitar a divisória', () => {
  assert.equal(isComparing(), false);
  setCompareHold(true);
  assert.equal(getCompareState().hold, true);
  assert.equal(isComparing(), true);
  setCompareHold(false);
  assert.equal(isComparing(), false);

  assert.equal(toggleCompareSplit(), true);
  assert.equal(isComparing(), true);
  setCompareSplitPos(0);
  assert.equal(getCompareState().splitPos, SPLIT_MIN);
  setCompareSplitPos(500);
  assert.equal(getCompareState().splitPos, SPLIT_MAX);
  setCompareSplitPos(50);
  setCompareSplit(false);
  assert.equal(isComparing(), false);
});
