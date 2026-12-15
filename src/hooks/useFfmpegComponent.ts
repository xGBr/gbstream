import { useCallback, useEffect, useRef, useState } from 'react';
import { getInvoke } from '../utils/mediaSave';
import {
  isInstalling,
  type FfmpegStatus,
  type HardwareEncoder,
  type InstallProgress,
} from '../utils/ffmpegComponent';

const POLL_MS = 600;

export interface FfmpegComponent {
  /** Só existe no app instalado (Tauri). */
  supported: boolean;
  status: FfmpegStatus | null;
  progress: InstallProgress | null;
  installing: boolean;
  /** Encoders AV1 de hardware que esta máquina realmente aceita (vazio até testar ou sem placa compatível). */
  av1Encoders: HardwareEncoder[];
  detectingAv1: boolean;
  error: string | null;
  install: () => Promise<void>;
  remove: () => Promise<void>;
  detectAv1: () => Promise<void>;
  refresh: () => Promise<void>;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useFfmpegComponent(): FfmpegComponent {
  const invoke = getInvoke();
  const supported = invoke !== null;
  const [status, setStatus] = useState<FfmpegStatus | null>(null);
  const [progress, setProgress] = useState<InstallProgress | null>(null);
  const [av1Encoders, setAv1Encoders] = useState<HardwareEncoder[]>([]);
  const [detectingAv1, setDetectingAv1] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const detectAv1 = useCallback(async () => {
    const call = getInvoke();
    if (!call) return;
    setDetectingAv1(true);
    try {
      const list = await call<HardwareEncoder[]>('detect_av1_encoders');
      if (mounted.current) setAv1Encoders(Array.isArray(list) ? list : []);
    } catch {
      if (mounted.current) setAv1Encoders([]);
    } finally {
      if (mounted.current) setDetectingAv1(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    const call = getInvoke();
    if (!call) return;
    try {
      const next = await call<FfmpegStatus>('ffmpeg_status');
      if (!mounted.current) return;
      setStatus(next);
      if (next.found) void detectAv1();
      else setAv1Encoders([]);
    } catch (e) {
      if (mounted.current) setError(errorText(e));
    }
  }, [detectAv1]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const installing = isInstalling(progress);

  // Acompanha o download enquanto ele roda e, ao terminar, atualiza o estado e testa o AV1.
  useEffect(() => {
    if (!installing) return;
    const call = getInvoke();
    if (!call) return;
    const timer = window.setInterval(() => {
      void call<InstallProgress>('ffmpeg_install_progress')
        .then((next) => {
          if (!mounted.current) return;
          setProgress(next);
          if (next.phase === 'done') void refresh();
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [installing, refresh]);

  const install = useCallback(async () => {
    const call = getInvoke();
    if (!call) return;
    setError(null);
    try {
      await call('install_ffmpeg');
      setProgress({ phase: 'downloading', downloaded: 0, total: 0, message: '' });
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  const remove = useCallback(async () => {
    const call = getInvoke();
    if (!call) return;
    setError(null);
    try {
      await call('remove_ffmpeg_component');
      setProgress(null);
      await refresh();
    } catch (e) {
      setError(errorText(e));
    }
  }, [refresh]);

  return { supported, status, progress, installing, av1Encoders, detectingAv1, error, install, remove, detectAv1, refresh };
}
