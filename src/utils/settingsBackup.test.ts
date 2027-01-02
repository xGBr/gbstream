import { DEFAULT_MONITOR_AUDIO } from './monitorAudio.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupFileName,
  CAPIVIEW_BACKUP_SCHEMA,
  createSettingsBackupFile,
  parseSettingsBackup,
  sanitizeHotkeyBindings,
  type CapiViewSettingsSnapshot,
} from './settingsBackup';
import { DEFAULT_TRANSLATION_CONFIG } from './gameTranslation';
import {
  DEFAULT_AUDIO_LIMITER_CONFIG,
  DEFAULT_AUDIO_QUALITY_CONFIG,
  DEFAULT_CAPTURE_PROFILE,
  DEFAULT_CONSOLE_PROFILES,
  DEFAULT_FACECAM_CONFIG,
  DEFAULT_FRAME_GEN_CONFIG,
  DEFAULT_HOTKEY_BINDINGS,
  DEFAULT_IMAGE_CONFIG,
  DEFAULT_MIC_CONFIG,
  DEFAULT_RECORDING_CONFIG,
  DEFAULT_STUDIO_ENHANCEMENTS,
  DEFAULT_VIDEO_CROP_CONFIG,
} from './defaultState';

function makeSampleSnapshot(): Required<CapiViewSettingsSnapshot> {
  return {
    recording: {
      recordingConfig: { ...DEFAULT_RECORDING_CONFIG, format: 'mp4', outputDir: 'D:\\Capturas' },
    },
    audio: {
      hdmiGain: 74,
      hdmiMuted: false,
      hdmiMonitor: true,
      selectedAudioInputId: 'usb-elgato-audio',
      selectedAudioOutputId: 'headset-main',
      micConfig: { ...DEFAULT_MIC_CONFIG, enabled: true, gain: 110 },
      audioQuality: { ...DEFAULT_AUDIO_QUALITY_CONFIG, zeroLatencyMode: true },
      audioLimiterConfig: { ...DEFAULT_AUDIO_LIMITER_CONFIG, thresholdDb: -3 },
      monitorAudio: { ...DEFAULT_MONITOR_AUDIO, nightMode: true, nightLevel: 'strong', eqEnabled: true, eqMidDb: 4 },
      audioDelayMs: 25,
    },
    studio: {
      captureProfile: { ...DEFAULT_CAPTURE_PROFILE, resolution: '1920x1080', audioDelayMs: 25 },
      fitMode: 'contain',
      hdrEnabled: true,
      imageConfig: { ...DEFAULT_IMAGE_CONFIG, contrast: 112 },
      frameGenConfig: { ...DEFAULT_FRAME_GEN_CONFIG, enabled: true },
      studioEnhancements: { ...DEFAULT_STUDIO_ENHANCEMENTS, sharpness: 30 },
      consoleProfiles: [...DEFAULT_CONSOLE_PROFILES],
      activeConsoleProfileId: DEFAULT_CONSOLE_PROFILES[0].id,
      cropConfig: { ...DEFAULT_VIDEO_CROP_CONFIG, leftPercent: 2 },
      facecamConfig: { ...DEFAULT_FACECAM_CONFIG, enabled: true, corner: 'top-left' },
      hotkeyBindings: { ...DEFAULT_HOTKEY_BINDINGS, toggleRecording: 'F10' },
      perfOverlayVisible: true,
      translationConfig: {
        ...DEFAULT_TRANSLATION_CONFIG,
        glossary: 'Super Mushroom = Super Cogumelo;',
      },
    },
  };
}

test('buildBackupFileName produces a clean timestamped JSON filename', () => {
  const dt = new Date(2026, 4, 9, 14, 7, 0);
  assert.equal(buildBackupFileName(dt), 'CapiView_Backup_2026-05-09_14-07.json');
});

test('createSettingsBackupFile and parseSettingsBackup round-trip the settings', () => {
  const backup = createSettingsBackupFile({
    snapshot: makeSampleSnapshot(),
    exportedAt: '2026-05-09T14:07:00.000Z',
  });

  assert.equal(backup.schema, CAPIVIEW_BACKUP_SCHEMA);
  assert.deepEqual(backup.categories, ['recording', 'audio', 'studio']);

  const parsed = parseSettingsBackup(JSON.stringify(backup, null, 2));
  assert.equal(parsed.ok, true);
  assert.ok(parsed.backup);
  assert.ok(parsed.summary);
  assert.equal(parsed.summary.hasCustomAudio, true);
  assert.equal(parsed.backup.settings.recording?.recordingConfig.outputDir, 'D:\\Capturas');
  assert.equal(parsed.backup.settings.studio?.facecamConfig.corner, 'top-left');
  assert.equal(parsed.backup.settings.audio?.audioQuality.zeroLatencyMode, true);
  assert.equal(parsed.backup.settings.audio?.hdmiGain, 74);
  // Modo Noite e EQ do monitor voltam como foram salvos
  assert.equal(parsed.backup.settings.audio?.monitorAudio?.nightMode, true);
  assert.equal(parsed.backup.settings.audio?.monitorAudio?.nightLevel, 'strong');
  assert.equal(parsed.backup.settings.audio?.monitorAudio?.eqMidDb, 4);
  assert.equal(parsed.backup.settings.studio?.hotkeyBindings.toggleRecording, 'F10');
  // O glossário pessoal e o estilo da legenda vão no backup
  assert.equal(
    parsed.backup.settings.studio?.translationConfig?.glossary,
    'Super Mushroom = Super Cogumelo;'
  );
});

