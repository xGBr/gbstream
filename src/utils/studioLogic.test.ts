import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCanvasFilterString,
  buildImageFilterPipeline,
  buildRecordingFileName,
  buildSharpenKernel,
  clampTrimRange,
  classifyPerformanceLoad,
  computeAudioMeterLevel,
  computeCroppedSourceRect,
  computeFacecamRect,
  computeMasterMixLevel,
  computeVuSegmentStates,
  cycleFacecamCorner,
  detectActiveHotkeyPreset,
  detectHdrCompatibility,
  detectNativeDisplayResolution,
  estimateRecordingSizeMb,
  evaluateAudioCapturePlan,
  evaluateFrameGenPlan,
  migrateFrameGenConfig,
  migrateStudioEnhancements,
  evaluateZeroLatencyPlan,
  FACECAM_CORNER_PRESETS,
  findHotkeyConflict,
  formatAudioSampleRate,
  formatCaptureDeviceLabel,
  formatChannelLayoutLabel,
  formatHotkeyFromEvent,
  formatMemoryGb,
  formatUptime,
  gainPercentToDbLabel,
  getFacecamCornerLabel,
  isAppInStandby,
  isCaptureVideoDevice,
  isElgatoAudioDevice,
  isLoopbackAudioInput,
  isSameAudioOutputDevice,
  isVirtualAudioCableDevice,
  mapPointerToCanvasPercent,
  matchHotkeyEvent,
  normalizeAudioCapabilities,
  pickPreferredVirtualOutput,
  renameGalleryFileName,
  resolveCanvasDimensions,
  resolveFilterPresetPatch,
  resolvePreferredCaptureDeviceId,
  resolveSafeCaptureAudioInput,
  snapRefreshRateHz,
  updatePeakHold,
  validateRecordingConfig,
} from './studioLogic';
import {
  DEFAULT_HOTKEY_BINDINGS,
  FILTER_PRESETS,
  HOTKEY_PRESETS,
  DEFAULT_IMAGE_CONFIG,
  IMAGE_PRESET_OPTIONS,
} from './defaultState';
import type { RecordingConfig } from '../types/studio';

test('formatUptime formats seconds into HH:MM:SS', () => {
  assert.equal(formatUptime(0), '00:00:00');
  assert.equal(formatUptime(65), '00:01:05');
  assert.equal(formatUptime(3661), '01:01:01');
});

