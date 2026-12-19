import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLACK_AFTER_SECONDS,
  BLACK_LUMA_THRESHOLD,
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

test('preto absoluto por muito tempo vira black; carregamento e cena escura não contam', () => {
  assert.equal(run(Array(BLACK_AFTER_SECONDS - 1).fill({ fps: 60, luma: 0 })).health, 'ok');
  assert.equal(run(Array(BLACK_AFTER_SECONDS).fill({ fps: 60, luma: 0 })).health, 'black');
  // tela de carregamento comum (até 30 s de preto) não avisa
  assert.equal(run(Array(30).fill({ fps: 60, luma: 0 })).health, 'ok');
  // cena escura ou carregamento com logotipo (luma acima do limite) nunca avisa
  assert.equal(run(Array(120).fill({ fps: 60, luma: BLACK_LUMA_THRESHOLD + 1 })).health, 'ok');
});

test('os limites podem ser trocados (usado nos testes de navegador)', () => {
  const fast = { frozenAfterSeconds: 2, blackAfterSeconds: 3, blackLumaThreshold: 3 };
  let state = INITIAL_SIGNAL_HEALTH;
  for (let i = 0; i < 3; i++) state = nextSignalHealth(state, { fps: 60, luma: 0 }, fast);
  assert.equal(state.health, 'black');
});

test('um quadro claro no meio zera a contagem de preto', () => {
  const samples = [
    ...Array(BLACK_AFTER_SECONDS - 1).fill({ fps: 60, luma: 0 }),
    { fps: 60, luma: 80 },
    ...Array(BLACK_AFTER_SECONDS - 1).fill({ fps: 60, luma: 0 }),
  ];
  assert.equal(run(samples).health, 'ok');
});

test('sem quadros novos não acusa preto (acusa travado)', () => {
  const s = run(Array(FROZEN_AFTER_SECONDS + 4).fill({ fps: 0, luma: 0 }));
  assert.equal(s.health, 'frozen');
  assert.equal(s.blackSeconds, 0);
});
