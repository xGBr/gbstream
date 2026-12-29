import { useCallback, useEffect, useRef, useState } from 'react';
import { detectUpdatedFrom, type UpdaterState } from '../utils/appUpdate';
import { getInvoke } from '../utils/tauri';


const LAST_SEEN_KEY = 'capiview.lastSeenVersion.v1';
const RECHECK_MS = 6 * 60 * 60 * 1000;

function readLastSeen(): string | null {
  try {
    return window.localStorage.getItem(LAST_SEEN_KEY);
  } catch {
    return null;
  }
}

function writeLastSeen(version: string): void {
  try {
    window.localStorage.setItem(LAST_SEEN_KEY, version);
  } catch {
    /* sem armazenamento: só não avisamos "atualizado" */
  }
}

export interface AppUpdater {
  /** Só existe no app instalado (Tauri). */
  supported: boolean;
  version: string | null;
  state: UpdaterState;
  /** A instalação automática falhou; o app oferece o download manual. */
  installFailed: boolean;
  /** Motivo da falha da instalação, quando o sistema informou. */
  installError: string | null;
  /** Versão anterior, quando o app acabou de ser atualizado. */
  updatedFrom: string | null;
  /** Porcentagem do download (0 a 100) durante a instalação; null se ainda não há número. */
  installPercent: number | null;
  bannerDismissed: boolean;
  dismissBanner: () => void;
  check: () => void;
  install: () => void;
}

/**
 * Versão do app e auto-update: mostra a versão atual, verifica ao abrir, a cada 6 horas
 * e sob demanda, e nunca instala durante a gravação.
 */
export function useAppUpdater(busy: boolean): AppUpdater {
  const supported = getInvoke() !== null;
  const [version, setVersion] = useState<string | null>(null);
  const [state, setState] = useState<UpdaterState>({ kind: 'idle' });
  const [installFailed, setInstallFailed] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);
  const [updatedFrom, setUpdatedFrom] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [installPercent, setInstallPercent] = useState<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const check = useCallback(() => {
    const invoke = getInvoke();
    if (!invoke) return;
    const kind = stateRef.current.kind;
    if (kind === 'checking' || kind === 'installing') return;
    setState({ kind: 'checking' });
    invoke<{ version: string } | null>('check_app_update')
      .then((info) => {
        const checkedAt = Date.now();
        setState(
          info
            ? { kind: 'available', version: info.version, checkedAt }
            : { kind: 'up-to-date', checkedAt }
        );
        if (info) setBannerDismissed(false);
      })
      .catch((e: unknown) => {
        setState({
          kind: 'error',
          message: e instanceof Error ? e.message : String(e),
          checkedAt: Date.now(),
        });
      });
  }, []);

  const install = useCallback(() => {
    const invoke = getInvoke();
    const current = stateRef.current;
    if (!invoke || busyRef.current || current.kind !== 'available') return;
    setInstallFailed(false);
    setInstallError(null);
    setInstallPercent(null);
    setState({ kind: 'installing', version: current.version });
    // Em caso de sucesso o app reinicia sozinho
    invoke('install_app_update').catch((e: unknown) => {
      setInstallError(e instanceof Error ? e.message : typeof e === 'string' ? e : null);
      setInstallFailed(true);
      setState({ kind: 'available', version: current.version, checkedAt: Date.now() });
    });
  }, []);

  useEffect(() => {
    const invoke = getInvoke();
    if (!invoke) return;
    let cancelled = false;
    invoke<string>('get_app_version')
      .then((v) => {
        if (cancelled) return;
        setVersion(v);
        setUpdatedFrom(detectUpdatedFrom(readLastSeen(), v));
        writeLastSeen(v);
      })
      .catch(() => undefined);
    check();
    const timer = window.setInterval(check, RECHECK_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [check]);

  // Durante a instalação pergunta ao app, a cada 400 ms, quanto do download já chegou
  const installing = state.kind === 'installing';
  useEffect(() => {
    if (!installing) return;
    const invoke = getInvoke();
    if (!invoke) return;
    const timer = window.setInterval(() => {
      invoke<{ percent: number | null }>('get_update_progress')
        .then((p) => setInstallPercent(typeof p?.percent === 'number' ? p.percent : null))
        .catch(() => undefined);
    }, 400);
    return () => window.clearInterval(timer);
  }, [installing]);

  const dismissBanner = useCallback(() => setBannerDismissed(true), []);

  return { supported, version, state, installFailed, installError, updatedFrom, installPercent, bannerDismissed, dismissBanner, check, install };
}
