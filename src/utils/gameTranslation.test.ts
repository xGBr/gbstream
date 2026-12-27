import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TranslationCache,
  computeFrameSignature,
  expandTranslationBox,
  fitTextToBox,
  DEFAULT_SUBTITLE_STYLE,
  glossaryExactMatch,
  layoutTranslationBox,
  sanitizeSubtitleStyle,
  stabilizeBoxes,
  wrapText,
  type TrackedBox,
  glossaryToCsv,
  importGlossaryText,
  mergeGlossary,
  parseGlossaryEntries,
  serializeGlossary,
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
});

test('glossário aceita regras separadas por ";" na mesma linha ou em linhas', () => {
  const um = parseGlossaryEntries('Super Mushroom = Super Cogumelo;Start Game = Iniciar jogo;');
  assert.deepEqual(um, [
    { source: 'Super Mushroom', target: 'Super Cogumelo' },
    { source: 'Start Game', target: 'Iniciar jogo' },
  ]);
  const varias = parseGlossaryEntries('Super Mushroom = Super Cogumelo;\nStart Game = Iniciar jogo;\n');
  assert.equal(varias.length, 2);
  // repetido (sem diferenciar maiúsculas) fica com o último
  const dup = parseGlossaryEntries('HP = Vida\nhp = Pontos de vida');
  assert.deepEqual(dup, [{ source: 'hp', target: 'Pontos de vida' }]);
  assert.equal(parseGlossary('Super Mushroom = A;Mushroom = B')[0].source, 'Super Mushroom');
});

test('importGlossaryText lê "=", CSV com ";", tabulação, vírgula, aspas e cabeçalho', () => {
  const eq = importGlossaryText('Super Mushroom = Super Cogumelo;Start Game = Iniciar jogo;\n# comentário\n');
  assert.equal(eq.entries.length, 2);
  assert.equal(eq.ignored, 0);

  const csv = importGlossaryText('\uFEFForiginal;tradução\r\nSuper Mushroom;Super Cogumelo\r\nStart Game;Iniciar jogo;\r\n');
  assert.deepEqual(csv.entries, [
    { source: 'Super Mushroom', target: 'Super Cogumelo' },
    { source: 'Start Game', target: 'Iniciar jogo' },
  ]);

  const tsv = importGlossaryText('Coin\tMoeda\nStar\tEstrela');
  assert.equal(tsv.entries.length, 2);

  const comma = importGlossaryText('"Hello, world","Olá, mundo"\nKey,Chave');
  assert.deepEqual(comma.entries, [
    { source: 'Hello, world', target: 'Olá, mundo' },
    { source: 'Key', target: 'Chave' },
  ]);

  const quoted = importGlossaryText('"Say ""hi""";"Diga ""oi"""');
  assert.deepEqual(quoted.entries, [{ source: 'Say "hi"', target: 'Diga "oi"' }]);

  const bad = importGlossaryText('só uma coluna\n=sem origem\nX = ');
  assert.equal(bad.entries.length, 0);
  assert.equal(bad.ignored, 3);
});

test('mergeGlossary soma regras, atualiza existentes e conta o que mudou', () => {
  const r = mergeGlossary('HP = Vida\nCoin = Moeda', [
    { source: 'hp', target: 'Pontos de vida' },
    { source: 'Coin', target: 'Moeda' },
    { source: 'Star', target: 'Estrela' },
  ]);
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  const back = parseGlossaryEntries(r.text);
  assert.equal(back.length, 3);
  assert.equal(back.find((e) => e.source.toLowerCase() === 'hp')?.target, 'Pontos de vida');
});

test('exportar e importar de novo mantém o glossário (txt e csv)', () => {
  const entries = [
    { source: 'Super Mushroom', target: 'Super Cogumelo' },
    { source: 'Say "hi"; ok', target: 'Diga "oi"; certo' },
    { source: 'Hello, world', target: 'Olá, mundo' },
  ];
  const csv = glossaryToCsv(entries);
  assert.ok(csv.startsWith('\uFEFForiginal;tradução'));
  assert.deepEqual(importGlossaryText(csv).entries, entries);
  const txt = serializeGlossary([entries[0], entries[2]]);
  assert.deepEqual(importGlossaryText(txt).entries, [entries[0], entries[2]]);
});

