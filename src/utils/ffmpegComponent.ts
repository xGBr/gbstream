/**
 * FFmpeg opcional: o instalador não o leva dentro, o app baixa quando o usuário pede.
 * Aqui ficam os tipos, os textos e a lógica pura; o hook cuida das chamadas ao app.
 */

export interface FfmpegStatus {
  found: boolean;
  path: string | null;
  version: string | null;
  /** componente = baixado pelo app, embutido = veio no instalador, sistema = instalado pelo usuário */
  source: 'componente' | 'embutido' | 'sistema' | 'nenhum';
  canInstall: boolean;
  installDir: string | null;
}

export type InstallPhase = 'idle' | 'downloading' | 'verifying' | 'extracting' | 'done' | 'error';

export interface InstallProgress {
  phase: InstallPhase;
  downloaded: number;
  total: number;
  message: string;
}

export interface HardwareEncoder {
  codec: string;
  label: string;
}

export const AV1_CODECS = ['av1_nvenc', 'av1_qsv', 'av1_amf'] as const;

export function isAv1Encoder(encoder: string): boolean {
  return encoder.trim().startsWith('av1_');
}

export function isInstalling(progress: InstallProgress | null): boolean {
  return (
    progress?.phase === 'downloading' ||
    progress?.phase === 'verifying' ||
    progress?.phase === 'extracting'
  );
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 100 * 1024 * 1024 ? 0 : 1)} MB`;
}

/** Texto e porcentagem (0–100, ou null se o tamanho total é desconhecido) para a barra de progresso. */
export function describeInstallProgress(progress: InstallProgress): {
  text: string;
  percent: number | null;
} {
  switch (progress.phase) {
    case 'downloading': {
      const percent =
        progress.total > 0
          ? Math.min(100, Math.floor((progress.downloaded / progress.total) * 100))
          : null;
      const size =
        progress.total > 0
          ? `${formatMb(progress.downloaded)} de ${formatMb(progress.total)}`
          : formatMb(progress.downloaded);
      return {
        text: percent === null ? `Baixando o FFmpeg… ${size}` : `Baixando o FFmpeg… ${percent}% (${size})`,
        percent,
      };
    }
    case 'verifying':
      return { text: 'Conferindo a integridade do arquivo…', percent: 100 };
    case 'extracting':
      return { text: 'Instalando o FFmpeg…', percent: 100 };
    case 'done':
      return { text: progress.message || 'FFmpeg instalado.', percent: 100 };
    case 'error':
      return { text: progress.message || 'Falha ao instalar o FFmpeg.', percent: null };
    default:
      return { text: '', percent: null };
  }
}

export function describeFfmpegSource(status: FfmpegStatus): string {
  if (!status.found) return 'FFmpeg não instalado';
  const version = status.version?.replace(/^ffmpeg version\s+/i, '').split(' ')[0] ?? '';
  const where =
    status.source === 'componente'
      ? 'baixado pelo CapiView'
      : status.source === 'embutido'
      ? 'embutido no instalador'
      : 'instalado no sistema';
  return `FFmpeg ${version} · ${where}`.replace('FFmpeg  ·', 'FFmpeg ·');
}

/**
 * Avisa quando pediram AV1 e o app acabou usando outro encoder (por exemplo, o teste de hardware
 * falhou na hora da live e ele voltou para H.264 por CPU). null se está tudo como pedido.
 */
export function describeEncoderFallback(requested: string, active: string | undefined): string | null {
  if (!isAv1Encoder(requested) || !active || isAv1Encoder(active)) return null;
  return `O AV1 pedido não pôde ser usado nesta máquina; a live está em H.264 (${active}).`;
}

/** Encoders AV1 que podem ser oferecidos: só os detectados de verdade, na ordem de preferência. */
export function availableAv1Encoders(detected: HardwareEncoder[]): HardwareEncoder[] {
  return AV1_CODECS.flatMap((codec) => {
    const found = detected.find((d) => d.codec === codec);
    return found ? [found] : [];
  });
}
