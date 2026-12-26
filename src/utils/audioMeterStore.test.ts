import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INITIAL_AUDIO_METER_LEVELS } from './defaultState.ts';
import {
  getAudioMeterLevels,
  hasAudioMeterListeners,
  publishAudioMeterLevels,
  subscribeAudioMeter,
} from './audioMeterStore.ts';

test('só quem assina é avisado, e sem assinantes o medidor sabe que pode parar', () => {
  assert.equal(hasAudioMeterListeners(), false);
  let calls = 0;
  const unsubscribe = subscribeAudioMeter(() => {
    calls += 1;
  });
  assert.equal(hasAudioMeterListeners(), true);

  const next = { ...INITIAL_AUDIO_METER_LEVELS, hdmiPeakPct: 42, active: true };
  publishAudioMeterLevels(next);
  assert.equal(calls, 1);
  assert.equal(getAudioMeterLevels().hdmiPeakPct, 42);

  publishAudioMeterLevels(next); // o mesmo objeto não avisa de novo
  assert.equal(calls, 1);

  unsubscribe();
  assert.equal(hasAudioMeterListeners(), false);
  publishAudioMeterLevels(INITIAL_AUDIO_METER_LEVELS);
  assert.equal(calls, 1);
});
