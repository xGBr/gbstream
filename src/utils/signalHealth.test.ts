import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLACK_AFTER_SECONDS,
  FROZEN_AFTER_SECONDS,
  INITIAL_SIGNAL_HEALTH,
  meanLuma,
  nextSignalHealth,
} from './signalHealth';

function run(samples: Array<{ fps: number; luma: number | null }>) {
  let state = INITIAL_SIGNAL_HEALTH;
  for (const s of samples) state = nextSignalHealth(state, s);
  return state;
}

test('meanLuma mede preto, branco e vazio', () => {
  assert.equal(meanLuma(new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255])), 0);
  assert.ok(Math.abs(meanLuma(new Uint8ClampedArray([255, 255, 255, 255])) - 255) < 0.01);
  assert.equal(meanLuma(new Uint8ClampedArray([])), 0);
});

test('sinal saudável fica ok', () => {
  assert.equal(run(Array(10).fill({ fps: 60, luma: 90 })).health, 'ok');
});

test('sem quadros novos por 3 s vira frozen e volta ao normal quando os quadros voltam', () => {
  const frozen = run(Array(FROZEN_AFTER_SECONDS).fill({ fps: 0, luma: 90 }));
  assert.equal(frozen.health, 'frozen');
  assert.equal(nextSignalHealth(frozen, { fps: 60, luma: 90 }).health, 'ok');
});

test('imagem preta por 5 s vira black; uma tela escura de jogo não conta', () => {
  assert.equal(run(Array(BLACK_AFTER_SECONDS - 1).fill({ fps: 60, luma: 1 })).health, 'ok');
  assert.equal(run(Array(BLACK_AFTER_SECONDS).fill({ fps: 60, luma: 1 })).health, 'black');
  assert.equal(run(Array(20).fill({ fps: 60, luma: 14 })).health, 'ok');
});

test('um quadro claro no meio zera a contagem de preto', () => {
  const samples = [
    ...Array(BLACK_AFTER_SECONDS - 1).fill({ fps: 60, luma: 1 }),
    { fps: 60, luma: 80 },
    ...Array(BLACK_AFTER_SECONDS - 1).fill({ fps: 60, luma: 1 }),
  ];
  assert.equal(run(samples).health, 'ok');
});

test('sem quadros novos não acusa preto (acusa travado)', () => {
  const s = run(Array(FROZEN_AFTER_SECONDS + 4).fill({ fps: 0, luma: 0 }));
  assert.equal(s.health, 'frozen');
  assert.equal(s.blackSeconds, 0);
});
