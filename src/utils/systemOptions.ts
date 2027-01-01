import type { HotkeyActionId, HotkeyBindings } from '../types/studio';

/** Opções do app ligadas ao sistema (janela, energia e atalhos fora do app). */
export interface SystemOptions {
  /** Impede o monitor de apagar enquanto a placa entrega sinal (Wake Lock). */
  keepAwake: boolean;
  /** A janela fica sempre por cima das outras. */
  alwaysOnTop: boolean;
  /** Atalhos que funcionam mesmo com o jogo ou outro programa em foco. */
  globalHotkeys: boolean;
  /** Troca de perfil de console/jogo sozinha quando a resolução do sinal muda. */
  autoProfile: boolean;
}

export const DEFAULT_SYSTEM_OPTIONS: SystemOptions = {
  keepAwake: true,
  alwaysOnTop: false,
  globalHotkeys: false,
  autoProfile: true,
};

export function sanitizeSystemOptions(raw: unknown): SystemOptions {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const pick = (key: keyof SystemOptions): boolean =>
    typeof obj[key] === 'boolean' ? (obj[key] as boolean) : DEFAULT_SYSTEM_OPTIONS[key];
  return {
    keepAwake: pick('keepAwake'),
    alwaysOnTop: pick('alwaysOnTop'),
    globalHotkeys: pick('globalHotkeys'),
    autoProfile: pick('autoProfile'),
  };
}

/**
 * Ações que valem como atalho global. Ficam de fora as que só fazem sentido com o app na frente
 * (tela cheia, conexão da placa...), para ocupar o mínimo de teclas que os jogos possam usar.
 */
export const GLOBAL_HOTKEY_ACTIONS: readonly HotkeyActionId[] = [
  'toggleRecording',
  'toggleRecordingPause',
  'addBookmark',
  'takeScreenshot',
  'toggleHdmiMute',
  'toggleMicMute',
  'toggleTranslation',
  'translateNow',
  'toggleCompareSplit',
  'cycleConsoleProfile',
  'toggleAlwaysOnTop',
  'toggleCompactMode',
  'volumeUp',
  'volumeDown',
];

export interface GlobalHotkeyEntry {
  id: HotkeyActionId;
  accelerator: string;
}

/** Lista de atalhos a registrar no sistema: sem vazios e sem teclas repetidas (a primeira ação fica com ela). */
export function buildGlobalHotkeyEntries(bindings: HotkeyBindings): GlobalHotkeyEntry[] {
  const used = new Set<string>();
  const entries: GlobalHotkeyEntry[] = [];
  for (const id of GLOBAL_HOTKEY_ACTIONS) {
    const accelerator = (bindings[id] ?? '').trim();
    const key = accelerator.toLowerCase();
    if (!accelerator || used.has(key)) continue;
    used.add(key);
    entries.push({ id, accelerator });
  }
  return entries;
}

/** Soma `delta` ao volume (0 a 100), sempre dentro dos limites. */
export function stepVolume(current: number, delta: number): number {
  const base = Number.isFinite(current) ? current : 0;
  return Math.min(100, Math.max(0, Math.round(base + delta)));
}
