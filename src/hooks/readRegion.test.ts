import assert from 'node:assert/strict';
import test from 'node:test';
import { readRegion } from './useGameTranslation';
import { TranslationCache } from '../utils/gameTranslation';

const frame = { data: new Uint8ClampedArray(200 * 100 * 4), width: 200, height: 100 };

function fakes(lines: Array<{ text: string; x: number; y: number; width: number; height: number }>) {
  const translated: string[] = [];
  const invoke = (async () => ({ lines })) as never;
  const translator = {
    translate: async (text: string) => {
      translated.push(text);
      return `PT(${text})`;
    },
    dispose() {},
  };
  return { invoke, translator, translated };
}

test('lê o recorte, traduz e devolve caixas no espaço do canvas com o texto original', async () => {
  const f = fakes([{ text: 'Open the door', x: 20, y: 10, width: 100, height: 20 }]);
  const out = await readRegion({
    invoke: f.invoke,
    frame,
    region: { x: 0, y: 0.5, w: 1, h: 0.5 },
    glossaryText: '',
    builtin: [],
    getTranslator: async () => f.translator,
    onTranslatorFailure: () => assert.fail('não devia falhar'),
    cache: new TranslationCache(10),
    maxBlocks: 12,
  });
  assert.equal(out.boxes.length, 1);
  assert.equal(out.boxes[0].source, 'Open the door');
  assert.equal(out.boxes[0].text, 'PT(Open the door)');
  // região começa em y=0.5 do canvas (720): 360 + 10 * (360/100)
  assert.ok(Math.abs(out.boxes[0].y - (360 + 10 * 3.6)) < 0.01);
});

test('o glossário vence e o cache evita traduzir o mesmo texto duas vezes', async () => {
  const f = fakes([{ text: 'Start Game', x: 0, y: 0, width: 60, height: 12 }]);
  const cache = new TranslationCache(10);
  const base = {
    invoke: f.invoke,
    frame,
    region: { x: 0, y: 0, w: 1, h: 1 },
    builtin: [],
    getTranslator: async () => f.translator,
    onTranslatorFailure: () => {},
    cache,
    maxBlocks: 12,
  };
  const withRule = await readRegion({ ...base, glossaryText: 'Start Game = Iniciar jogo' });
  assert.equal(withRule.boxes[0].text, 'Iniciar jogo');
  assert.equal(f.translated.length, 0, 'regra exata não passa pelo tradutor');

  const f2 = fakes([{ text: 'Press any button', x: 0, y: 0, width: 80, height: 12 }]);
  const args = { ...base, invoke: f2.invoke, getTranslator: async () => f2.translator, glossaryText: '' };
  await readRegion(args);
  await readRegion(args);
  assert.equal(f2.translated.length, 1, 'a segunda leitura usa o cache');
});

test('falha do tradutor avisa para recriar o modelo e propaga o erro', async () => {
  const f = fakes([{ text: 'Open the door', x: 0, y: 0, width: 60, height: 12 }]);
  let failures = 0;
  await assert.rejects(
    readRegion({
      invoke: f.invoke,
      frame,
      region: { x: 0, y: 0, w: 1, h: 1 },
      glossaryText: '',
      builtin: [],
      getTranslator: async () => ({
        translate: async () => {
          throw new Error('worker caiu');
        },
        dispose() {},
      }),
      onTranslatorFailure: () => {
        failures++;
      },
      cache: new TranslationCache(10),
      maxBlocks: 12,
    }),
    /worker caiu/
  );
  assert.equal(failures, 1);
});

test('limita a quantidade de trechos por leitura', async () => {
  const lines = Array.from({ length: 20 }, (_, i) => ({
    text: `Sentence number ${i} here`,
    x: 0,
    y: i * 40,
    width: 150,
    height: 12,
  }));
  const f = fakes(lines);
  const out = await readRegion({
    invoke: f.invoke,
    frame,
    region: { x: 0, y: 0, w: 1, h: 1 },
    glossaryText: '',
    builtin: [],
    getTranslator: async () => f.translator,
    onTranslatorFailure: () => {},
    cache: new TranslationCache(100),
    maxBlocks: 5,
  });
  assert.equal(out.boxes.length, 5);
});
