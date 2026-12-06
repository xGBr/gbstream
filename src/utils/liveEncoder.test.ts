import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdaptiveBitrateState, stepAdaptiveBitrate } from './adaptiveBitrate.ts';
import { flvAudioTag, flvVideoTag } from './flvMuxer.ts';

test('bitrate dinâmico reduz com fila, respeita o piso e se recupera', () => {
  let state = createAdaptiveBitrateState(6000);
  state = stepAdaptiveBitrate(state, 1.5);
  assert.equal(state.currentKbps, 4500);
  state = stepAdaptiveBitrate(state, 1.5);
  assert.equal(state.currentKbps, 4500, 'espera antes de cortar de novo');
  for (let i = 0; i < 60; i += 1) state = stepAdaptiveBitrate(state, 5);
  assert.equal(state.currentKbps, 2100);
  assert.equal(state.dropping, true);
  for (let i = 0; i < 400; i += 1) state = stepAdaptiveBitrate(state, 0);
  assert.equal(state.currentKbps, 6000);
  assert.equal(state.dropping, false);
});

test('tags FLV carregam tamanho, timestamp estendido e PreviousTagSize', () => {
  const tag = flvVideoTag(new Uint8Array([1, 2, 3]), true, 0x01020304);
  assert.deepEqual([...tag.slice(0, 11)], [9, 0, 0, 8, 2, 3, 4, 1, 0, 0, 0]);
  assert.equal(tag[11], 0x17);
  assert.equal(new DataView(tag.buffer).getUint32(tag.length - 4), 19);
  assert.deepEqual([...flvAudioTag(new Uint8Array([7]), 0).slice(11, 14)], [0xaf, 1, 7]);
});

test('com upload limitado, vai direto ao bitrate sustentável e não volta a estourar', () => {
  const capacity = 3700;
  const audio = 160;
  let state = createAdaptiveBitrateState(6000);
  let queuedKbit = 0;
  const history: number[] = [];
  for (let second = 0; second < 150; second += 1) {
    queuedKbit += state.dropping ? audio : state.currentKbps + audio;
    const drained = Math.min(queuedKbit, capacity);
    queuedKbit -= drained;
    state = stepAdaptiveBitrate(state, queuedKbit / (state.currentKbps + audio), drained, audio);
    history.push(state.currentKbps);
  }
  assert.ok(Math.min(...history) >= 2900, `caiu demais: ${Math.min(...history)}`);
  assert.ok(state.currentKbps + audio < capacity, 'permanece abaixo da capacidade');
  assert.ok(queuedKbit === 0, 'fila esvaziada');
});
