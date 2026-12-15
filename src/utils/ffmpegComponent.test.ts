import test from 'node:test';
import assert from 'node:assert/strict';
import {
  availableAv1Encoders,
  describeEncoderFallback,
  describeFfmpegSource,
  describeInstallProgress,
  isAv1Encoder,
  isInstalling,
  type FfmpegStatus,
} from './ffmpegComponent.ts';

const MB = 1024 * 1024;

test('describeInstallProgress mostra porcentagem e tamanho no download', () => {
  const p = describeInstallProgress({ phase: 'downloading', downloaded: 50 * MB, total: 100 * MB, message: '' });
  assert.equal(p.percent, 50);
  assert.match(p.text, /50%/);
  assert.match(p.text, /50\.0 MB de 100 MB/);
  const unknown = describeInstallProgress({ phase: 'downloading', downloaded: 3 * MB, total: 0, message: '' });
  assert.equal(unknown.percent, null);
  assert.match(unknown.text, /3\.0 MB/);
});

test('describeInstallProgress cobre as demais fases e o erro', () => {
  assert.equal(describeInstallProgress({ phase: 'verifying', downloaded: 1, total: 1, message: '' }).percent, 100);
  assert.match(describeInstallProgress({ phase: 'extracting', downloaded: 1, total: 1, message: '' }).text, /Instalando/);
  const err = describeInstallProgress({ phase: 'error', downloaded: 0, total: 0, message: 'sem rede' });
  assert.equal(err.text, 'sem rede');
  assert.equal(describeInstallProgress({ phase: 'idle', downloaded: 0, total: 0, message: '' }).text, '');
});

test('isInstalling só vale durante o trabalho', () => {
  assert.equal(isInstalling(null), false);
  assert.equal(isInstalling({ phase: 'downloading', downloaded: 0, total: 0, message: '' }), true);
  assert.equal(isInstalling({ phase: 'done', downloaded: 0, total: 0, message: '' }), false);
});

test('describeFfmpegSource diz de onde vem o FFmpeg', () => {
  const base: FfmpegStatus = { found: true, path: 'x', version: 'ffmpeg version 9.1-essentials_build-www.gyan.dev Copyright', source: 'componente', canInstall: true, installDir: null };
  assert.equal(describeFfmpegSource(base), 'FFmpeg 9.1-essentials_build-www.gyan.dev · baixado pelo CapiView');
  assert.match(describeFfmpegSource({ ...base, source: 'sistema' }), /instalado no sistema/);
  assert.equal(describeFfmpegSource({ ...base, found: false, source: 'nenhum' }), 'FFmpeg não instalado');
});

test('AV1: só oferece o detectado, e avisa quando a live caiu para H.264', () => {
  assert.equal(isAv1Encoder('av1_nvenc'), true);
  assert.equal(isAv1Encoder('h264_nvenc'), false);
  const list = availableAv1Encoders([
    { codec: 'av1_amf', label: 'AMD' },
    { codec: 'av1_nvenc', label: 'NVIDIA' },
    { codec: 'h264_nvenc', label: 'ignorado' },
  ]);
  assert.deepEqual(list.map((e) => e.codec), ['av1_nvenc', 'av1_amf']);
  assert.equal(describeEncoderFallback('av1_nvenc', 'av1_nvenc'), null);
  assert.equal(describeEncoderFallback('h264_nvenc', 'libx264'), null);
  assert.match(describeEncoderFallback('av1_nvenc', 'libx264') ?? '', /H\.264 \(libx264\)/);
});
