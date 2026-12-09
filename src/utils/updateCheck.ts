const RELEASES_API = 'https://api.github.com/repos/xGBr/gbstream/releases/latest';
export const RELEASES_PAGE = 'https://github.com/xGBr/gbstream/releases/latest';

/** Extrai o número do build de tags como "v0.1.0-build.42"; null se a tag não segue esse formato. */
export function parseBuildNumber(tag: string): number | null {
  const match = /-build\.(\d+)$/.exec(tag.trim());
  return match ? Number(match[1]) : null;
}

export function isNewerBuild(currentBuild: number, latestTag: string): boolean {
  const latest = parseBuildNumber(latestTag);
  return latest !== null && latest > currentBuild;
}

export interface UpdateInfo {
  tag: string;
  url: string;
}

/** Consulta o último release no GitHub; devolve dados só quando há um build mais novo que o instalado. */
export async function checkForUpdate(currentBuild: number): Promise<UpdateInfo | null> {
  const res = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) return null;
  const data = (await res.json()) as { tag_name?: string; html_url?: string };
  if (!data.tag_name || !isNewerBuild(currentBuild, data.tag_name)) return null;
  return { tag: data.tag_name, url: data.html_url ?? RELEASES_PAGE };
}