test('backup sem tradução (versões antigas) continua abrindo', () => {
  const snapshot = makeSampleSnapshot();
  delete snapshot.studio.translationConfig;
  const backup = createSettingsBackupFile({ snapshot, exportedAt: '2026-05-09T14:07:00.000Z' });
  const parsed = parseSettingsBackup(JSON.stringify(backup));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.backup?.settings.studio?.translationConfig, undefined);
});

test('createSettingsBackupFile exports only the chosen categories', () => {
  const backup = createSettingsBackupFile({
    snapshot: makeSampleSnapshot(),
    categories: ['audio'],
  });
  assert.deepEqual(backup.categories, ['audio']);
  assert.equal(backup.settings.recording, undefined);
  assert.equal(backup.settings.studio, undefined);
  assert.ok(backup.settings.audio);
});

test('backups antigos (v1) abrem: transmissão e sobreposições são descartadas, gravação e facecam ficam', () => {
  const legacy = {
    schema: CAPIVIEW_BACKUP_SCHEMA,
    version: 1,
    app: 'CapiView',
    exportedAt: '2026-05-09T14:07:00.000Z',
    includesSecrets: true,
    categories: ['overlays', 'streaming', 'audio', 'studio'],
    settings: {
      overlays: {
        overlays: [{ id: 'ov-1', text: 'Live' }],
        donationGoal: { enabled: true },
        facecamConfig: { ...DEFAULT_FACECAM_CONFIG, enabled: true, corner: 'bottom-left' },
      },
      streaming: {
        streamPlatforms: [{ id: 'twitch', streamKey: 'live_secret_12345', enabled: true }],
        streamBroadcastConfig: { encoder: 'h264_nvenc' },
        recordingConfig: { ...DEFAULT_RECORDING_CONFIG, format: 'mp4', outputDir: 'E:\\Gravacoes' },
      },
      audio: makeSampleSnapshot().audio,
      studio: {
        ...makeSampleSnapshot().studio,
        hotkeyBindings: {
          ...DEFAULT_HOTKEY_BINDINGS,
          toggleLiveStream: 'Alt+L',
          sceneBrb: 'Alt+3',
          toggleRecording: 'F10',
        },
      },
    },
  };
  const parsed = parseSettingsBackup(JSON.stringify(legacy));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.backup?.categories, ['recording', 'audio', 'studio']);
  assert.equal(parsed.backup?.settings.recording?.recordingConfig.outputDir, 'E:\\Gravacoes');
  assert.equal(parsed.backup?.settings.studio?.hotkeyBindings.toggleRecording, 'F10');
  const bindings = parsed.backup?.settings.studio?.hotkeyBindings as Record<string, string>;
  assert.equal('toggleLiveStream' in bindings, false);
  assert.equal('sceneBrb' in bindings, false);
  const json = JSON.stringify(parsed.backup);
  assert.equal(json.includes('live_secret_12345'), false);
  assert.equal('includesSecrets' in (parsed.backup ?? {}), false);
});

test('sanitizeHotkeyBindings ignora ações removidas e completa as que faltam', () => {
  const merged = sanitizeHotkeyBindings({ toggleRecording: 'F7', toggleLiveStream: 'Alt+L', takeScreenshot: 42 });
  assert.equal(merged.toggleRecording, 'F7');
  assert.equal(merged.takeScreenshot, DEFAULT_HOTKEY_BINDINGS.takeScreenshot);
  assert.equal('toggleLiveStream' in merged, false);
  assert.deepEqual(sanitizeHotkeyBindings(null), DEFAULT_HOTKEY_BINDINGS);
});

test('parseSettingsBackup rejects corrupted, empty, non-CapiView, or future-version JSON cleanly', () => {
  assert.equal(parseSettingsBackup('').ok, false);
  assert.equal(parseSettingsBackup('{broken json').ok, false);
  assert.equal(parseSettingsBackup(JSON.stringify({ hello: 'world' })).ok, false);
  assert.equal(
    parseSettingsBackup(
      JSON.stringify({
        schema: CAPIVIEW_BACKUP_SCHEMA,
        version: 99,
        settings: {},
      })
    ).ok,
    false
  );
  assert.equal(
    parseSettingsBackup(
      JSON.stringify({
        schema: CAPIVIEW_BACKUP_SCHEMA,
        version: 1,
        settings: {},
      })
    ).ok,
    false
  );
});
