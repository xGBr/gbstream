import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TranslationCache,
  computeFrameSignature,
  expandTranslationBox,
  fitTextToBox,
  glossaryExactMatch,
  groupOcrLines,
  isLikelyPortuguese,
  looksTranslatable,
  mapBlockToCanvas,
  nextBoxesAfterRead,
  parseGlossary,
  protectGlossaryTerms,
  regionForPreset,
  sanitizeTranslationConfig,
  signatureDistance,
} from './gameTranslation';

test('groupOcrLines junta linhas da mesma caixa de diálogo e separa blocos distantes', () => {
  const blocks = groupOcrLines([
    { text: 'You found a', x: 100, y: 500, width: 300, height: 30 },
    { text: 'Super Mushroom!', x: 100, y: 534, width: 320, height: 30 },
    { text: 'START', x: 900, y: 100, width: 120, height: 30 },
  ]);
  assert.equal(blocks.length, 2);
  const dialog = blocks.find((b) => b.lineCount === 2);
  assert.ok(dialog);
  assert.equal(dialog.text, 'You found a Super Mushroom!');
  assert.equal(dialog.width, 320);
});

test('looksTranslatable ignora HUD, ruído, japonês e português', () => {
  assert.equal(looksTranslatable('Press A to continue'), true);
  assert.equal(looksTranslatable('100/100'), false);
  assert.equal(looksTranslatable('x3'), false);
  assert.equal(looksTranslatable('::|'), false);
  assert.equal(looksTranslatable('こんにちは world'), false);
  assert.equal(looksTranslatable('Você encontrou um cogumelo'), false);
});

test('isLikelyPortuguese reconhece frases em português e não em inglês', () => {
  assert.equal(isLikelyPortuguese('Não é para você'), true);
  assert.equal(isLikelyPortuguese('You can do it'), false);
});

test('glossário: parse, termo exato e proteção dentro da frase', () => {
  const glossary = parseGlossary('Super Mushroom = Super Cogumelo\nHP=Vida\nsem igual\n');
  assert.equal(glossary.length, 2);
  assert.equal(glossary[0].source, 'Super Mushroom');
  assert.equal(glossaryExactMatch('super mushroom!', glossary), 'Super Cogumelo');
  assert.equal(glossaryExactMatch('Mushroom', glossary), null);
  const protectedText = protectGlossaryTerms('You got a Super Mushroom and HP', glossary);
  assert.ok(!protectedText.text.includes('Mushroom'));
  assert.equal(
    protectedText.restore(protectedText.text.replace('You got a', 'Você pegou um')),
    'Você pegou um Super Cogumelo and Vida'
  );
});

test('TranslationCache normaliza chave e descarta o mais antigo', () => {
  const cache = new TranslationCache(2);
  cache.set('Hello World.', 'Olá Mundo.');
  assert.equal(cache.get('hello   world'), 'Olá Mundo.');
  cache.set('a b', '1');
  cache.set('c d', '2');
  assert.equal(cache.get('Hello World'), undefined);
  assert.equal(cache.size, 2);
});

test('mapBlockToCanvas converte recorte em coordenadas do canvas 1280x720', () => {
  const region = regionForPreset('bottom');
  const box = mapBlockToCanvas({ x: 192, y: 0, width: 960, height: 108 }, region, 1920, 432);
  assert.equal(Math.round(box.x), 128);
  assert.equal(Math.round(box.y), 432);
  assert.equal(Math.round(box.width), 640);
  assert.equal(Math.round(box.height), 72);
});

test('assinatura de quadro detecta mudança e ignora quadro igual', () => {
  const w = 64;
  const h = 36;
  const a = new Uint8ClampedArray(w * h * 4).fill(40);
  const b = new Uint8ClampedArray(w * h * 4).fill(40);
  const c = new Uint8ClampedArray(w * h * 4).fill(200);
  const sa = computeFrameSignature(a, w, h);
  assert.equal(signatureDistance(sa, computeFrameSignature(b, w, h)), 0);
  assert.ok(signatureDistance(sa, computeFrameSignature(c, w, h)) > 100);
});

test('fitTextToBox quebra linhas e escolhe fonte que cabe', () => {
  const measure = (text: string, size: number) => text.length * size * 0.5;
  const fitted = fitTextToBox('Você encontrou um Super Cogumelo muito raro', 300, 80, measure);
  assert.ok(fitted.lines.length >= 1);
  assert.ok(fitted.fontSize >= 12 && fitted.fontSize <= 44);
  assert.ok(fitted.lines.length * fitted.fontSize * 1.2 <= 80 || fitted.fontSize === 12);
  for (const line of fitted.lines) assert.ok(measure(line, fitted.fontSize) <= 300 || !line.includes(' '));
});

test('expandTranslationBox cresce sem sair do canvas', () => {
  const box = expandTranslationBox({ x: 2, y: 2, width: 100, height: 30 });
  assert.equal(box.x, 0);
  assert.equal(box.y, 0);
  assert.ok(box.width > 100);
  const edge = expandTranslationBox({ x: 1200, y: 690, width: 80, height: 30 });
  assert.ok(edge.x + edge.width <= 1280);
  assert.ok(edge.y + edge.height <= 720);
});

test('nextBoxesAfterRead só apaga depois de duas leituras vazias seguidas', () => {
  const prev = [{ x: 1, y: 1, width: 1, height: 1, text: 'oi' }];
  const first = nextBoxesAfterRead(prev, 0, []);
  assert.deepEqual(first.boxes, prev);
  const second = nextBoxesAfterRead(first.boxes, first.emptyReads, []);
  assert.deepEqual(second.boxes, []);
  const fresh = nextBoxesAfterRead(prev, 1, [{ x: 0, y: 0, width: 1, height: 1, text: 'novo' }]);
  assert.equal(fresh.emptyReads, 0);
  assert.equal(fresh.boxes[0].text, 'novo');
});

test('sanitizeTranslationConfig corrige valores inválidos', () => {
  const cfg = sanitizeTranslationConfig({ enabled: 'sim', region: 'meio', intervalMs: 10, glossary: 5 });
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.region, 'bottom');
  assert.equal(cfg.intervalMs, 500);
  assert.equal(cfg.glossary, '');
  assert.equal(sanitizeTranslationConfig(null).includeInLive, false);
});
