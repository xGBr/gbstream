/**
 * Monta o latest.json que o atualizador do Tauri lê em
 * https://github.com/<repo>/releases/latest/download/latest.json
 */

export interface UpdaterAsset {
  /** Nome do arquivo do instalador na Release (ex.: CapiView_0.1.40_x64-setup.exe). */
  name: string;
  /** Conteúdo do arquivo .sig gerado na compilação. */
  signature: string;
}

export interface UpdaterManifest {
  version: string;
  notes: string;
  pub_date: string;
  platforms: Record<string, { signature: string; url: string }>;
}

/** Chave de plataforma do Tauri para o instalador que se atualiza sozinho; null para os demais arquivos. */
export function updaterPlatformFor(fileName: string): string | null {
  if (/_x64-setup\.exe$/i.test(fileName)) return 'windows-x86_64';
  if (/_x86-setup\.exe$/i.test(fileName)) return 'windows-i686';
  if (/_amd64\.AppImage$/i.test(fileName)) return 'linux-x86_64';
  if (/_aarch64\.AppImage$/i.test(fileName)) return 'linux-aarch64';
  return null;
}

export function buildUpdaterManifest(params: {
  version: string;
  notes: string;
  pubDate: string;
  repo: string;
  tag: string;
  assets: UpdaterAsset[];
}): UpdaterManifest {
  const platforms: UpdaterManifest['platforms'] = {};
  for (const asset of params.assets) {
    const platform = updaterPlatformFor(asset.name);
    const signature = asset.signature.trim();
    if (!platform || !signature) continue;
    platforms[platform] = {
      signature,
      url: `https://github.com/${params.repo}/releases/download/${params.tag}/${encodeURIComponent(asset.name)}`,
    };
  }
  return {
    version: params.version,
    notes: params.notes,
    pub_date: params.pubDate,
    platforms,
  };
}
