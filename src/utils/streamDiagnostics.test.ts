import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiagnosticLogFileName,
  buildStreamDiagnosticReport,
  createStreamLogEntry,
  redactSensitiveSecrets,
} from './streamDiagnostics';
import {
  DEFAULT_AUDIO_QUALITY_CONFIG,
  DEFAULT_CAPTURE_PROFILE,
  DEFAULT_STREAM_BROADCAST_CONFIG,
  DEFAULT_STREAM_PLATFORMS,
} from './defaultState';

test('redactSensitiveSecrets masks explicit keys, Twitch/Kick patterns, OAuth tokens, and RTMP URLs', () => {
  const secretKey = 'ab12-cd34-ef56-gh78';
  const raw = [
    `[cmd] ffmpeg -f flv rtmp://sae10.contribute.live-video.net/app/live_9988776655_secret1234`,
    `[cmd] ffmpeg -f flv rtmp://a.rtmp.youtube.com/live2/${secretKey}`,
    `[auth] token=oauth:supersecrettoken999 key=sk_kick_abcdef123456`,
    `[url] rtmps://live.example.com/app/mykey9876?token=supersecret`,
  ].join('\n');

  const redacted = redactSensitiveSecrets(raw, [secretKey]);

  assert.equal(redacted.includes('live_9988776655_secret1234'), false);
  assert.equal(redacted.includes(secretKey), false);
  assert.equal(redacted.includes('supersecrettoken999'), false);
  assert.equal(redacted.includes('sk_kick_abcdef123456'), false);
  assert.equal(redacted.includes('token=supersecret'), false);
  assert.equal(redacted.includes('****1234'), true);
  assert.equal(redacted.includes('****gh78'), true);
  assert.equal(redacted.includes('?[REDACTED]'), true);
});

test('buildStreamDiagnosticReport includes sanitized config, frontend events, and native FFmpeg log', () => {
  const platforms = DEFAULT_STREAM_PLATFORMS.map((p) =>
    p.id === 'twitch'
      ? {
          ...p,
          enabled: true,
          streamKey: 'live_1122334455_mykey9999',
          accessToken: 'oauth:secret_twitch_token_xyz',
        }
      : p
  );

  const report = buildStreamDiagnosticReport({
    generatedAt: new Date('2026-12-05T18:30:00.000Z'),
    isTauriEnv: true,
    ffmpegAvailable: true,
    userAgent: 'CapiView-Test/1.0',
    screenInfo: '1920x1080',
    hasCaptureSignal: true,
    screenShareActive: false,
    facecamEnabled: true,
    isStreamingLive: false,
    streamError: 'FFmpeg encerrou (exit code: 1): erro simulado',
    streamStatusMessage: null,
    captureProfile: DEFAULT_CAPTURE_PROFILE,
    audioQuality: DEFAULT_AUDIO_QUALITY_CONFIG,
    broadcastConfig: DEFAULT_STREAM_BROADCAST_CONFIG,
    platforms,
    targetDiagnostics: {
      twitch: {
        id: 'twitch',
        reachable: true,
        protocol: 'rtmp',
        host: 'sae10.contribute.live-video.net',
        port: 1935,
        latencyMs: 42,
        detail: 'OK',
      },
    },
    frontendLogs: [
      createStreamLogEntry(
        'INFO',
        'live',
        'MediaRecorder iniciado (mime=video/webm;codecs=vp8,opus)',
        new Date('2026-12-05T18:29:55.000Z')
      ),
      createStreamLogEntry(
        'ERROR',
        'ffmpeg',
        'Erro ao enviar para rtmp://sae10.contribute.live-video.net/app/live_1122334455_mykey9999',
        new Date('2026-12-05T18:29:58.000Z')
      ),
    ],
    nativeBackendLog:
      '[init] FFmpeg binário: C:\\Program Files\\CapiView\\resources\\ffmpeg.exe\n[ffmpeg] Error line',
  });

  assert.equal(report.includes('CAPIVIEW — RELATÓRIO DE DIAGNÓSTICO DE TRANSMISSÃO'), true);
  assert.equal(report.includes('Desktop Nativo (Tauri + FFmpeg)'), true);
  assert.equal(report.includes('live_1122334455_mykey9999'), false);
  assert.equal(report.includes('secret_twitch_token_xyz'), false);
  assert.equal(report.includes('OK (42ms · rtmp://sae10.contribute.live-video.net:1935)'), true);
  assert.equal(report.includes('MediaRecorder iniciado'), true);
  assert.equal(report.includes('[init] FFmpeg binário:'), true);
  assert.equal(report.includes('undefined'), false);
});

test('buildDiagnosticLogFileName returns a clean timestamped .txt filename', () => {
  const filename = buildDiagnosticLogFileName(new Date(2026, 11, 5, 16, 5, 9));
  assert.equal(filename, 'capiview-log-transmissao-2026-12-05_16-05-09.txt');
});
