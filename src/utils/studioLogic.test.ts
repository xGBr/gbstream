import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCanvasFilterString,
  buildDefaultOverlayResetPatch,
  buildRecordingFileName,
  buildSharpenKernel,
  buildTauriBroadcastPayload,
  calculateGoalProgress,
  clampOverlayPosition,
  classifyPerformanceLoad,
  detectHdrCompatibility,
  detectNativeDisplayResolution,
  estimateRecordingSizeMb,
  evaluateAudioCapturePlan,
  evaluateFrameGenPlan,
  formatAudioSampleRate,
  formatChannelLayoutLabel,
  formatMemoryGb,
  formatStreamerAlertText,
  formatUptime,
  isAppInStandby,
  isElgatoAudioDevice,
  isVirtualAudioCableDevice,
  mapPointerToCanvasPercent,
  maskStreamKey,
  normalizeAudioCapabilities,
  parseRtmpEndpoint,
  pickPreferredVirtualOutput,
  resolveCanvasDimensions,
  resolveOverlayTokens,
  snapRefreshRateHz,
  upsertStreamerOverlayLayer,
  validateBroadcastTargets,
  validateRecordingConfig,
  validateStreamPlatform,
} from './studioLogic';
import type { RecordingConfig, StreamBroadcastConfig, StreamPlatformConfig, TextOverlay } from '../types/studio';

test('formatUptime formats seconds into HH:MM:SS', () => {
  assert.equal(formatUptime(0), '00:00:00');
  assert.equal(formatUptime(65), '00:01:05');
  assert.equal(formatUptime(3661), '01:01:01');
});

test('resolveOverlayTokens replaces capture telemetry and streamer tokens', () => {
  const out = resolveOverlayTokens(
    'HD60 S+ · {{uptime}} · {{fps}} FPS · {{meta_pct}} · {{ultimo_alerta}}',
    {
      uptimeSec: 125,
      fps: 60,
      bitrateKbps: 16000,
      goalPercent: '40%',
      latestAlertText: 'Rafael_SP doou R$ 25,00!',
    }
  );
  assert.equal(
    out,
    'HD60 S+ · 00:02:05 · 60 FPS · 40% · Rafael_SP doou R$ 25,00!'
  );
});

test('clampOverlayPosition keeps coordinates inside safe bounds', () => {
  assert.deepEqual(clampOverlayPosition(-10, 120), { xPercent: 2, yPercent: 95 });
  assert.deepEqual(clampOverlayPosition(12.34, 88.88), { xPercent: 12.3, yPercent: 88.9 });
});

