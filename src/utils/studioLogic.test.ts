import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCanvasFilterString,
  buildRecordingFileName,
  clampOverlayPosition,
  detectHdrCompatibility,
  detectNativeDisplayResolution,
  estimateRecordingSizeMb,
  formatUptime,
  isElgatoAudioDevice,
  mapPointerToCanvasPercent,
  resolveCanvasDimensions,
  resolveOverlayTokens,
  snapRefreshRateHz,
  validateRecordingConfig,
} from './studioLogic';
import type { RecordingConfig } from '../types/studio';

test('formatUptime formats seconds into HH:MM:SS', () => {
  assert.equal(formatUptime(0), '00:00:00');
  assert.equal(formatUptime(65), '00:01:05');
  assert.equal(formatUptime(3661), '01:01:01');
});

test('resolveOverlayTokens replaces capture telemetry tokens', () => {
  const out = resolveOverlayTokens('HD60 S+ · {{uptime}} · {{fps}} FPS · {{bitrate}}', {
    uptimeSec: 125,
    fps: 60,
    bitrateKbps: 16000,
  });
  assert.equal(out, 'HD60 S+ · 00:02:05 · 60 FPS · 16000 kbps');
});

test('clampOverlayPosition keeps coordinates inside safe bounds', () => {
  assert.deepEqual(clampOverlayPosition(-10, 120), { xPercent: 2, yPercent: 95 });
  assert.deepEqual(clampOverlayPosition(12.34, 88.88), { xPercent: 12.3, yPercent: 88.9 });
});

test('validateRecordingConfig validates directory, filename, and bitrate bounds', () => {
  const validConfig: RecordingConfig = {
    outputDir: 'C:\\Videos\\PulseCast',
    format: 'mkv',
    filenamePattern: 'HD60_{data}_{hora}',
    qualityPreset: 'high_bitrate',
    bitrateKbps: 16000,
    splitAudioTracks: true,
  };
  assert.equal(validateRecordingConfig(validConfig).valid, true);
  assert.equal(validateRecordingConfig({ ...validConfig, outputDir: '   ' }).valid, false);
  assert.equal(validateRecordingConfig({ ...validConfig, filenamePattern: 'bad/name' }).valid, false);
  assert.equal(validateRecordingConfig({ ...validConfig, bitrateKbps: 500 }).valid, false);
});

test('buildRecordingFileName formats date, time, and mp4/mkv extension', () => {
  const dt = new Date(2026, 10, 14, 9, 5, 3);
  assert.equal(
    buildRecordingFileName('HD60_{data}_{hora}', 'mp4', dt),
    'HD60_2026-11-14_09-05-03.mp4'
  );
  assert.equal(
    buildRecordingFileName('HD60_{data}_{hora}', 'mkv', dt),
    'HD60_2026-11-14_09-05-03.mkv'
  );
});

test('estimateRecordingSizeMb calculates megabytes accurately', () => {
  assert.equal(estimateRecordingSizeMb(16000, 60, 192), 118.6);
  assert.equal(estimateRecordingSizeMb(16000, 0, 192), 0);
});

test('detectNativeDisplayResolution detects QuadHD with Windows DPI scaling', () => {
  const qhdScaled = detectNativeDisplayResolution(2048, 1152, 1.25);
  assert.deepEqual(qhdScaled, {
    width: 2560,
    height: 1440,
    label: '2560×1440 (QuadHD)',
  });

  const fhd = detectNativeDisplayResolution(1920, 1080, 1);
  assert.deepEqual(fhd, {
    width: 1920,
    height: 1080,
    label: '1920×1080 (Full HD)',
  });
});

test('resolveCanvasDimensions resolves native and explicit capture resolutions', () => {
  const qhd = detectNativeDisplayResolution(2560, 1440, 1);
  assert.deepEqual(resolveCanvasDimensions('native', qhd), { width: 2560, height: 1440 });
  assert.deepEqual(resolveCanvasDimensions('1920x1080', qhd), { width: 1920, height: 1080 });
  assert.deepEqual(resolveCanvasDimensions('2560x1440', qhd), { width: 2560, height: 1440 });
});

test('mapPointerToCanvasPercent accounts for contain letterboxing and cover cropping', () => {
  const containCenter = mapPointerToCanvasPercent(
    1000,
    450,
    { left: 0, top: 0, width: 2000, height: 900 },
    2560,
    1440,
    'contain'
  );
  assert.equal(Math.round(containCenter.xPercent), 50);
  assert.equal(Math.round(containCenter.yPercent), 50);

  const containLeftEdge = mapPointerToCanvasPercent(
    200,
    0,
    { left: 0, top: 0, width: 2000, height: 900 },
    2560,
    1440,
    'contain'
  );
  assert.equal(Math.round(containLeftEdge.xPercent), 0);
  assert.equal(Math.round(containLeftEdge.yPercent), 0);

  const coverTop = mapPointerToCanvasPercent(
    0,
    0,
    { left: 0, top: 0, width: 2000, height: 900 },
    2560,
    1440,
    'cover'
  );
  assert.equal(Math.round(coverTop.xPercent), 0);
  assert.equal(Math.round(coverTop.yPercent), 10);
});

test('snapRefreshRateHz snaps measured monitor frequencies cleanly', () => {
  assert.equal(snapRefreshRateHz(59.94), 60);
  assert.equal(snapRefreshRateHz(143.85), 144);
  assert.equal(snapRefreshRateHz(119.88), 120);
  assert.equal(snapRefreshRateHz(165.1), 165);
  assert.equal(snapRefreshRateHz(NaN), 60);
});

test('isElgatoAudioDevice and detectHdrCompatibility identify devices and HDR state', () => {
  assert.equal(isElgatoAudioDevice('Áudio Digital (Game Capture HD60 S+)'), true);
  assert.equal(isElgatoAudioDevice('Microfone (HyperX QuadCast)'), false);
  assert.equal(detectHdrCompatibility(true, true).supported, true);
  assert.equal(detectHdrCompatibility(false, false).supported, false);
});

test('buildCanvasFilterString returns none for neutral and CSS filter string for presets', () => {
  assert.equal(buildCanvasFilterString({ brightness: 100, contrast: 100, saturate: 100 }), 'none');
  assert.equal(
    buildCanvasFilterString({ brightness: 96, contrast: 124, saturate: 116 }),
    'brightness(96%) contrast(124%) saturate(116%)'
  );
});
