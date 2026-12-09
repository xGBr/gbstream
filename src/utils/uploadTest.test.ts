import assert from 'node:assert/strict';
import test from 'node:test';
import { computeUploadKbps, recommendBroadcastSettings } from './uploadTest';

test('recommendBroadcastSettings escolhe perfil que cabe no upload medido', () => {
  assert.deepEqual(recommendBroadcastSettings(3700).label, '720p60');
  assert.ok(recommendBroadcastSettings(3700).bitrateKbps <= 3700 * 0.8);
  assert.equal(recommendBroadcastSettings(20000).label, '1080p60');
  assert.equal(recommendBroadcastSettings(20000).bitrateKbps, 8000);
  assert.equal(recommendBroadcastSettings(8000).label, '1080p30');
  assert.equal(recommendBroadcastSettings(1500).label, '720p30');
  assert.ok(recommendBroadcastSettings(0).bitrateKbps >= 1000);
});

test('computeUploadKbps ignora a primeira amostra', () => {
  // 1 MB em 1000 ms = 8000 kbps; a primeira (lenta) é descartada
  assert.equal(
    computeUploadKbps([{ bytes: 100_000, ms: 4000 }, { bytes: 1_000_000, ms: 1000 }, { bytes: 1_000_000, ms: 1000 }]),
    8000
  );
  assert.equal(computeUploadKbps([]), 0);
});