test('validateRecordingConfig validates directory, filename, and bitrate bounds', () => {
  const validConfig: RecordingConfig = {
    outputDir: 'C:\\Videos\\CapiView',
    format: 'mkv',
    filenamePattern: 'HD60_{data}_{hora}',
    qualityPreset: 'high_bitrate',
    bitrateKbps: 16000,
    splitAudioTracks: true,
  };
  assert.equal(validateRecordingConfig(validConfig).valid, true);
  // pasta vazia = automática (Vídeos\\CapiView): deve poder gravar
  assert.equal(validateRecordingConfig({ ...validConfig, outputDir: '' }).valid, true);
  assert.equal(validateRecordingConfig({ ...validConfig, outputDir: '   ' }).valid, true);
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

test('buildCanvasFilterString returns none for neutral and CSS filter string for presets', () => {
  assert.equal(buildCanvasFilterString({ brightness: 100, contrast: 100, saturate: 100 }), 'none');
  assert.equal(
    buildCanvasFilterString({ brightness: 96, contrast: 124, saturate: 116 }),
    'brightness(96%) contrast(124%) saturate(116%)'
  );
});

test('evaluateFrameGenPlan computes adaptive capping, monitor warnings and latency', () => {
  const base = {
    enabled: true,
    method: 'optical_flow_gpu' as const,
    multiplier: 3 as const,
    performanceMode: false,
    adaptiveMultiplier: false,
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
  assert.equal(exceeding.estimatedLatencyMs, 17);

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
      zeroLatencyMode: false,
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
      zeroLatencyMode: false,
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

test('classifyPerformanceLoad avoids false overload alerts when CPU/RAM are low or in standby', () => {
  // Standby com rAF baixo (ex: janela minimizada / aba em segundo plano) não deve acusar sobrecarga
  const standbyLowFps = classifyPerformanceLoad({
    cpuPercent: 12,
    memoryPercent: 28,
    renderFps: 2,
    targetFps: 60,
    monitorFps: 60,
    isCaptureActive: false,
  });
  assert.equal(standbyLowFps.level, 'normal');

  // Target 144fps num monitor 60Hz renderizando a 60fps reais não deve acusar sobrecarga
  const monitorCapped = classifyPerformanceLoad({
    cpuPercent: 18,
    memoryPercent: 32,
    renderFps: 60,
    targetFps: 144,
    monitorFps: 60,
    isCaptureActive: true,
  });
  assert.equal(monitorCapped.level, 'normal');

  // Queda severa de FPS com CPU e RAM baixos informa "FPS Limitado" em vez de "Sobrecarregado"
  const activeLowResources = classifyPerformanceLoad({
    cpuPercent: 14,
    memoryPercent: 25,
    renderFps: 25,
    targetFps: 60,
    monitorFps: 60,
    isCaptureActive: true,
  });
  assert.equal(activeLowResources.level, 'elevated');
  assert.equal(activeLowResources.label, 'FPS Limitado');

  // Queda severa de FPS combinada com carga real de CPU/RAM acusa Sobrecarregado
  const realOverload = classifyPerformanceLoad({
    cpuPercent: 68,
    memoryPercent: 64,
    renderFps: 28,
    targetFps: 60,
    monitorFps: 60,
    isCaptureActive: true,
  });
  assert.equal(realOverload.level, 'overloaded');
});

test('formatCaptureDeviceLabel strips USB hex IDs and resolvePreferredCaptureDeviceId prioritizes capture cards', () => {
  assert.equal(
    formatCaptureDeviceLabel('Game Capture HD60 S+ (0fd9:006a)', 0),
    'Game Capture HD60 S+'
  );
  assert.equal(
    formatCaptureDeviceLabel('  USB3.0 Capture Video (345f:2131)  ', 1),
    'USB3.0 Capture Video'
  );
  assert.equal(formatCaptureDeviceLabel('', 0), 'Placa / Vídeo USB 1');

  const devices = [
    { deviceId: 'cam-1', label: 'Integrated Webcam' },
    { deviceId: 'cap-1', label: 'Elgato Game Capture HD60 S+' },
  ];
  assert.equal(resolvePreferredCaptureDeviceId(devices), 'cap-1');
  assert.equal(resolvePreferredCaptureDeviceId(devices, 'cam-1'), 'cam-1');
  // Quando o deviceId muda após reset USB, reencontra a placa pelo nome
  assert.equal(
    resolvePreferredCaptureDeviceId(
      [
        { deviceId: 'cam-1', label: 'Integrated Webcam' },
        { deviceId: 'cap-new-usb-id', label: 'Elgato Game Capture HD60 S+' },
      ],
      'cap-old-usb-id',
      'Elgato Game Capture HD60 S+'
    ),
    'cap-new-usb-id'
  );
});

test('computeCroppedSourceRect and computeFacecamRect compute safe video geometry', () => {
  const noCrop = computeCroppedSourceRect(1920, 1080, {
    topPercent: 0,
    bottomPercent: 0,
    leftPercent: 0,
    rightPercent: 0,
  });
  assert.deepEqual(noCrop, { sx: 0, sy: 0, sw: 1920, sh: 1080, hasCrop: false });

  const overscan = computeCroppedSourceRect(1920, 1080, {
    topPercent: 5,
    bottomPercent: 5,
    leftPercent: 10,
    rightPercent: 10,
  });
  assert.equal(overscan.hasCrop, true);
  assert.equal(overscan.sx, 192);
  assert.equal(overscan.sy, 54);
  assert.equal(overscan.sw, 1536);
  assert.equal(overscan.sh, 972);

  const cam = computeFacecamRect(1280, 720, 1920, 1080, {
    enabled: true,
    deviceId: 'cam-1',
    corner: 'bottom-right',
    sizePercent: 25,
    borderRadiusPx: 16,
    mirror: true,
    borderColor: '#F59E0B',
  });
  assert.equal(cam.width, 320);
  assert.equal(cam.height, 180);
  assert.ok(cam.x > 900 && cam.y > 500);
  assert.equal(cam.radius, 16);
});

test('computeAudioMeterLevel calculates silence, nominal level, and clipping accurately', () => {
  const silence = computeAudioMeterLevel(new Float32Array([0, 0, 0, 0]));
  assert.equal(silence.peakPct, 0);
  assert.equal(silence.db, -60);
  assert.equal(silence.clipping, false);

  const hot = computeAudioMeterLevel(new Float32Array([0.5, -0.98, 0.4, -0.5]));
  assert.equal(hot.clipping, true);
  assert.ok(hot.peakPct >= 95);
  assert.ok(hot.db > -1);
});

test('hotkey formatting, matching, presets, and conflict detection work cleanly', () => {
  assert.equal(formatHotkeyFromEvent({ key: 'r', altKey: true }), 'Alt+R');
  assert.equal(formatHotkeyFromEvent({ key: 'm', altKey: true, shiftKey: true }), 'Alt+Shift+M');
  assert.equal(formatHotkeyFromEvent({ key: 'F9' }), 'F9');
  assert.equal(formatHotkeyFromEvent({ key: 'F11' }), 'F11');
  // macOS/international Alt+Key fallback via event.code
  assert.equal(formatHotkeyFromEvent({ key: 'ß', code: 'KeyS', altKey: true }), 'Alt+S');
  assert.equal(formatHotkeyFromEvent({ key: '√', code: 'KeyV', altKey: true }), 'Alt+V');
  assert.equal(formatHotkeyFromEvent({ key: 'a' }), null); // Requires modifier for letters
  assert.equal(matchHotkeyEvent('Alt+R', { key: 'R', altKey: true }), true);
  assert.equal(matchHotkeyEvent('Alt+S', { key: 'ß', code: 'KeyS', altKey: true }), true);
  assert.equal(matchHotkeyEvent('Alt+R', { key: 'r', ctrlKey: true }), false);

  const conflict = findHotkeyConflict(
    DEFAULT_HOTKEY_BINDINGS,
    'takeScreenshot',
    'F9'
  );
  assert.equal(conflict, 'toggleRecording');

  // Every market preset must have 14 unique conflict-free bindings and be detected accurately
  for (const preset of HOTKEY_PRESETS) {
    const entries = Object.entries(preset.bindings);
    assert.equal(
      entries.length,
      Object.keys(DEFAULT_HOTKEY_BINDINGS).length,
      `Preset ${preset.id} should define every action`
    );
    const uniqueBindings = new Set(entries.map(([, v]) => v.toLowerCase()));
    assert.equal(uniqueBindings.size, entries.length, `Preset ${preset.id} must have zero duplicate hotkeys`);
    assert.equal(detectActiveHotkeyPreset(preset.bindings, HOTKEY_PRESETS), preset.id);
  }

  assert.equal(
    detectActiveHotkeyPreset(
      { ...DEFAULT_HOTKEY_BINDINGS, takeScreenshot: 'Alt+P' },
      HOTKEY_PRESETS
    ),
    'custom'
  );
});

test('renameGalleryFileName preserves extension and clampTrimRange enforces safe clip bounds', () => {
  assert.equal(
    renameGalleryFileName('CapiView_Replay_30s.webm', 'Boss Final Zelda'),
    'Boss_Final_Zelda.webm'
  );
  assert.equal(
    renameGalleryFileName('shot.png', 'capa/teste*.png'),
    'capateste.png'
  );

  const range = clampTrimRange(2, 12, 30);
  assert.deepEqual(range, { startSec: 2, endSec: 12, clippedDurationSec: 10 });

  const inverted = clampTrimRange(20, 10, 30);
  assert.equal(inverted.startSec, 20);
  assert.equal(inverted.endSec, 20.5);
});

test('mixer helpers compute dB labels, master mix bus, segmented VU LEDs, and peak hold decay', () => {
  assert.equal(gainPercentToDbLabel(100, false), '0.0 dB');
  assert.equal(gainPercentToDbLabel(0, false), '-∞ dB');
  assert.equal(gainPercentToDbLabel(90, true), '-∞ dB');
  assert.equal(gainPercentToDbLabel(50, false), '-6.0 dB');
  assert.equal(gainPercentToDbLabel(120, false), '+1.6 dB');

  const quietMix = computeMasterMixLevel({
    hdmiPeakPct: 50,
    hdmiDb: -18,
    hdmiMuted: true,
    micPeakPct: 40,
    micDb: -24,
    micActive: false,
  });
  assert.equal(quietMix.masterPeakPct, 0);
  assert.equal(quietMix.masterDb, -60);

  const activeMix = computeMasterMixLevel({
    hdmiPeakPct: 80,
    hdmiDb: -12,
    hdmiMuted: false,
    micPeakPct: 80,
    micDb: -12,
    micActive: true,
    micMuted: false,
  });
  // Two equal -12 dB signals summed in RMS energy yield ~-9.0 dB
  assert.ok(activeMix.masterDb > -10 && activeMix.masterDb < -8);
  assert.equal(activeMix.masterClipping, false);

  const segments = computeVuSegmentStates(50, 80, 20);
  assert.equal(segments.length, 20);
  assert.equal(segments.filter((s) => s.lit).length, 10);
  assert.equal(segments.filter((s) => s.isPeakHold).length, 1);
  assert.equal(segments[0].zone, 'nominal');
  assert.equal(segments[15].zone, 'warn');
  assert.equal(segments[19].zone, 'clip');

  assert.equal(updatePeakHold(40, 75, 4), 75);
  assert.equal(updatePeakHold(75, 30, 4), 71);
  assert.equal(updatePeakHold(2, 0, 5), 0);
});

test('anti-loopback audio helpers block Stereo Mix/default/virtual inputs and same-output duplication', () => {
  assert.equal(isLoopbackAudioInput('Mixagem Estéreo (Realtek Audio)', 'dev-1'), true);
  assert.equal(isLoopbackAudioInput('CABLE Output (VB-Audio Virtual Cable)', 'dev-2'), true);
  assert.equal(isLoopbackAudioInput('VoiceMeeter Out B1', 'dev-3'), true);
  assert.equal(isLoopbackAudioInput('Qualquer Mic', 'default'), true);
  assert.equal(isLoopbackAudioInput('Digital Audio Interface (Game Capture HD60 S+)', 'cap-aud-1'), false);

  assert.equal(isCaptureVideoDevice('Game Capture HD60 S+'), true);
  assert.equal(isCaptureVideoDevice('OBS Virtual Camera'), false);
  assert.equal(isCaptureVideoDevice('Integrated Webcam'), false);

  assert.equal(isSameAudioOutputDevice('default', ''), true);
  assert.equal(isSameAudioOutputDevice('spk-1', 'spk-1'), true);
  assert.equal(isSameAudioOutputDevice('default', 'cable-in-1'), false);

  // Nunca auto-seleciona Stereo Mix, default ou microfone comum quando não há placa de captura
  const pcOnlyInputs = [
    { deviceId: 'default', label: 'Padrão - Mixagem Estéreo (Realtek)' },
    { deviceId: 'mix-1', label: 'Stereo Mix (Realtek High Definition Audio)' },
    { deviceId: 'mic-1', label: 'HyperX QuadCast Microphone' },
    { deviceId: 'vb-1', label: 'CABLE Output (VB-Audio Virtual Cable)' },
  ];
  const noCardResult = resolveSafeCaptureAudioInput(pcOnlyInputs);
  assert.equal(noCardResult.deviceId, null);
  assert.equal(noCardResult.reason, 'none');

  // Rejeita explicitDeviceId legado salvo como 'default' ou Stereo Mix
  const blockedStale = resolveSafeCaptureAudioInput(pcOnlyInputs, {
    explicitDeviceId: 'mix-1',
  });
  assert.equal(blockedStale.deviceId, null);
  assert.equal(blockedStale.reason, 'blocked_loopback');

  // Seleciona automaticamente a placa pelo mesmo groupId físico do vídeo
  const withCaptureCard = [
    ...pcOnlyInputs,
    {
      deviceId: 'cap-uac',
      label: 'Digital Audio Interface (USB3.0 Capture)',
      groupId: 'usb-group-42',
    },
  ];
  const groupMatch = resolveSafeCaptureAudioInput(withCaptureCard, {
    videoGroupId: 'usb-group-42',
  });
  assert.equal(groupMatch.deviceId, 'cap-uac');
  assert.equal(groupMatch.reason, 'group_match');

  // Também seleciona por marca de placa sem groupId
  const brandMatch = resolveSafeCaptureAudioInput(withCaptureCard);
  assert.equal(brandMatch.deviceId, 'cap-uac');
  assert.equal(brandMatch.reason, 'capture_match');
});

test('evaluateZeroLatencyPlan bypasses extra audio buffers when capture card is connected', () => {
  const offPlan = evaluateZeroLatencyPlan({
    enabled: false,
    hasCaptureSignal: true,
    audioDelayMs: 35,
    limiterEnabled: true,
    directLpcmPassthrough: true,
    sampleRateHz: 48000,
  });
  assert.equal(offPlan.status, 'off');
  assert.equal(offPlan.isActive, false);
  assert.equal(offPlan.bypassDelayBuffer, false);
  assert.equal(offPlan.bypassDynamicsLimiter, false);
  assert.equal(offPlan.effectiveDelayMs, 35);

  const armedPlan = evaluateZeroLatencyPlan({
    enabled: true,
    hasCaptureSignal: false,
    audioDelayMs: 20,
    limiterEnabled: true,
    directLpcmPassthrough: false,
    sampleRateHz: 48000,
  });
  assert.equal(armedPlan.status, 'armed');
  assert.equal(armedPlan.isActive, false);
  assert.equal(armedPlan.forceDirectLpcm, true);
  assert.equal(armedPlan.bypassDelayBuffer, false);

  const activePlan = evaluateZeroLatencyPlan({
    enabled: true,
    hasCaptureSignal: true,
    audioDelayMs: 20,
    limiterEnabled: true,
    directLpcmPassthrough: false,
    sampleRateHz: 96000,
  });
  assert.equal(activePlan.status, 'active');
  assert.equal(activePlan.isActive, true);
  assert.equal(activePlan.bypassDelayBuffer, true);
  assert.equal(activePlan.bypassDynamicsLimiter, true);
  assert.equal(activePlan.effectiveDelayMs, 0);
  assert.equal(activePlan.targetCaptureLatencySec, 0.004);
  assert.ok(activePlan.bypassedStages.length >= 3);
});

test('Image filter presets and multi-stage anti-aliasing pipeline resolve accurately', () => {
  assert.equal(FILTER_PRESETS.length, 5);

  const vanillaPatch = resolveFilterPresetPatch('vanilla', FILTER_PRESETS, IMAGE_PRESET_OPTIONS);
  assert.ok(vanillaPatch);
  assert.equal(vanillaPatch.enhancementsPatch.sharpness, 0);
  assert.equal(vanillaPatch.enhancementsPatch.antiAliasing, 'off');
  assert.equal(vanillaPatch.frameGenPatch.enabled, false);
  assert.equal(vanillaPatch.imageConfigPatch.preset, 'original');

  const vanillaPipe = buildImageFilterPipeline({
    sharpness: vanillaPatch.enhancementsPatch.sharpness ?? 0,
    antiAliasing: vanillaPatch.enhancementsPatch.antiAliasing ?? 'off',
    clarityBoost: vanillaPatch.enhancementsPatch.clarityBoost ?? 0,
  });
  assert.equal(vanillaPipe.useSvgFilter, false);
  assert.equal(vanillaPipe.blurStdDeviation, 0);
  assert.equal(vanillaPipe.clarityContrastDeltaPct, 0);

  const off60Patch = resolveFilterPresetPatch('dlss5_off_60fps', FILTER_PRESETS, IMAGE_PRESET_OPTIONS);
  assert.ok(off60Patch);
  assert.equal(off60Patch.preset.label, 'Fiel à Captura 60 FPS');
  assert.equal(off60Patch.frameGenPatch.enabled, false);
  assert.equal(off60Patch.enhancementsPatch.antiAliasing, 'subtle');
  // 60 FPS não pode alterar cor: preset Original e nenhum ganho de contraste/saturação por "clareza"
  assert.equal(off60Patch.imageConfigPatch.preset, 'original');
  assert.deepEqual(
    [off60Patch.imageConfigPatch.brightness, off60Patch.imageConfigPatch.contrast, off60Patch.imageConfigPatch.saturate],
    [100, 100, 100]
  );
  const off60Pipe = buildImageFilterPipeline({
    sharpness: off60Patch.enhancementsPatch.sharpness ?? 0,
    antiAliasing: off60Patch.enhancementsPatch.antiAliasing ?? 'off',
    clarityBoost: off60Patch.enhancementsPatch.clarityBoost ?? 0,
  });
  assert.equal(off60Pipe.clarityContrastDeltaPct, 0);
  assert.equal(off60Pipe.claritySaturateDeltaPct, 0);

  const sharpFgPatch = resolveFilterPresetPatch('dlss5_on', FILTER_PRESETS, IMAGE_PRESET_OPTIONS);
  assert.ok(sharpFgPatch);
  assert.equal(sharpFgPatch.preset.label, 'Nitidez + Frame Gen 2X');
  assert.equal(sharpFgPatch.frameGenPatch.enabled, true);
  assert.equal(sharpFgPatch.frameGenPatch.multiplier, 2);
  assert.equal(sharpFgPatch.imageConfigPatch.preset, 'original');

  const lvl2AaPatch = resolveFilterPresetPatch('dlss_lvl2_aa', FILTER_PRESETS, IMAGE_PRESET_OPTIONS);
  assert.ok(lvl2AaPatch);
  assert.equal(lvl2AaPatch.preset.label, 'Nitidez Alta + Antisserrilhado');
  assert.equal(lvl2AaPatch.enhancementsPatch.antiAliasing, 'strong');
  assert.equal(lvl2AaPatch.frameGenPatch.enabled, true);

  const lvl2AaPipe = buildImageFilterPipeline({
    sharpness: lvl2AaPatch.enhancementsPatch.sharpness ?? 0,
    antiAliasing: lvl2AaPatch.enhancementsPatch.antiAliasing ?? 'off',
    clarityBoost: lvl2AaPatch.enhancementsPatch.clarityBoost ?? 0,
  });
  assert.equal(lvl2AaPipe.useSvgFilter, true);
  assert.ok(lvl2AaPipe.blurStdDeviation >= 0.6);
  assert.equal(lvl2AaPipe.aaLabel, 'Suavização forte');
  assert.ok(lvl2AaPipe.clarityContrastDeltaPct > 0);
});

test('o padrão é fiel à captura e a expansão RGB limitado→total mapeia 16→0 e 235→255', () => {
  assert.equal(
    buildCanvasFilterString(DEFAULT_IMAGE_CONFIG),
    'none'
  );
  const full = IMAGE_PRESET_OPTIONS.find((p) => p.id === 'full_range');
  assert.ok(full);
  const b = full.brightness / 100;
  const c = full.contrast / 100;
  const map = (code: number) => Math.round(255 * (((code / 255) * b - 0.5) * c + 0.5));
  assert.ok(Math.abs(map(16) - 0) <= 1, `preto: ${map(16)}`);
  assert.ok(Math.abs(map(235) - 255) <= 2, `branco: ${map(235)}`);
  assert.equal(full.saturate, 100);
});

test('migrateStudioEnhancements converte dlssPreset legado para filterPreset', () => {
  const migrated = migrateStudioEnhancements({ dlssPreset: 'vanilla', sharpness: 30 } as never);
  assert.equal(migrated.filterPreset, 'vanilla');
  assert.equal('dlssPreset' in migrated, false);
  assert.equal(migrated.sharpness, 30);
  assert.equal(migrateStudioEnhancements({ filterPreset: 'dlss_lvl2', dlssPreset: 'vanilla' } as never).filterPreset, 'dlss_lvl2');
});

test('migrateFrameGenConfig remove opções extintas e converte Zero Motion', () => {
  const migrated = migrateFrameGenConfig({
    method: 'optical_flow_gpu',
    motionSource: 'zero_motion',
    strictPacing: true,
    autoHudLock: true,
    multiplier: 3,
  } as never);
  assert.equal(migrated.method, 'temporal_blend');
  assert.equal(migrated.multiplier, 3);
  assert.equal('strictPacing' in migrated, false);
  assert.equal('motionSource' in migrated, false);
});

test('classifyPerformanceLoad: estimativa do navegador nunca marca "Sobrecarregado"', () => {
  // 100% de CPU vindo só do atraso do navegador não pode disparar o alerta
  const fake = classifyPerformanceLoad({
    cpuPercent: 100,
    memoryPercent: 66,
    renderFps: 165,
    targetFps: 113,
    monitorFps: 165,
    isCaptureActive: false,
    trusted: false,
  });
  assert.equal(fake.level, 'normal');
  assert.equal(fake.label, 'Sem leitura do sistema');
  // com leitura real do sistema, 100% continua sendo sobrecarga
  const real = classifyPerformanceLoad({ cpuPercent: 100, memoryPercent: 66, trusted: true });
  assert.equal(real.level, 'overloaded');
  assert.equal(classifyPerformanceLoad({ cpuPercent: 100, memoryPercent: 66 }).level, 'overloaded');
});

import {
  idealCaptureSize,
  readSignalInfo,
  signalCanvasDimensions,
  snapSignalFps,
} from './studioLogic.ts';

test('snapSignalFps aproxima 59.94 e rejeita valores inválidos', () => {
  assert.equal(snapSignalFps(59.94), 60);
  assert.equal(snapSignalFps(29.97), 30);
  assert.equal(snapSignalFps(undefined), 60);
  assert.equal(snapSignalFps(0), 60);
  assert.equal(snapSignalFps(75), 75);
});

test('readSignalInfo só aceita tamanhos plausíveis', () => {
  assert.deepEqual(readSignalInfo({ width: 1920, height: 1080, frameRate: 59.94 }), {
    width: 1920,
    height: 1080,
    fps: 60,
  });
  assert.equal(readSignalInfo({ width: 0, height: 0 }), null);
  assert.equal(readSignalInfo(undefined), null);
});

test('signalCanvasDimensions mantém o sinal e limita acima de 4K', () => {
  assert.deepEqual(signalCanvasDimensions({ width: 1920, height: 1080, fps: 60 }), {
    width: 1920,
    height: 1080,
  });
  const big = signalCanvasDimensions({ width: 7680, height: 4320, fps: 30 });
  assert.deepEqual(big, { width: 3840, height: 2160 });
});

test('idealCaptureSize usa Full HD no automático e o escolhido no manual', () => {
  assert.deepEqual(idealCaptureSize('native'), { width: 1920, height: 1080 });
  assert.deepEqual(idealCaptureSize('2560x1440'), { width: 2560, height: 1440 });
});
