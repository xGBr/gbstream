import { useEffect, useRef } from 'react';
import type { ConsoleGameProfile, SignalClass } from '../types/studio';
import { AUTO_PROFILE_COOLDOWN_MS, profileForSignal } from '../utils/signalProfiles';

/** A resolução precisa ficar igual por este tempo antes de trocar de perfil (ignora picos na troca de jogo). */
const STABLE_MS = 1500;
/** Sem sinal por este tempo, a próxima volta conta como um sinal novo. */
const LOST_MS = 3000;

interface UseAutoProfileOptions {
  enabled: boolean;
  /** Faixa de resolução do sinal atual; null quando a placa não entrega imagem. */
  signalClass: SignalClass | null;
  profiles: ConsoleGameProfile[];
  activeProfileId: string | null;
  onApply: (profileId: string, signalClass: SignalClass) => void;
}

/**
 * Aplica o perfil ligado à resolução do sinal quando ela muda (ex.: 1080p para 720p) e ao ligar
 * a captura. Só reage a mudanças de sinal: uma escolha manual de perfil vale até o sinal mudar de novo.
 */
export function useAutoProfile({ enabled, signalClass, profiles, activeProfileId, onApply }: UseAutoProfileOptions): void {
  const latest = useRef({ profiles, activeProfileId, onApply });
  latest.current = { profiles, activeProfileId, onApply };
  const handledClass = useRef<SignalClass | null>(null);
  const lastAutoAt = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    if (signalClass === null) {
      const timer = window.setTimeout(() => {
        handledClass.current = null;
      }, LOST_MS);
      return () => window.clearTimeout(timer);
    }
    if (handledClass.current === signalClass) return;
    const timer = window.setTimeout(() => {
      handledClass.current = signalClass;
      const target = profileForSignal(latest.current.profiles, signalClass);
      if (!target || target.id === latest.current.activeProfileId) return;
      // Dois perfis que mudam a resolução um do outro ficariam alternando sem parar
      if (Date.now() - lastAutoAt.current < AUTO_PROFILE_COOLDOWN_MS) return;
      lastAutoAt.current = Date.now();
      latest.current.onApply(target.id, signalClass);
    }, STABLE_MS);
    return () => window.clearTimeout(timer);
  }, [enabled, signalClass]);
}
