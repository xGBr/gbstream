import assert from 'node:assert/strict';
import test from 'node:test';
import { isNewerBuild, parseBuildNumber } from './updateCheck';

test('parseBuildNumber lê o build da tag de release', () => {
  assert.equal(parseBuildNumber('v0.1.0-build.42'), 42);
  assert.equal(parseBuildNumber('v1.2.3'), null);
  assert.equal(parseBuildNumber('latest'), null);
});

test('isNewerBuild compara apenas builds numerados', () => {
  assert.equal(isNewerBuild(10, 'v0.1.0-build.11'), true);
  assert.equal(isNewerBuild(11, 'v0.1.0-build.11'), false);
  assert.equal(isNewerBuild(12, 'v0.1.0-build.11'), false);
  assert.equal(isNewerBuild(1, 'v2.0.0'), false);
});
