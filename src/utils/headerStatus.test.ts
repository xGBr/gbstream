import assert from 'node:assert/strict';
import test from 'node:test';
import { describeAudioFormat, formatSignalShort, formatStorage } from './headerStatus';

test('formatSignalShort mostra altura e taxa do sinal', () => {
  assert.equal(formatSignalShort(1080, 60), '1080p60');
  assert.equal(formatSignalShort(1440, 59.94), '1440p60');
  assert.equal(formatSignalShort(720, 0), '720p');
  assert.equal(formatSignalShort(0, 60), '');
});

test('formatStorage arredonda o espaço livre para leitura rápida', () => {
  const gb = 1024 ** 3;
  assert.equal(formatStorage(242 * gb), '242 GB');
  assert.equal(formatStorage(4.25 * gb), '4,3 GB');
  assert.equal(formatStorage(2048 * gb), '2,0 TB');
  assert.equal(formatStorage(-1), '');
  assert.equal(formatStorage(Number.NaN), '');
});

const unprobed = { probed: false, activeChannels: 0, activeSampleRateHz: 0 };

test('describeAudioFormat usa o configurado enquanto a placa não foi medida', () => {
  assert.equal(describeAudioFormat({ channelLayout: 'stereo_2_0', sampleRateHz: 48000 }, unprobed), 'Stereo 48 kHz');
  assert.equal(describeAudioFormat({ channelLayout: 'surround_5_1', sampleRateHz: 96000 }, unprobed), '5.1 96 kHz');
  assert.equal(describeAudioFormat({ channelLayout: 'auto', sampleRateHz: 48000 }, unprobed), 'Stereo 48 kHz');
});

test('describeAudioFormat prefere o que a placa realmente entrega', () => {
  const probed = { probed: true, activeChannels: 6, activeSampleRateHz: 48000 };
  assert.equal(describeAudioFormat({ channelLayout: 'auto', sampleRateHz: 96000 }, probed), '5.1 48 kHz');
});