test('termo do glossário com "$&" no alvo não quebra a restauração', () => {
  const g = parseGlossary('Gold = $& moedas');
  const p = protectGlossaryTerms('You have Gold', g);
  assert.equal(p.restore(p.text), 'You have $& moedas');
});

const fakeMeasure = (text: string, size: number) => text.length * size * 0.5;

test('stabilizeBoxes: a caixa não "respira" com a mesma frase e variação do OCR (caso real medido)', () => {
  // Medidas reais de uma gravação com a tela parada (largura x altura em pixels do preview 1280x720)
  const reads = [
    { x: 286, y: 586, width: 609, height: 92 },
    { x: 252, y: 585, width: 645, height: 103 },
    { x: 286, y: 586, width: 609, height: 92 },
    { x: 230, y: 585, width: 667, height: 103 },
    { x: 286, y: 586, width: 609, height: 92 },
    { x: 252, y: 585, width: 645, height: 103 },
  ];
  let tracked: TrackedBox[] = [];
  const outputs: TrackedBox[] = [];
  for (const g of reads) {
    tracked = stabilizeBoxes(tracked, [{ ...g, text: 'Você encontrou um Super Cogumelo!' }]);
    outputs.push(tracked[0]);
  }
  // depois da 4ª leitura já cobriu o maior retângulo e nunca mais muda
  const last = outputs.slice(3);
  for (const o of last) {
    assert.equal(o.x, 230);
    assert.equal(o.width, 667);
    assert.equal(o.height, 103);
  }
  // nenhuma leitura encolhe a caixa
  for (let i = 1; i < outputs.length; i++) {
    assert.ok(outputs[i].width >= outputs[i - 1].width);
    assert.ok(outputs[i].height >= outputs[i - 1].height);
  }
});

test('stabilizeBoxes: frase nova usa a medida nova na hora; mudança grande só depois de 2 leituras', () => {
  const a = { x: 100, y: 500, width: 600, height: 40, text: 'Primeira frase.' };
  let t = stabilizeBoxes([], [a]);
  // outra frase na mesma caixa: aceita a geometria nova de imediato
  t = stabilizeBoxes(t, [{ x: 100, y: 500, width: 600, height: 90, text: 'Segunda frase, mais longa.' }]);
  assert.equal(t[0].height, 90);
  // mesma frase, tamanho muito diferente: espera confirmar
  const big = { x: 100, y: 440, width: 600, height: 150, text: 'Segunda frase, mais longa.' };
  t = stabilizeBoxes(t, [big]);
  assert.equal(t[0].height, 90);
  assert.ok(t[0].pending);
  t = stabilizeBoxes(t, [big]);
  assert.equal(t[0].height, 150);
  assert.equal(t[0].pending, undefined);
  // uma leitura isolada diferente não troca
  const odd = { ...big, height: 40, y: 550 };
  t = stabilizeBoxes(t, [odd]);
  assert.equal(t[0].height, 150);
  t = stabilizeBoxes(t, [big]);
  assert.equal(t[0].height, 150);
  assert.equal(t[0].pending, undefined);
});

test('stabilizeBoxes: caixa em outro lugar é outra caixa', () => {
  let t = stabilizeBoxes([], [{ x: 100, y: 500, width: 400, height: 40, text: 'Aqui' }]);
  t = stabilizeBoxes(t, [{ x: 700, y: 100, width: 300, height: 40, text: 'Aqui' }]);
  assert.equal(t[0].x, 700);
  assert.equal(t[0].y, 100);
});

