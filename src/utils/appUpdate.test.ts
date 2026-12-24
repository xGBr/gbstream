import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeUpdaterState,
  detectUpdatedFrom,
  explainUpdaterError,
  formatVersion,
} from './appUpdate';

test('describeUpdaterState cobre cada estado', () => {
  assert.match(describeUpdaterState({ kind: 'checking' }), /Verificando/);
  assert.match(
    describeUpdaterState({ kind: 'up-to-date', checkedAt: new Date(2026, 11, 11, 9, 5).getTime() }),
    /mais recente \(verificado às 09:05\)/
  );
  assert.match(
    describeUpdaterState({ kind: 'available', version: '0.1.42', checkedAt: 0 }),
    /v0\.1\.42/
  );
  assert.match(describeUpdaterState({ kind: 'installing', version: 'v0.1.42' }), /reinicia sozinho/);
  assert.match(describeUpdaterState({ kind: 'error', message: 'x', checkedAt: 0 }), /Não foi possível/);
});

test('explainUpdaterError sugere a causa provável', () => {
  assert.match(explainUpdaterError('Could not fetch a valid release JSON from the remote'), /latest\.json/);
  assert.match(explainUpdaterError('signature verification failed'), /assinatura/);
  assert.match(explainUpdaterError('error sending request: connect timed out'), /internet/);
  assert.match(explainUpdaterError('algo estranho'), /detalhe técnico/);
});

test('formatVersion e detectUpdatedFrom', () => {
  assert.equal(formatVersion('0.1.5'), 'v0.1.5');
  assert.equal(formatVersion('v0.1.5'), 'v0.1.5');
  assert.equal(detectUpdatedFrom(null, '0.1.5'), null);
  assert.equal(detectUpdatedFrom('0.1.5', '0.1.5'), null);
  assert.equal(detectUpdatedFrom('0.1.4', '0.1.5'), '0.1.4');
});

test('describeInstallError dá a causa provável ou o texto do sistema', async () => {
  const { describeInstallError } = await import('./appUpdate.ts');
  assert.match(describeInstallError('request timed out'), /internet/);
  assert.match(describeInstallError('signature verification failed'), /assinatura/);
  assert.equal(describeInstallError('Disk full on D:'), 'Motivo: Disk full on D:');
  assert.match(describeInstallError('x'.repeat(300)), /…$/);
  assert.match(describeInstallError('   '), /Tente de novo/);
});