test('validateRecordingConfig validates directory, filename, and bitrate bounds', () => {
  const validConfig: RecordingConfig = {
    outputDir: 'C:\\Videos\\ARACAST',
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
  assert.equal(isElgatoAudioDevice('Interface de áudio digital (USB3.0 Audio) (345f:2131)'), true);
  assert.equal(isElgatoAudioDevice('Microfone (HyperX QuadCast)'), false);
  assert.equal(detectHdrCompatibility(true, true).supported, true);
  assert.equal(detectHdrCompatibility(false, false).supported, false);
});

test('isVirtualAudioCableDevice and pickPreferredVirtualOutput detect VB-Cable, VoiceMeeter and Wave Link', () => {
  assert.equal(isVirtualAudioCableDevice('CABLE Input (VB-Audio Virtual Cable)'), true);
  assert.equal(isVirtualAudioCableDevice('VoiceMeeter Input (VB-Audio VoiceMeeter VAIO)'), true);
  assert.equal(isVirtualAudioCableDevice('Wave Link Stream (Elgato Wave)'), true);
  assert.equal(isVirtualAudioCableDevice('Fones de ouvido (EDIFIER W800BT) (Bluetooth)'), false);

  const selected = pickPreferredVirtualOutput([
    { deviceId: 'default', label: 'Fones de ouvido (EDIFIER W800BT)' },
    { deviceId: 'vbcable-1', label: 'CABLE Input (VB-Audio Virtual Cable)' },
  ]);
  assert.equal(selected?.deviceId, 'vbcable-1');
});

test('calculateGoalProgress, formatStreamerAlertText and upsertStreamerOverlayLayer work cleanly', () => {
  const progress = calculateGoalProgress({
    enabled: true,
    title: 'Meta Switch 2',
    currentBrl: 150,
    targetBrl: 500,
  });
  assert.equal(progress.percent, 30);
  assert.equal(progress.percentLabel, '30%');
  assert.equal(progress.summary, 'Meta Switch 2: R$ 150,00 / R$ 500,00 (30%)');

  assert.equal(
    formatStreamerAlertText({
      id: '1',
      type: 'donation',
      author: 'Ana',
      amountBrl: 20,
      message: 'Boa live!',
      createdAtMs: 1,
    }),
    'Ana doou R$ 20,00: "Boa live!"'
  );

  const base: TextOverlay[] = [
    {
      id: 'ov-donation-goal',
      label: 'Meta',
      text: '{{meta}}',
      visible: false,
      xPercent: 4,
      yPercent: 14,
      fontSize: 18,
      fontFamily: 'Plus Jakarta Sans',
      textColor: '#fff',
      bgColor: '#000',
      bgOpacity: 0.8,
    },
  ];
  const updated = upsertStreamerOverlayLayer(base, { ...base[0], visible: true });
  assert.equal(updated.length, 1);
  assert.equal(updated[0].visible, true);
});

test('buildCanvasFilterString returns none for neutral and CSS filter string for presets', () => {
  assert.equal(buildCanvasFilterString({ brightness: 100, contrast: 100, saturate: 100 }), 'none');
  assert.equal(
    buildCanvasFilterString({ brightness: 96, contrast: 124, saturate: 116 }),
    'brightness(96%) contrast(124%) saturate(116%)'
  );
});

test('maskStreamKey, parseRtmpEndpoint and validateStreamPlatform handle Twitch/YouTube/Kick/TikTok', () => {
  assert.equal(maskStreamKey(''), 'Não configurada');
  assert.equal(maskStreamKey('live_123456_secret99'), 'live••••et99');

  assert.deepEqual(parseRtmpEndpoint('rtmp://a.rtmp.youtube.com/live2'), {
    valid: true,
    protocol: 'rtmp',
    host: 'a.rtmp.youtube.com',
    port: 1935,
  });
  assert.deepEqual(parseRtmpEndpoint('rtmps://fa723fc1b171.global-contribute.live-video.net/app'), {
    valid: true,
    protocol: 'rtmps',
    host: 'fa723fc1b171.global-contribute.live-video.net',
    port: 443,
  });
  assert.equal(parseRtmpEndpoint('https://invalid.url').valid, false);

  const tiktokMissingUrl: StreamPlatformConfig = {
    id: 'tiktok',
    name: 'TikTok LIVE',
    enabled: true,
    rtmpUrl: '',
    streamKey: 'stream-123456',
    channelHandle: '@user',
    streamTitle: 'Live',
    category: 'Gaming',
    clientId: '',
    accessToken: '',
    broadcastId: '',
  };
  assert.equal(validateStreamPlatform(tiktokMissingUrl).valid, false);

  const twitchReady: StreamPlatformConfig = {
    ...tiktokMissingUrl,
    id: 'twitch',
    name: 'Twitch',
    rtmpUrl: 'rtmp://sao01.contribute.live-video.net/app',
    streamKey: 'live_999999_abcdef12345',
  };
  assert.equal(validateStreamPlatform(twitchReady).valid, true);
});

test('validateBroadcastTargets and buildTauriBroadcastPayload enforce target readiness and dimensions', () => {
  const broadcastConfig: StreamBroadcastConfig = {
    encoder: 'h264_nvenc',
    resolution: '1920x1080',
    fps: 60,
    bitrateKbps: 6000,
    audioBitrateKbps: 160,
    includeOverlays: true,
    recordBackup: true,
  };

  const disabledPlatform: StreamPlatformConfig = {
    id: 'youtube',
    name: 'YouTube Live',
    enabled: false,
    rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
    streamKey: 'abcd-efgh-ijkl-mnop',
    channelHandle: '@canal',
    streamTitle: 'Live',
    category: 'Jogos',
    clientId: '',
    accessToken: '',
    broadcastId: '',
  };

  assert.equal(validateBroadcastTargets([disabledPlatform], broadcastConfig).valid, false);

  const activePlatform = { ...disabledPlatform, enabled: true };
  const validCheck = validateBroadcastTargets([activePlatform], broadcastConfig);
  assert.equal(validCheck.valid, true);
  assert.equal(validCheck.readyPlatforms.length, 1);

  const payload = buildTauriBroadcastPayload({
    platforms: [activePlatform],
    broadcastConfig,
    recordingConfig: {
      outputDir: 'C:\\Videos\\ARACAST',
      format: 'mkv',
      filenamePattern: 'Live_{data}',
      qualityPreset: 'high_bitrate',
      bitrateKbps: 16000,
      splitAudioTracks: true,
    },
    audioDelayMs: 15,
  });

  assert.equal(payload.width, 1920);
  assert.equal(payload.height, 1080);
  assert.equal(payload.bitrate_kbps, 6000);
  assert.equal(payload.targets[0].rtmp_url, 'rtmp://a.rtmp.youtube.com/live2');
  assert.equal(payload.recording?.enabled, true);
});

test('classifyPerformanceLoad, formatMemoryGb and {{cpu}}/{{ram}} tokens detect overload cleanly', () => {
  assert.equal(formatMemoryGb(16384), '16.0 GB');

  assert.equal(
    classifyPerformanceLoad({ cpuPercent: 25, memoryPercent: 45, renderFps: 60, targetFps: 60 }).level,
    'normal'
  );
  assert.equal(
    classifyPerformanceLoad({ cpuPercent: 72, memoryPercent: 50, renderFps: 60, targetFps: 60 }).level,
    'elevated'
  );
  assert.equal(
    classifyPerformanceLoad({ cpuPercent: 91, memoryPercent: 60, renderFps: 60, targetFps: 60 }).level,
    'overloaded'
  );
  assert.equal(
    classifyPerformanceLoad({ cpuPercent: 40, memoryPercent: 92, renderFps: 60, targetFps: 60 }).level,
    'overloaded'
  );

  const rendered = resolveOverlayTokens('CPU {{cpu}} · RAM {{ram}} · {{fps}}fps', {
    uptimeSec: 12,
    fps: 60,
    bitrateKbps: 16000,
    cpuPercent: 42,
    memoryPercent: 58,
  });
  assert.equal(rendered, 'CPU 42% · RAM 58% · 60fps');
});

test('buildDefaultOverlayResetPatch restores factory or safe defaults for overlays', () => {
  const factoryList: TextOverlay[] = [
    {
      id: 'ov-capture-header',
      label: 'Status da Captura',
      text: 'Captura · {{fps}} FPS · {{uptime}}',
      visible: false,
      xPercent: 4,
      yPercent: 5,
      fontSize: 18,
      fontFamily: 'JetBrains Mono',
      textColor: '#F4F4F5',
      bgColor: '#09090B',
      bgOpacity: 0.78,
    },
  ];
  const modifiedFactory: TextOverlay = {
    ...factoryList[0],
    xPercent: 72,
    fontSize: 38,
    textColor: '#00FF00',
  };
  const factoryPatch = buildDefaultOverlayResetPatch(modifiedFactory, factoryList);
  assert.equal(factoryPatch.xPercent, 4);
  assert.equal(factoryPatch.fontSize, 18);
  assert.equal(factoryPatch.textColor, '#F4F4F5');

  const customLayer: TextOverlay = {
    id: 'ov-custom-99',
    label: 'Custom',
    text: 'Teste',
    visible: true,
    xPercent: 80,
    yPercent: 85,
    fontSize: 40,
    fontFamily: 'DM Sans',
    textColor: '#FF0000',
    bgColor: '#000000',
    bgOpacity: 0.1,
  };
  const customPatch = buildDefaultOverlayResetPatch(customLayer, factoryList);
  assert.equal(customPatch.xPercent, 8);
  assert.equal(customPatch.fontSize, 20);
  assert.equal(customPatch.bgOpacity, 0.85);
});

test('evaluateFrameGenPlan computes adaptive capping, monitor warnings and latency', () => {
  const base = {
    enabled: true,
    method: 'temporal_blend' as const,
    motionSource: 'optical_flow' as const,
    multiplier: 3 as const,
    performanceMode: false,
    strictPacing: false,
    adaptiveMultiplier: false,
    framePacingRepair: false,
    autoHudLock: true,
    edgeProtection: true,
    motionQuality: 'medium' as const,
  };

  const exceeding = evaluateFrameGenPlan(base, 60, 165);
  assert.equal(exceeding.requestedFps, 180);
  assert.equal(exceeding.exceedsMonitor, true);
  assert.equal(exceeding.recommendedMultiplier, 2);
  assert.ok(exceeding.warningText?.includes('180 fps'));

  const adaptive = evaluateFrameGenPlan({ ...base, adaptiveMultiplier: true }, 60, 165);
  assert.equal(adaptive.exceedsMonitor, false);
  assert.equal(adaptive.outputFps, 165);
  assert.equal(adaptive.warningText, null);

  const disabled = evaluateFrameGenPlan({ ...base, enabled: false }, 60, 144);
  assert.equal(disabled.outputFps, 60);
  assert.equal(disabled.estimatedLatencyMs, 0);

  assert.equal(buildSharpenKernel(0), '0 0 0 0 1 0 0 0 0');
  assert.equal(buildSharpenKernel(100), '0 -0.85 0 -0.85 4.4 -0.85 0 -0.85 0');
});

test('evaluateAudioCapturePlan handles Surround 5.1/7.1, Hi-Res, lossless PCM/FLAC and hardware fallback', () => {
  const highEndCard = normalizeAudioCapabilities({
    deviceLabel: 'HDMI 2.1 Capture Pro',
    maxChannels: 8,
    activeChannels: 8,
    maxSampleRateHz: 192000,
    activeSampleRateHz: 96000,
    maxSampleSizeBits: 24,
    source: 'tauri',
  });
  assert.equal(highEndCard.supportsSurround51, true);
  assert.equal(highEndCard.supportsSurround71, true);
  assert.equal(highEndCard.supportsHiRes96k, true);
  assert.equal(highEndCard.supportsHiRes192k, true);

  const stereoCard = normalizeAudioCapabilities({
    deviceLabel: 'USB3.0 Stereo Capture',
    maxChannels: 2,
    activeChannels: 2,
    maxSampleRateHz: 48000,
    activeSampleRateHz: 48000,
    maxSampleSizeBits: 16,
    source: 'browser',
  });
  assert.equal(stereoCard.supportsSurround51, false);
  assert.equal(stereoCard.supportsHiRes96k, false);

  // Auto layout on 7.1 Hi-Res card unlocks 8ch & PCM 24-bit cleanly in MKV
  const planMaster = evaluateAudioCapturePlan(
    {
      channelLayout: 'auto',
      sampleRateHz: 96000,
      bitDepth: 24,
      recordingCodec: 'pcm_24',
      recordingBitrateKbps: 512,
      directLpcmPassthrough: true,
      headphoneDownmixStereo: true,
    },
    highEndCard,
    'mkv'
  );
  assert.equal(planMaster.effectiveChannels, 8);
  assert.equal(planMaster.effectiveSampleRateHz, 96000);
  assert.equal(planMaster.hardwareStatus, 'supported');
  assert.equal(planMaster.isSurroundActive, true);
  assert.equal(planMaster.estimatedAudioBitrateKbps, 18432);
  assert.equal(planMaster.containerWarning, null);
  assert.equal(planMaster.hardwareWarning, null);

  // Requesting 7.1 + 96kHz + FLAC on a 2ch 48kHz stereo card triggers honest fallback & MP4 container warning
  const planFallback = evaluateAudioCapturePlan(
    {
      channelLayout: 'surround_7_1',
      sampleRateHz: 96000,
      bitDepth: 24,
      recordingCodec: 'flac',
      recordingBitrateKbps: 512,
      directLpcmPassthrough: true,
      headphoneDownmixStereo: true,
    },
    stereoCard,
    'mp4'
  );
  assert.equal(planFallback.hardwareStatus, 'fallback');
  assert.equal(planFallback.effectiveChannels, 2);
  assert.equal(planFallback.effectiveSampleRateHz, 48000);
  assert.equal(planFallback.effectiveBitDepth, 16);
  assert.ok(planFallback.hardwareWarning?.includes('Fallback automático'));
  assert.ok(planFallback.containerWarning?.includes('MKV recomendado'));

  assert.equal(formatChannelLayoutLabel(6), '5.1 Surround (6 ch)');
  assert.equal(formatAudioSampleRate(192000), '192 kHz');
});

test('isAppInStandby returns true only when capture signal, recording, and live stream are all inactive', () => {
  assert.equal(
    isAppInStandby({ hasCaptureSignal: false, isRecording: false, isStreamingLive: false }),
    true
  );
  assert.equal(
    isAppInStandby({ hasCaptureSignal: true, isRecording: false, isStreamingLive: false }),
    false
  );
  assert.equal(
    isAppInStandby({ hasCaptureSignal: false, isRecording: true, isStreamingLive: false }),
    false
  );
  assert.equal(
    isAppInStandby({ hasCaptureSignal: false, isRecording: false, isStreamingLive: true }),
    false
  );
});




