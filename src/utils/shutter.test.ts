import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHUTTER_SOUND_STORAGE_KEY,
  isShutterSoundEnabled,
  setShutterSoundEnabled,
} from './shutter';

function withStorage(initial: Record<string, string>, fn: () => void) {
  const store = { ...initial };
  const g = globalThis as unknown as { window?: unknown };
  const prev = g.window;
  g.window = {
    localStorage: {
      getItem: (k: string) => (k in store ? store[k] : null),
      setItem: (k: string, v: string) => void (store[k] = v),
    },
  };
  try {
    fn();
  } finally {
    g.window = prev;
  }
  return store;
}

test('o som do print vem ligado por padrão', () => {
  withStorage({}, () => assert.equal(isShutterSoundEnabled(), true));
});

test('desligar e religar o som guarda a escolha', () => {
  const store = withStorage({}, () => {
    setShutterSoundEnabled(false);
    assert.equal(isShutterSoundEnabled(), false);
    setShutterSoundEnabled(true);
    assert.equal(isShutterSoundEnabled(), true);
  });
  assert.equal(store[SHUTTER_SOUND_STORAGE_KEY], '1');
});

test('sem armazenamento disponível o som continua ligado', () => {
  const g = globalThis as unknown as { window?: unknown };
  const prev = g.window;
  g.window = {};
  try {
    assert.equal(isShutterSoundEnabled(), true);
  } finally {
    g.window = prev;
  }
});
