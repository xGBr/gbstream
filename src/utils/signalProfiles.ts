import type { ConsoleGameProfile, SignalClass } from '../types/studio';

export const SIGNAL_CLASSES: readonly SignalClass[] = ['4k', '1440p', '1080p', '720p', 'sd'];

export const SIGNAL_CLASS_LABELS: Record<SignalClass, string> = {
  '4k': '4K',
  '1440p': '1440p',
  '1080p': '1080p',
  '720p': '720p',
  sd: '480p ou menos',
};

/** Classe do sinal pela altura da imagem que a placa entrega. */
export function signalClassOf(width: number, height: number): SignalClass | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  if (height >= 2000) return '4k';
  if (height >= 1300) return '1440p';
  if (height >= 1000) return '1080p';
  if (height >= 640) return '720p';
  return 'sd';
}

export function isSignalClass(value: unknown): value is SignalClass {
  return typeof value === 'string' && (SIGNAL_CLASSES as readonly string[]).includes(value);
}

/** Primeiro perfil ligado a esta classe de sinal. */
export function profileForSignal(profiles: ConsoleGameProfile[], signalClass: SignalClass): ConsoleGameProfile | null {
  return profiles.find((p) => p.signalMatch === signalClass) ?? null;
}

/** Liga (ou desliga, com null) uma classe de sinal a um perfil; cada classe pertence a um perfil só. */
export function assignSignalMatch(
  profiles: ConsoleGameProfile[],
  profileId: string,
  signalClass: SignalClass | null
): ConsoleGameProfile[] {
  return profiles.map((p) => {
    if (p.id === profileId) {
      const { signalMatch: _old, ...rest } = p;
      return signalClass ? { ...rest, signalMatch: signalClass } : rest;
    }
    if (signalClass && p.signalMatch === signalClass) {
      const { signalMatch: _dropped, ...rest } = p;
      return rest;
    }
    return p;
  });
}

/** Tempo mínimo entre duas trocas automáticas, para dois perfis que se desfazem não ficarem alternando. */
export const AUTO_PROFILE_COOLDOWN_MS = 10_000;
