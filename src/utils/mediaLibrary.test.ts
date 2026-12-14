import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMediaFile,
  itemDiskPath,
  loadHiddenMediaKeys,
  mediaKey,
  mergeDiskMedia,
  saveHiddenMediaKeys,
  type DiskMediaFile,
} from './mediaLibrary.ts';
import type { GalleryMediaItem } from '../types/studio.ts';

const dir = 'C:\\Users\\Gabriel\\Videos\\CapiView';
const file = (fileName: string, createdMs: number): DiskMediaFile => ({
  path: `${dir}\\${fileName}`,
  dir,
  fileName,
  sizeBytes: 3 * 1024 * 1024,
  createdMs,
});
const toUrl = (p: string) => `asset://${p}`;

test('classifyMediaFile separa foto, replay, gravação e ignora o resto', () => {
  assert.equal(classifyMediaFile('CapiView_Screenshot_1.png'), 'screenshot');
  assert.equal(classifyMediaFile('CapiView_Replay_30s_1.webm'), 'replay_clip');
  assert.equal(classifyMediaFile('CapiView_2026-12-12_13-48-19.MKV'), 'recording');
  assert.equal(classifyMediaFile('notas.txt'), null);
  assert.equal(classifyMediaFile('semextensao'), null);
});

test('mediaKey ignora barras, maiúsculas e barra final', () => {
  assert.equal(mediaKey('C:\\A\\B\\', 'X.PNG'), mediaKey('c:/a/b', 'x.png'));
});

test('itemDiskPath só existe para pasta absoluta', () => {
  assert.equal(itemDiskPath({ outputDir: dir, fileName: 'a.png' }), `${dir}\\a.png`);
  assert.equal(itemDiskPath({ outputDir: '', fileName: 'a.png' }), null);
  assert.equal(itemDiskPath({ outputDir: 'Meus Vídeos', fileName: 'a.png' }), null);
});

test('mergeDiskMedia traz o que está no disco, sem duplicar nem trazer de volta o removido', () => {
  const inSession: GalleryMediaItem = {
    id: 'shot-1',
    kind: 'screenshot',
    fileName: 'a.png',
    outputDir: dir,
    mimeType: 'image/png',
    sizeMb: 1,
    createdAtMs: 500,
    url: 'blob:x',
  };
  const merged = mergeDiskMedia(
    [inSession],
    [file('a.png', 500), file('b.mkv', 100), file('c.png', 900), file('oculto.png', 700)],
    new Set([mediaKey(dir, 'oculto.png')]),
    toUrl
  );
  assert.deepEqual(
    merged.map((i) => i.fileName),
    ['c.png', 'a.png', 'b.mkv']
  );
  assert.equal(merged[1].url, 'blob:x');
  assert.equal(merged[2].kind, 'recording');
  assert.equal(merged[2].url, `asset://${dir}\\b.mkv`);
  assert.equal(mergeDiskMedia(merged, [file('b.mkv', 100)], new Set(), toUrl), merged);
});

test('lista de ocultos sobrevive a salvar e carregar, e falha sem armazenamento', () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
  saveHiddenMediaKeys(storage, new Set(['a', 'b']));
  assert.deepEqual([...loadHiddenMediaKeys(storage)].sort(), ['a', 'b']);
  assert.equal(loadHiddenMediaKeys(null).size, 0);
  store.set('capiview.galleryHidden.v1', '{quebrado');
  assert.equal(loadHiddenMediaKeys(storage).size, 0);
});
