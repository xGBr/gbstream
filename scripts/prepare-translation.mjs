/**
 * Prepara os arquivos da tradução offline (inglês → português) em public/translation:
 *  - junta e confere (SHA-256) as partes do modelo do Mozilla Firefox Translations;
 *  - copia o motor Bergamot (WebAssembly) e o worker.
 * Roda antes de `npm run dev` e `npm run build`. Os arquivos gerados não vão para o git.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modelPkg = join(root, 'node_modules', '@langle', 'mt-en-pt');
const enginePkg = join(root, 'node_modules', '@browsermt', 'bergamot-translator');
const outModel = join(root, 'public', 'translation', 'en-pt');
const outEngine = join(root, 'public', 'translation', 'bergamot');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function fail(message) {
  console.error(`[tradução] ${message}`);
  process.exit(1);
}

if (!existsSync(join(modelPkg, 'manifest.json')) || !existsSync(join(enginePkg, 'worker'))) {
  fail('Pacotes de tradução não instalados. Rode "npm install --legacy-peer-deps".');
}

const manifest = JSON.parse(readFileSync(join(modelPkg, 'manifest.json'), 'utf8'));
mkdirSync(outModel, { recursive: true });
mkdirSync(outEngine, { recursive: true });

const targets = { model: 'model.bin', lex: 'lex.bin', vocab: 'vocab.spm' };
for (const [key, fileName] of Object.entries(targets)) {
  const entry = manifest.files[key];
  if (!entry) fail(`manifest.json sem a entrada "${key}".`);
  const dest = join(outModel, fileName);
  if (existsSync(dest) && sha256(readFileSync(dest)) === entry.sha256) continue;
  const parts = entry.parts.map((part) => {
    const data = readFileSync(join(modelPkg, part.path));
    if (sha256(data) !== part.sha256) fail(`Checksum inválido em ${part.path}.`);
    return data;
  });
  const joined = Buffer.concat(parts);
  if (joined.length !== entry.size || sha256(joined) !== entry.sha256) {
    fail(`Checksum do arquivo ${fileName} não confere.`);
  }
  writeFileSync(dest, joined);
}

for (const file of [
  'translator-worker.js',
  'bergamot-translator-worker.js',
  'bergamot-translator-worker.wasm',
]) {
  copyFileSync(join(enginePkg, 'worker', file), join(outEngine, file));
}

writeFileSync(
  join(root, 'public', 'translation', 'NOTICE.txt'),
  [
    'Tradução offline do CapiView',
    '',
    'Modelo inglês→português: Mozilla Firefox Translations (MPL 2.0), distribuído sem alterações',
    `(partes unidas), via pacote npm @langle/mt-en-pt ${JSON.parse(readFileSync(join(modelPkg, 'package.json'), 'utf8')).version}.`,
    'Motor: Bergamot Translator (MPL 2.0), pacote npm @browsermt/bergamot-translator.',
    'Licença MPL 2.0: https://www.mozilla.org/en-US/MPL/2.0/',
    '',
  ].join('\n')
);
console.log('[tradução] modelo e motor prontos em public/translation');
