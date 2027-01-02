import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampEqDb,
  DEFAULT_MONITOR_AUDIO,
  EQ_PRESETS,
  monitorChainPlan,
  nightOutputDb,
  nightSettings,
  sanitizeMonitorAudio,
  type NightLevel,
} from './monitorAudio.ts';

test('o EQ fica entre -12 e +12 dB e ignora valores inválidos', () => {
  assert.equal(clampEqDb(30), 12);
  assert.equal(clampEqDb(-99), -12);
  assert.equal(clampEqDb(3.6), 4);
  assert.equal(clampEqDb('abc'), 0);
  assert.equal(clampEqDb(undefined), 0);
});

test('configuração vinda do disco é corrigida', () => {
  assert.deepEqual(sanitizeMonitorAudio(null), DEFAULT_MONITOR_AUDIO);
  assert.deepEqual(sanitizeMonitorAudio('lixo'), DEFAULT_MONITOR_AUDIO);
  const fixed = sanitizeMonitorAudio({ nightMode: true, nightLevel: 'insano', eqEnabled: 1, eqLowDb: 99, eqMidDb: -2 });
  assert.equal(fixed.nightMode, true);
  assert.equal(fixed.nightLevel, 'normal');
  assert.equal(fixed.eqEnabled, false);
  assert.equal(fixed.eqLowDb, 12);
  assert.equal(fixed.eqMidDb, -2);
  assert.equal(fixed.eqHighDb, 0);
});

test('Modo Noite: explosão cai bastante e fala e sons baixos sobem, em todos os níveis', () => {
  for (const level of ['soft', 'normal', 'strong'] as NightLevel[]) {
    const s = nightSettings(level);
    const loud = nightOutputDb(0, s); // explosão no máximo
    const speech = nightOutputDb(-24, s); // conversa normal
    const quiet = nightOutputDb(-45, s); // som ambiente baixo
    assert.ok(loud < -8, `${level}: pico saiu a ${loud.toFixed(1)} dB`);
    assert.ok(quiet > -45, `${level}: som baixo não subiu`);
    // A distância entre o mais alto e a conversa encolhe
    assert.ok(loud - speech < 0 - -24, `${level}: o contraste não diminuiu`);
    // Nada passa do zero digital (estouro)
    assert.ok(loud <= 0);
  }
});

test('níveis mais fortes comprimem mais', () => {
  const peak = (l: NightLevel) => nightOutputDb(0, nightSettings(l)) - nightOutputDb(-40, nightSettings(l));
  assert.ok(peak('strong') < peak('normal'));
  assert.ok(peak('normal') < peak('soft'));
});

test('o compressor nunca inventa som: a curva não desce quando a entrada sobe', () => {
  for (const level of ['soft', 'normal', 'strong'] as NightLevel[]) {
    const s = nightSettings(level);
    let prev = -Infinity;
    for (let db = -80; db <= 0; db += 1) {
      const out = nightOutputDb(db, s);
      assert.ok(out >= prev - 1e-9, `${level}: curva caiu em ${db} dB`);
      prev = out;
    }
  }
});

test('no Latência Zero só o Modo Noite sai; o EQ continua e só liga quando há ajuste', () => {
  const on = { ...DEFAULT_MONITOR_AUDIO, nightMode: true, eqEnabled: true, eqMidDb: 3 };
  assert.deepEqual(monitorChainPlan(on, false), { eq: true, night: true });
  assert.deepEqual(monitorChainPlan(on, true), { eq: true, night: false });
  assert.deepEqual(monitorChainPlan({ ...on, eqMidDb: 0 }, false), { eq: false, night: true });
  assert.deepEqual(monitorChainPlan({ ...on, eqEnabled: false }, false), { eq: false, night: true });
});

test('os presets do EQ respeitam o limite', () => {
  for (const p of EQ_PRESETS) {
    for (const v of [p.low, p.mid, p.high]) assert.equal(clampEqDb(v), v);
  }
});
