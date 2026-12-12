import assert from 'node:assert/strict';
import test from 'node:test';
import { describeSavedFolder, normalizeOutputDir } from './mediaSave.ts';

test('normalizeOutputDir: vazio, pasta fixa antiga e nomes soltos viram automático', () => {
  assert.equal(normalizeOutputDir(''), undefined);
  assert.equal(normalizeOutputDir('   '), undefined);
  assert.equal(normalizeOutputDir(undefined), undefined);
  assert.equal(normalizeOutputDir('C:\\Users\\Gabriel\\Videos\\CapiView'), undefined);
  assert.equal(normalizeOutputDir('c:\\users\\gabriel\\videos\\capiview'), undefined);
  assert.equal(normalizeOutputDir('MinhaPasta'), undefined);
  assert.equal(normalizeOutputDir('Videos/CapiView'), undefined);
});

test('normalizeOutputDir: mantém caminhos absolutos escolhidos pelo usuário', () => {
  assert.equal(normalizeOutputDir('D:\\Capturas'), 'D:\\Capturas');
  assert.equal(normalizeOutputDir(' D:/Capturas '), 'D:/Capturas');
  assert.equal(normalizeOutputDir('\\\\servidor\\share\\x'), '\\\\servidor\\share\\x');
  assert.equal(normalizeOutputDir('/home/ana/Videos/Jogos'), '/home/ana/Videos/Jogos');
});

test('describeSavedFolder encurta só a pasta padrão', () => {
  assert.equal(describeSavedFolder('C:\\Users\\Ana\\Videos\\CapiView'), 'Vídeos\\CapiView');
  assert.equal(describeSavedFolder('/home/ana/Videos/CapiView'), 'Vídeos\\CapiView');
  assert.equal(describeSavedFolder('/home/ana/Vídeos/CapiView'), 'Vídeos\\CapiView');
  assert.equal(describeSavedFolder('D:\\Capturas'), 'D:\\Capturas');
});