test('layoutTranslationBox: 100% é igual ao automático; maior cresce a caixa; menor cabe na mesma caixa', () => {
  const box = { x: 300, y: 590, width: 600, height: 80, text: 'Uma vez que eles têm isso, tragam-nos para mim para que eu possa ver como ficam elegantes!' };
  const auto = layoutTranslationBox(box, { fontScale: 100 }, fakeMeasure);
  const bigger = layoutTranslationBox(box, { fontScale: 150 }, fakeMeasure);
  const smaller = layoutTranslationBox(box, { fontScale: 70 }, fakeMeasure);
  assert.ok(bigger.fontSize > auto.fontSize);
  assert.ok(smaller.fontSize < auto.fontSize);
  assert.deepEqual(smaller.area, auto.area);
  // o texto maior cabe: altura necessária <= altura da caixa e a caixa fica dentro do canvas
  assert.ok(bigger.lines.length * bigger.fontSize * 1.2 <= bigger.area.height + 1);
  assert.ok(bigger.area.x >= 0 && bigger.area.x + bigger.area.width <= 1280);
  assert.ok(bigger.area.y >= 0 && bigger.area.y + bigger.area.height <= 720);
  // a borda de baixo continua no mesmo lugar (a caixa cresce para cima)
  assert.ok(Math.abs(bigger.area.y + bigger.area.height - (auto.area.y + auto.area.height)) < 1);
  const lines = wrapText('um dois três quatro', 60, 10, fakeMeasure);
  assert.ok(lines.length > 1);
});

test('sanitizeSubtitleStyle valida cores e limites', () => {
  assert.deepEqual(sanitizeSubtitleStyle(undefined), DEFAULT_SUBTITLE_STYLE);
  const s = sanitizeSubtitleStyle({ textColor: 'red', backgroundColor: '#112233', backgroundOpacity: 500, fontScale: 10, border: 'x' });
  assert.equal(s.textColor, DEFAULT_SUBTITLE_STYLE.textColor);
  assert.equal(s.backgroundColor, '#112233');
  assert.equal(s.backgroundOpacity, 100);
  assert.equal(s.fontScale, 70);
  assert.equal(s.border, true);
  assert.equal(sanitizeSubtitleStyle({ backgroundOpacity: 0 }).backgroundOpacity, 0);
  assert.equal(sanitizeTranslationConfig({ subtitleStyle: { fontScale: 130 } }).subtitleStyle.fontScale, 130);
  assert.equal(sanitizeTranslationConfig({}).subtitleStyle.backgroundOpacity, 96);
});

test('fitTextToBox (busca binária) acha o mesmo tamanho que a busca linear', () => {
  const measure = (text: string, size: number) => text.length * size * 0.55;
  const linear = (text: string, w: number, h: number, minFont: number, maxFont: number) => {
    for (let size = maxFont; size >= minFont; size--) {
      const lines = wrapText(text, w, size, measure);
      if (lines.length * size * 1.2 <= h) return size;
    }
    return minFont;
  };
  const words = 'Você encontrou um Super Cogumelo e ganhou uma vida extra na fase do castelo de gelo'.split(' ');
  for (let n = 1; n <= words.length; n += 3) {
    const text = words.slice(0, n).join(' ');
    for (const [w, h] of [[120, 40], [300, 60], [600, 120], [260, 200], [90, 30]]) {
      assert.equal(fitTextToBox(text, w, h, measure, 12, 44).fontSize, linear(text, w, h, 12, 44), `${n} palavras em ${w}x${h}`);
    }
  }
});

test('stabilizeBoxes devolve o mesmo objeto quando a caixa não mudou (o layout guardado continua valendo)', () => {
  const first = stabilizeBoxes([], [{ x: 10, y: 10, width: 100, height: 20, text: 'Start Game' }]);
  const second = stabilizeBoxes(first, [{ x: 10, y: 10, width: 100, height: 20, text: 'Start Game' }]);
  assert.equal(second[0], first[0]);
  const moved = stabilizeBoxes(first, [{ x: 10, y: 10, width: 100, height: 20, text: 'Other text' }]);
  assert.notEqual(moved[0], first[0]);
});
