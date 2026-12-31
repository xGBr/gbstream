import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_TRANSLATION_CONFIG,
  MAX_FIXED_REGIONS,
  MAX_GAME_PACKS,
  addGlossaryRule,
  effectiveGlossaryText,
  parseGlossary,
  sanitizeFixedRegions,
  sanitizeGamePacks,
  sanitizeTranslationConfig,
  translationReadAreas,
} from './gameTranslation';
import {
  TRANSLATION_HISTORY_MAX,
  clearPinnedTranslation,
  clearTranslationHistory,
  getTranslationBoxes,
  getTranslationHistory,
  pinTranslationBoxes,
  publishTranslationBoxes,
  pushTranslationHistory,
} from './translationStore';

test('pacotes: descarta lixo, repete id e respeita o limite', () => {
  const raw = [
    { id: 'a', name: '  Zelda  ', glossary: 'Rupee = Rúpia' },
    { id: 'a', name: 'Repetido', glossary: '' },
    { id: '', name: 'Sem id' },
    'texto',
    ...Array.from({ length: 50 }, (_, i) => ({ id: `p${i}`, name: `Jogo ${i}`, glossary: '' })),
  ];
  const packs = sanitizeGamePacks(raw);
  assert.equal(packs.length, MAX_GAME_PACKS);
  assert.equal(packs[0].name, 'Zelda');
  assert.equal(new Set(packs.map((p) => p.id)).size, packs.length);
  assert.deepEqual(sanitizeGamePacks('nada'), []);
});

test('pacote ativo só vale se existir, e o glossário do jogo vence o geral', () => {
  const base = {
    ...DEFAULT_TRANSLATION_CONFIG,
    glossary: 'Mushroom = Cogumelo',
    gamePacks: [{ id: 'mk', name: 'Mario Kart', glossary: 'Mushroom = Turbo' }],
  };
  assert.equal(sanitizeTranslationConfig({ ...base, activePackId: 'fantasma' }).activePackId, null);
  assert.equal(sanitizeTranslationConfig({ ...base, activePackId: 'mk' }).activePackId, 'mk');

  assert.equal(effectiveGlossaryText({ ...base, activePackId: null }), 'Mushroom = Cogumelo');
  const withPack = effectiveGlossaryText({ ...base, activePackId: 'mk' });
  const mushroom = parseGlossary(withPack).find((e) => e.source === 'Mushroom');
  assert.equal(mushroom?.target, 'Turbo');
});

test('áreas fixas: limita quantidade e mantém tudo dentro da imagem', () => {
  const regions = sanitizeFixedRegions([
    { id: 'r1', name: 'Diálogo', x: 0.1, y: 0.7, w: 0.8, h: 0.25 },
    { id: 'r2', x: 0.9, y: 0.9, w: 0.9, h: 0.9 },
    { id: 'r3', x: -5, y: 'x', w: 0, h: 0 },
    { id: 'r4', x: 0, y: 0, w: 1, h: 1 },
    { id: 'r5', x: 0, y: 0, w: 1, h: 1 },
  ]);
  assert.equal(regions.length, MAX_FIXED_REGIONS);
  for (const r of regions) {
    assert.ok(r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0);
    assert.ok(r.x + r.w <= 1.000001 && r.y + r.h <= 1.000001);
  }
  assert.equal(regions[1].name, 'Área 2');
});

test('"custom" sem nenhuma área volta ao padrão; com áreas, lê só elas', () => {
  const empty = sanitizeTranslationConfig({ region: 'custom' });
  assert.equal(empty.region, DEFAULT_TRANSLATION_CONFIG.region);

  const cfg = sanitizeTranslationConfig({
    region: 'custom',
    regions: [
      { id: 'a', name: 'A', x: 0, y: 0.5, w: 1, h: 0.2 },
      { id: 'b', name: 'B', x: 0.5, y: 0, w: 0.5, h: 0.3 },
    ],
  });
  assert.equal(cfg.region, 'custom');
  const areas = translationReadAreas(cfg);
  assert.equal(areas.length, 2);
  assert.deepEqual(areas[0].fractions, { x: 0, y: 0.5, w: 1, h: 0.2 });

  const preset = translationReadAreas({ region: 'bottom', regions: [] });
  assert.equal(preset.length, 1);
  assert.deepEqual(preset[0].fractions, { x: 0, y: 0.6, w: 1, h: 0.4 });
});

test('adicionar regra: novo, atualizado, igual e inválido', () => {
  let r = addGlossaryRule('', 'Start Game', 'Iniciar jogo');
  assert.equal(r.status, 'added');
  assert.match(r.text, /Start Game = Iniciar jogo/);

  r = addGlossaryRule(r.text, 'start game', 'Começar jogo');
  assert.equal(r.status, 'updated');
  assert.match(r.text, /Começar jogo/);
  assert.doesNotMatch(r.text, /Iniciar jogo/);

  const same = addGlossaryRule(r.text, 'Start Game', 'Começar jogo');
  assert.equal(same.status, 'same');
  assert.equal(same.text, r.text);

  assert.equal(addGlossaryRule('', '', 'x').status, 'invalid');
  assert.equal(addGlossaryRule('', 'a = b', 'x').status, 'invalid');
  // ";" e quebras de linha viram espaço para não quebrar o formato do arquivo
  const semi = addGlossaryRule('', 'Hi;there', 'Olá;aí');
  assert.equal(semi.status, 'added');
  assert.equal(semi.text, 'Hi there = Olá aí');
});

test('histórico: ignora repetidos recentes, texto igual e respeita o limite', () => {
  clearTranslationHistory();
  pushTranslationHistory([
    { source: 'Hello there', text: 'Olá' },
    { source: 'hello   THERE', text: 'Olá de novo' },
    { source: 'Mario', text: 'Mario' },
    { source: '', text: 'vazio' },
    { source: 'Open the door', text: 'Abra a porta' },
  ]);
  const h = getTranslationHistory();
  assert.deepEqual(
    h.map((e) => e.source),
    ['Open the door', 'Hello there'],
    'mais recente primeiro'
  );

  pushTranslationHistory(Array.from({ length: 100 }, (_, i) => ({ source: `Line ${i}`, text: `Linha ${i}` })));
  assert.equal(getTranslationHistory().length, TRANSLATION_HISTORY_MAX);
  clearTranslationHistory();
  assert.equal(getTranslationHistory().length, 0);
});

test('leitura fixada tem prioridade e some ao limpar', () => {
  const live = [{ x: 0, y: 0, width: 1, height: 1, text: 'ao vivo' }];
  const pinned = [{ x: 0, y: 0, width: 1, height: 1, text: 'fixada' }];
  publishTranslationBoxes(live);
  assert.equal(getTranslationBoxes(), live);
  pinTranslationBoxes(pinned, 60_000);
  assert.equal(getTranslationBoxes(), pinned);
  assert.equal(clearPinnedTranslation(), true);
  assert.equal(getTranslationBoxes(), live);
  assert.equal(clearPinnedTranslation(), false);
  pinTranslationBoxes(pinned, -1);
  assert.equal(getTranslationBoxes(), live, 'expirada: volta para o ao vivo');
  publishTranslationBoxes([]);
});
