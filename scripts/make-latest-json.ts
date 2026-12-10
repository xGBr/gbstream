/**
 * Uso: tsx scripts/make-latest-json.ts <pasta-dos-instaladores> <versão> <tag> <repo>
 * Lê os arquivos .sig ao lado de cada instalador e grava <pasta>/latest.json.
 * Sem nenhuma assinatura, não gera nada (a Release sai normalmente, sem auto-update).
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildUpdaterManifest, type UpdaterAsset } from '../src/utils/updaterManifest';

const [dir, version, tag, repo] = process.argv.slice(2);
if (!dir || !version || !tag || !repo) {
  console.error('Uso: make-latest-json.ts <pasta> <versão> <tag> <repo>');
  process.exit(2);
}

const files = readdirSync(dir);
const assets: UpdaterAsset[] = files
  .filter((name) => !name.endsWith('.sig') && files.includes(`${name}.sig`))
  .map((name) => ({ name, signature: readFileSync(join(dir, `${name}.sig`), 'utf8') }));

const manifest = buildUpdaterManifest({
  version,
  notes: `CapiView ${tag}`,
  pubDate: new Date().toISOString(),
  repo,
  tag,
  assets,
});

if (Object.keys(manifest.platforms).length === 0) {
  console.warn('Nenhum instalador assinado encontrado; latest.json não foi gerado.');
  process.exit(0);
}
writeFileSync(join(dir, 'latest.json'), JSON.stringify(manifest, null, 2));
console.log(`latest.json gerado para: ${Object.keys(manifest.platforms).join(', ')}`);
