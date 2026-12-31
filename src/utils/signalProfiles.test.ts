import assert from 'node:assert/strict';
import test from 'node:test';
import type { ConsoleGameProfile } from '../types/studio';
import { assignSignalMatch, isSignalClass, profileForSignal, signalClassOf } from './signalProfiles';

const profile = (id: string, signalMatch?: ConsoleGameProfile['signalMatch']): ConsoleGameProfile =>
  ({ id, name: id, tag: '', ...(signalMatch ? { signalMatch } : {}) }) as ConsoleGameProfile;

test('classe do sinal pela altura da imagem', () => {
  assert.equal(signalClassOf(3840, 2160), '4k');
  assert.equal(signalClassOf(2560, 1440), '1440p');
  assert.equal(signalClassOf(1920, 1080), '1080p');
  assert.equal(signalClassOf(1920, 1088), '1080p');
  assert.equal(signalClassOf(1280, 720), '720p');
  assert.equal(signalClassOf(720, 480), 'sd');
  assert.equal(signalClassOf(640, 360), 'sd');
  assert.equal(signalClassOf(0, 0), null);
  assert.equal(signalClassOf(NaN, 1080), null);
});

test('acha o perfil ligado à classe do sinal', () => {
  const list = [profile('a'), profile('b', '720p'), profile('c', '4k')];
  assert.equal(profileForSignal(list, '720p')?.id, 'b');
  assert.equal(profileForSignal(list, '1080p'), null);
});

test('cada classe de sinal fica com um perfil só', () => {
  const list = [profile('a', '1080p'), profile('b')];
  const moved = assignSignalMatch(list, 'b', '1080p');
  assert.equal(moved.find((p) => p.id === 'a')?.signalMatch, undefined);
  assert.equal(moved.find((p) => p.id === 'b')?.signalMatch, '1080p');

  const cleared = assignSignalMatch(moved, 'b', null);
  assert.equal(cleared.find((p) => p.id === 'b')?.signalMatch, undefined);
  assert.equal('signalMatch' in cleared.find((p) => p.id === 'b')!, false);

  const retarget = assignSignalMatch(list, 'a', '720p');
  assert.equal(retarget.find((p) => p.id === 'a')?.signalMatch, '720p');
});

test('valida o texto da classe', () => {
  assert.equal(isSignalClass('720p'), true);
  assert.equal(isSignalClass('8k'), false);
  assert.equal(isSignalClass(null), false);
});
