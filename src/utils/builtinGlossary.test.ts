import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBuiltinGlossary } from './builtinGlossary';
import {
  glossaryExactMatch,
  importGlossaryText,
  parseGlossary,
  protectGlossaryTerms,
} from './gameTranslation';

const csv = readFileSync(join(process.cwd(), 'src-tauri/resources/glossario-padrao.csv'), 'utf8');

test('o arquivo do glossário padrão que vai no instalador é lido sem perder linhas', () => {
  const { entries, ignored } = importGlossaryText(csv);
  assert.ok(entries.length >= 1300, `esperava mais de 1300 regras, veio ${entries.length}`);
  assert.equal(ignored, 0);
  const builtin = parseBuiltinGlossary(csv);
  assert.equal(builtin.length, entries.length);
  assert.ok(builtin.every((e) => e.builtin === true));
});

test('menus em inglês viram português pelo glossário padrão', () => {
  const glossary = parseGlossary('', parseBuiltinGlossary(csv));
  assert.equal(glossaryExactMatch('Super Mushroom', glossary), 'Supercogumelo');
  assert.equal(glossaryExactMatch('NEW GAME', glossary), 'Novo Jogo');
  assert.equal(glossaryExactMatch('Game Over!', glossary), 'Fim de Jogo');
  assert.equal(glossaryExactMatch('Heart Container', glossary), 'Recipiente de Coração');
});

test('o que o usuário digita soma ao padrão e vence quando repete o termo', () => {
  const builtin = parseBuiltinGlossary('Super Mushroom;Supercogumelo\nStart Game;Iniciar');
  const glossary = parseGlossary('super mushroom = Cogumelão\nMeu Termo = Minha Tradução', builtin);
  assert.equal(glossaryExactMatch('Super Mushroom', glossary), 'Cogumelão');
  assert.equal(glossaryExactMatch('Start Game', glossary), 'Iniciar');
  assert.equal(glossaryExactMatch('Meu Termo', glossary), 'Minha Tradução');
  assert.equal(glossary.length, 3);
});

test('termos de uma palavra do padrão não mexem em frases de diálogo', () => {
  const glossary = parseGlossary('', parseBuiltinGlossary('Take;Pegar\nUse;Usar\nBowser;Bowser\nMushroom Kingdom;Reino Cogumelo'));
  // sozinhos na tela, valem
  assert.equal(glossaryExactMatch('Take', glossary), 'Pegar');
  // dentro de uma frase, não
  const sentence = protectGlossaryTerms('You can take the key and use it.', glossary);
  assert.equal(sentence.text, 'You can take the key and use it.');
  // nomes e termos de mais de uma palavra continuam protegidos dentro da frase
  const names = protectGlossaryTerms('Bowser stole it from the Mushroom Kingdom.', glossary);
  assert.doesNotMatch(names.text, /Bowser|Mushroom Kingdom/);
  assert.equal(
    names.restore(names.text),
    'Bowser stole it from the Reino Cogumelo.'
  );
});

test('o padrão respeita maiúsculas em frases, mas o do usuário não', () => {
  const builtin = parseBuiltinGlossary('Pick Up;Pegar');
  const padrao = protectGlossaryTerms('Please pick up the coin.', parseGlossary('', builtin));
  assert.equal(padrao.text, 'Please pick up the coin.');
  const doUsuario = protectGlossaryTerms('Please pick up the coin.', parseGlossary('Pick Up = Recolher', builtin));
  assert.doesNotMatch(doUsuario.text, /pick up/i);
});
