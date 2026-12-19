import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDiagnosticReport, type DiagnosticData } from './diagnostics';

const base: DiagnosticData = {
  appVersion: '0.1.99',
  deviceLabel: 'Game Capture HD60 S+',
  deviceCount: 2,
  signalWidth: 1920,
  signalHeight: 1080,
  signalFps: 60,
  measuredFps: 59,
  targetFps: 60,
  monitorFps: 165,
  canvasWidth: 1920,
  canvasHeight: 1080,
  health: 'ok',
  connected: true,
  frameGenEnabled: false,
  recording: false,
  userAgent: 'Teste/1.0',
  generatedAt: new Date('2026-12-18T12:00:00Z'),
};

test('o diagnóstico traz versão, placa, sinal e FPS medido', () => {
  const text = buildDiagnosticReport(base);
  assert.match(text, /Versão do app: 0\.1\.99/);
  assert.match(text, /Placa: Game Capture HD60 S\+ \(2 dispositivo/);
  assert.match(text, /1920×1080 a 60 fps/);
  assert.match(text, /FPS medido de verdade: 59/);
  assert.match(text, /monitor: 165 Hz/);
  assert.match(text, /Saúde do sinal: ok/);
});

test('sem placa ou sinal o texto continua legível', () => {
  const text = buildDiagnosticReport({
    ...base,
    deviceLabel: null,
    deviceCount: 0,
    signalWidth: null,
    signalHeight: null,
    signalFps: null,
    appVersion: null,
    connected: false,
    health: 'black',
  });
  assert.match(text, /Placa: nenhuma/);
  assert.match(text, /não informado pela placa/);
  assert.match(text, /desconhecida/);
  assert.match(text, /Saúde do sinal: imagem preta/);
});
