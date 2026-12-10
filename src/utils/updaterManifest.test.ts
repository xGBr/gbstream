import assert from 'node:assert/strict';
import test from 'node:test';
import { buildUpdaterManifest, updaterPlatformFor } from './updaterManifest';

test('updaterPlatformFor mapeia só os instaladores que se atualizam sozinhos', () => {
  assert.equal(updaterPlatformFor('CapiView_0.1.40_x64-setup.exe'), 'windows-x86_64');
  assert.equal(updaterPlatformFor('CapiView_0.1.40_x86-setup.exe'), 'windows-i686');
  assert.equal(updaterPlatformFor('CapiView_0.1.40_amd64.AppImage'), 'linux-x86_64');
  assert.equal(updaterPlatformFor('CapiView_0.1.40_aarch64.AppImage'), 'linux-aarch64');
  assert.equal(updaterPlatformFor('CapiView_0.1.40_x64_pt-BR.msi'), null);
  assert.equal(updaterPlatformFor('CapiView_0.1.40_amd64.deb'), null);
});

test('buildUpdaterManifest ignora arquivos sem plataforma ou sem assinatura', () => {
  const manifest = buildUpdaterManifest({
    version: '0.1.40',
    notes: 'CapiView v0.1.0-build.40',
    pubDate: '2026-12-10T22:00:00.000Z',
    repo: 'xGBr/gbstream',
    tag: 'v0.1.0-build.40',
    assets: [
      { name: 'CapiView_0.1.40_x64-setup.exe', signature: ' SIG-WIN64\n' },
      { name: 'CapiView_0.1.40_amd64.AppImage', signature: '' },
      { name: 'CapiView_0.1.40_amd64.deb', signature: 'SIG-DEB' },
    ],
  });
  assert.equal(manifest.version, '0.1.40');
  assert.deepEqual(Object.keys(manifest.platforms), ['windows-x86_64']);
  assert.equal(manifest.platforms['windows-x86_64'].signature, 'SIG-WIN64');
  assert.equal(
    manifest.platforms['windows-x86_64'].url,
    'https://github.com/xGBr/gbstream/releases/download/v0.1.0-build.40/CapiView_0.1.40_x64-setup.exe'
  );
});
