import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DEFAULT_HOTKEY_BINDINGS } from './defaultState';
import {
  DEFAULT_SYSTEM_OPTIONS,
  buildGlobalHotkeyEntries,
  sanitizeSystemOptions,
  stepVolume,
} from './systemOptions';

describe('opções do sistema', () => {
  test('valores inválidos voltam ao padrão e os válidos são mantidos', () => {
    assert.deepEqual(sanitizeSystemOptions(null), DEFAULT_SYSTEM_OPTIONS);
    assert.deepEqual(sanitizeSystemOptions({ keepAwake: 'sim', alwaysOnTop: true }), {
      keepAwake: true,
      alwaysOnTop: true,
      globalHotkeys: false,
      autoProfile: true,
    });
  });

  test('o Wake Lock vem ligado e os atalhos globais vêm desligados', () => {
    assert.equal(DEFAULT_SYSTEM_OPTIONS.keepAwake, true);
    assert.equal(DEFAULT_SYSTEM_OPTIONS.globalHotkeys, false);
    assert.equal(DEFAULT_SYSTEM_OPTIONS.autoProfile, true, 'sem perfil marcado com Auto, não muda nada');
  });

  test('atalhos globais não incluem ações de tela cheia ou conexão', () => {
    const ids = buildGlobalHotkeyEntries(DEFAULT_HOTKEY_BINDINGS).map((e) => e.id);
    assert.ok(ids.includes('toggleRecording'));
    assert.ok(ids.includes('volumeUp'));
    assert.ok(!ids.includes('toggleFullscreen'));
    assert.ok(!ids.includes('toggleCaptureConnection'));
  });

  test('teclas repetidas ou vazias não entram', () => {
    const entries = buildGlobalHotkeyEntries({
      ...DEFAULT_HOTKEY_BINDINGS,
      toggleRecording: 'F9',
      takeScreenshot: 'f9',
      toggleHdmiMute: '  ',
    });
    const ids = entries.map((e) => e.id);
    assert.ok(ids.includes('toggleRecording'));
    assert.ok(!ids.includes('takeScreenshot'));
    assert.ok(!ids.includes('toggleHdmiMute'));
  });

  test('volume nunca sai de 0 a 100', () => {
    assert.equal(stepVolume(98, 5), 100);
    assert.equal(stepVolume(3, -5), 0);
    assert.equal(stepVolume(50, 5), 55);
    assert.equal(stepVolume(Number.NaN, 5), 5);
  });
});
