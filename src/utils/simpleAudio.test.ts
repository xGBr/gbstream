import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_AUDIO_QUALITY_CONFIG } from './defaultState';
import { AUDIO_QUALITY_CHOICES, buildOutputChoices, detectAudioQualityChoice } from './simpleAudio';

test('buildOutputChoices coloca o padrão do Windows primeiro e remove duplicatas', () => {
  const choices = buildOutputChoices([
    { deviceId: 'default', label: 'Default - Alto-falantes (Realtek Audio)' },
    { deviceId: 'communications', label: 'Communications - Alto-falantes (Realtek Audio)' },
    { deviceId: 'abc', label: 'Alto-falantes (Realtek Audio)' },
    { deviceId: 'def', label: 'Headset (HyperX Cloud II)' },
    { deviceId: 'tauri:Headset (HyperX Cloud II)', label: 'Headset (HyperX Cloud II) (Padrão)', source: 'tauri' },
    { deviceId: 'ghi', label: 'CABLE Input (VB-Audio)', isVirtualCable: true },
    { deviceId: 'jkl', label: 'LG TV (NVIDIA High Definition Audio)' },
  ]);
  assert.equal(choices[0].deviceId, 'default');
  assert.equal(choices[0].label, 'Padrão do Windows (Alto-falantes (Realtek Audio))');
  assert.deepEqual(
    choices.slice(1).map((c) => c.label),
    ['Alto-falantes (Realtek Audio)', 'Headset (HyperX Cloud II)', 'CABLE Input (VB-Audio)', 'LG TV (NVIDIA High Definition Audio)']
  );
  assert.deepEqual(
    choices.slice(1).map((c) => c.kind),
    ['speaker', 'headset', 'virtual', 'tv']
  );
});

test('buildOutputChoices funciona sem rótulos do sistema', () => {
  const choices = buildOutputChoices([{ deviceId: 'default', label: 'Padrão do Sistema' }]);
  assert.deepEqual(choices, [{ deviceId: 'default', label: 'Padrão do Windows', kind: 'default' }]);
  assert.equal(buildOutputChoices([]).length, 1);
});

test('detectAudioQualityChoice reconhece as opções simples e o padrão atual', () => {
  assert.equal(detectAudioQualityChoice(DEFAULT_AUDIO_QUALITY_CONFIG), 'standard');
  for (const choice of AUDIO_QUALITY_CHOICES) {
    assert.equal(detectAudioQualityChoice({ ...DEFAULT_AUDIO_QUALITY_CONFIG, ...choice.patch }), choice.id);
  }
  assert.equal(
    detectAudioQualityChoice({ ...DEFAULT_AUDIO_QUALITY_CONFIG, recordingCodec: 'opus', recordingBitrateKbps: 768 }),
    null
  );
});
