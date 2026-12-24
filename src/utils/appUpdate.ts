/** Estados e textos da verificação de versão do app (auto-update). */

export type UpdaterState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'up-to-date'; checkedAt: number }
  | { kind: 'available'; version: string; checkedAt: number }
  | { kind: 'installing'; version: string }
  | { kind: 'error'; message: string; checkedAt: number };

export function formatClock(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Texto curto para o painel de versão. */
export function describeUpdaterState(state: UpdaterState): string {
  switch (state.kind) {
    case 'idle':
      return 'Ainda não verificado.';
    case 'checking':
      return 'Verificando atualizações…';
    case 'up-to-date':
      return `Você está na versão mais recente (verificado às ${formatClock(state.checkedAt)}).`;
    case 'available':
      return `Nova versão disponível: ${formatVersion(state.version)}.`;
    case 'installing':
      return `Baixando e instalando ${formatVersion(state.version)}… o app reinicia sozinho.`;
    case 'error':
      return `Não foi possível verificar (${formatClock(state.checkedAt)}).`;
  }
}

/** Dica de causa provável para um erro do atualizador. */
export function explainUpdaterError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('404') || m.includes('not found') || m.includes('valid release json')) {
    return 'O arquivo de atualização não foi encontrado. Isso acontece se a Release ainda não tem o latest.json (sem chave de assinatura) ou se o repositório é privado.';
  }
  if (m.includes('signature') || m.includes('pubkey') || m.includes('public key')) {
    return 'A assinatura da atualização não confere com a chave do app.';
  }
  if (m.includes('network') || m.includes('dns') || m.includes('connect') || m.includes('timed out')) {
    return 'Sem conexão com a internet ou com o GitHub.';
  }
  return 'Veja o detalhe técnico abaixo.';
}

/** Frase curta para o aviso de falha na instalação: a causa provável ou o texto do sistema. */
export function describeInstallError(message: string): string {
  const hint = explainUpdaterError(message);
  if (hint !== 'Veja o detalhe técnico abaixo.') return hint;
  const raw = message.replace(/\s+/g, ' ').trim();
  if (!raw) return 'Tente de novo ou baixe a nova versão manualmente.';
  return `Motivo: ${raw.length > 140 ? `${raw.slice(0, 140)}…` : raw}`;
}

export function formatVersion(version: string): string {
  return version.startsWith('v') ? version : `v${version}`;
}

/**
 * Compara com a última versão vista neste computador.
 * Devolve a versão anterior quando o app foi atualizado, ou null.
 */
export function detectUpdatedFrom(lastSeen: string | null, current: string): string | null {
  if (!lastSeen || !current) return null;
  return lastSeen !== current ? lastSeen : null;
}
