import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupFileName,
  CAPIVIEW_BACKUP_SCHEMA,
  createSettingsBackupFile,
  parseSettingsBackup,
  type CapiViewSettingsSnapshot,
} from './settingsBackup';
import {
  DEFAULT_AUDIO_LIMITER_CONFIG,
  DEFAULT_AUDIO_QUALITY_CONFIG,
  DEFAULT_CAPTURE_PROFILE,
  DEFAULT_CHAT_ALERT_CONFIG,
  DEFAULT_CONSOLE_PROFILES,
  DEFAULT_DONATION_GOAL,
  DEFAULT_FACECAM_CONFIG,
  DEFAULT_FRAME_GEN_CONFIG,
  DEFAULT_HOTKEY_BINDINGS,
  DEFAULT_IMAGE_CONFIG,
  DEFAULT_MIC_CONFIG,
  DEFAULT_OVERLAYS,
  DEFAULT_RECORDING_CONFIG,
  DEFAULT_STREAMER_ALERTS,
  DEFAULT_STREAM_BROADCAST_CONFIG,
  DEFAULT_STREAM_PLATFORMS,
  DEFAULT_STUDIO_ENHANCEMENTS,
  DEFAULT_VIDEO_CROP_CONFIG,
} from './defaultState';

function makeSampleSnapshot(): Required<CapiViewSettingsSnapshot> {
  return {
    overlays: {
      overlays: [
        {
          ...DEFAULT_OVERLAYS[0],
          text: 'Live do PC Novo · {{fps}} FPS',
          visible: true,
        },
      ],
      overlaysHidden: false,
      donationGoal: { ...DEFAULT_DONATION_GOAL, currentBrl: 250, targetBrl: 600 },
      chatAlertConfig: { ...DEFAULT_CHAT_ALERT_CONFIG, enabled: true },
      streamerAlerts: [...DEFAULT_STREAMER_ALERTS],
      facecamConfig: { ...DEFAULT_FACECAM_CONFIG, enabled: true, corner: 'top-left' },
    },
    streaming: {
      streamPlatforms: DEFAULT_STREAM_PLATFORMS.map((p) =>
        p.id === 'twitch'
          ? {
              ...p,
              enabled: true,
              streamKey: 'live_secret_12345',
              accessToken: 'oauth_token_abc',
              clientId: 'client_xyz',
            }
          : { ...p }
      ),
      streamBroadcastConfig: { ...DEFAULT_STREAM_BROADCAST_CONFIG, bitrateKbps: 8000 },
      recordingConfig: { ...DEFAULT_RECORDING_CONFIG, format: 'mp4', outputDir: 'D:\\Capturas' },
    },
    audio: {
      hdmiGain: 74,
      hdmiMuted: false,
      hdmiMonitor: true,
      selectedAudioInputId: 'usb-elgato-audio',
      selectedAudioOutputId: 'headset-main',
      micConfig: { ...DEFAULT_MIC_CONFIG, enabled: true, gain: 110 },
      shareConfig: { enabled: true, mode: 'stream', outputId: 'vb-cable', gain: 92 },
      audioQuality: { ...DEFAULT_AUDIO_QUALITY_CONFIG, zeroLatencyMode: true },
      audioLimiterConfig: { ...DEFAULT_AUDIO_LIMITER_CONFIG, thresholdDb: -3 },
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
      hotkeyBindings: { ...DEFAULT_HOTKEY_BINDINGS, toggleRecording: 'F10' },
      telemetrySidebarOpen: false,
      perfOverlayVisible: true,
    },
  };
}

test('buildBackupFileName produces a clean timestamped JSON filename', () => {
  const dt = new Date(2026, 4, 9, 14, 7, 0);
  assert.equal(buildBackupFileName(dt), 'CapiView_Backup_2026-05-09_14-07.json');
});

test('createSettingsBackupFile and parseSettingsBackup round-trip full settings with secrets', () => {
  const snapshot = makeSampleSnapshot();
  const backup = createSettingsBackupFile({
    snapshot,
    includeSecrets: true,
    exportedAt: '2026-05-09T14:07:00.000Z',
  });

  assert.equal(backup.schema, CAPIVIEW_BACKUP_SCHEMA);
  assert.equal(backup.includesSecrets, true);
  assert.deepEqual(backup.categories, ['overlays', 'streaming', 'audio', 'studio']);

  const parsed = parseSettingsBackup(JSON.stringify(backup, null, 2));
  assert.equal(parsed.ok, true);
  assert.ok(parsed.backup);
  assert.ok(parsed.summary);
  assert.equal(parsed.summary.overlayCount, 1);
  assert.equal(parsed.summary.configuredPlatformCount, 1);
  assert.equal(parsed.summary.enabledPlatformCount, 1);
  assert.equal(parsed.summary.hasCustomAudio, true);
  assert.equal(parsed.backup.settings.overlays?.overlays[0].text, 'Live do PC Novo · {{fps}} FPS');
  assert.equal(parsed.backup.settings.overlays?.facecamConfig.corner, 'top-left');
  assert.equal(
    parsed.backup.settings.streaming?.streamPlatforms.find((p) => p.id === 'twitch')?.streamKey,
    'live_secret_12345'
  );
  assert.equal(parsed.backup.settings.audio?.audioQuality.zeroLatencyMode, true);
  assert.equal(parsed.backup.settings.audio?.hdmiGain, 74);
  assert.equal(parsed.backup.settings.studio?.hotkeyBindings.toggleRecording, 'F10');
});

test('createSettingsBackupFile redacts stream keys when includeSecrets is false without mutating input', () => {
  const snapshot = makeSampleSnapshot();
  const backup = createSettingsBackupFile({
    snapshot,
    categories: ['streaming', 'audio'],
    includeSecrets: false,
  });

  assert.equal(backup.includesSecrets, false);
  assert.deepEqual(backup.categories, ['streaming', 'audio']);
  assert.equal(backup.settings.overlays, undefined);
  assert.equal(backup.settings.studio, undefined);

  const twitchExported = backup.settings.streaming?.streamPlatforms.find((p) => p.id === 'twitch');
  assert.equal(twitchExported?.streamKey, '');
  assert.equal(twitchExported?.accessToken, '');
  assert.equal(twitchExported?.clientId, '');

  // Input snapshot permanece intacto
  assert.equal(
    snapshot.streaming.streamPlatforms.find((p) => p.id === 'twitch')?.streamKey,
    'live_secret_12345'
  );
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
