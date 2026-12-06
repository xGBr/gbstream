import type {
  AudioQualityConfig,
  CaptureProfile,
  StreamBroadcastConfig,
  StreamPlatformConfig,
  StreamPlatformId,
  StreamTargetDiagnostic,
} from '../types/studio';
import { maskStreamKey } from './studioLogic';

export type StreamLogLevel = 'INFO' | 'WARN' | 'ERROR';

export interface StreamLogEntry {
  timestamp: string;
  level: StreamLogLevel;
  source: string;
  message: string;
}

export interface StreamDiagnosticReportInput {
  generatedAt?: Date;
  isTauriEnv: boolean;
  ffmpegAvailable: boolean | null;
  userAgent?: string;
  screenInfo?: string;
  hasCaptureSignal: boolean;
  screenShareActive: boolean;
  facecamEnabled: boolean;
  isStreamingLive: boolean;
  streamError: string | null;
  streamStatusMessage: string | null;
  captureProfile: CaptureProfile;
  audioQuality: AudioQualityConfig;
  broadcastConfig: StreamBroadcastConfig;
  platforms: StreamPlatformConfig[];
  targetDiagnostics: Partial<Record<StreamPlatformId, StreamTargetDiagnostic>>;
  frontendLogs: StreamLogEntry[];
  nativeBackendLog?: string | null;
}

function tailFour(value: string): string {
  const trimmed = value.trim();
  return trimmed.length > 4 ? trimmed.slice(-4) : '';
}

/**
 * Remove/mascara chaves de transmissão, tokens OAuth e trechos sensíveis de URLs RTMP
 * para que o usuário possa exportar e enviar o log com total segurança.
 */
export function redactSensitiveSecrets(text: string, explicitSecrets: string[] = []): string {
  let out = text;

  for (const secret of explicitSecrets) {
    const trimmed = secret.trim();
    if (trimmed.length >= 4) {
      const replacement = `****${tailFour(trimmed)}`;
      out = out.split(trimmed).join(replacement);
    }
  }

  // Padrões comuns de chaves/tokens (Twitch live_, Kick sk_, OAuth, query params)
  out = out.replace(/\blive_[A-Za-z0-9_-]{8,}\b/g, (m) => `live_****${tailFour(m)}`);
  out = out.replace(/\bsk_[A-Za-z0-9_-]{8,}\b/g, (m) => `sk_****${tailFour(m)}`);
  out = out.replace(/\boauth:[A-Za-z0-9_-]{6,}\b/gi, 'oauth:****REDACTED');

  // Mascara chaves anexadas ao final de URLs RTMP/RTMPS (ex: rtmp://host/app/SECRET)
  out = out.replace(
    /(rtmps?:\/\/[^\s"'|]+\/[^\s"'/?|]+\/)([^\s"'?|]+)(\?[^\s"'|]+)?/gi,
    (_full, prefix: string, keyPart: string, queryPart?: string) => {
      if (keyPart.startsWith('****')) {
        return `${prefix}${keyPart}${queryPart ? '?[REDACTED]' : ''}`;
      }
      return `${prefix}****${tailFour(keyPart)}${queryPart ? '?[REDACTED]' : ''}`;
    }
  );

  return out;
}

export function buildDiagnosticLogFileName(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timePart = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  return `capiview-log-transmissao-${datePart}_${timePart}.txt`;
}

export function createStreamLogEntry(
  level: StreamLogLevel,
  source: string,
  message: string,
  now: Date = new Date()
): StreamLogEntry {
  return {
    timestamp: now.toISOString(),
    level,
    source,
    message,
  };
}

export function buildStreamDiagnosticReport(input: StreamDiagnosticReportInput): string {
  const now = input.generatedAt ?? new Date();
  const explicitSecrets = input.platforms
    .flatMap((p) => [p.streamKey, p.accessToken])
    .filter((s) => typeof s === 'string' && s.trim().length >= 4);

  const lines: string[] = [
    '============================================================',
    'CAPIVIEW — RELATÓRIO DE DIAGNÓSTICO DE TRANSMISSÃO (LOG)',
    '============================================================',
    `Gerado em: ${now.toISOString()}`,
    `Ambiente: ${input.isTauriEnv ? 'Desktop Nativo (Tauri + FFmpeg)' : 'Navegador Web'}`,
    `FFmpeg detectado (Web): ${
      input.ffmpegAvailable === null ? 'N/A' : input.ffmpegAvailable ? 'Sim' : 'Não'
    }`,
    `User-Agent: ${input.userAgent || 'indisponível'}`,
    `Tela: ${input.screenInfo || 'indisponível'}`,
    '',
    '--- ESTADO ATUAL ---',
    `Transmitindo agora: ${input.isStreamingLive ? 'Sim' : 'Não'}`,
    `Placa de captura com sinal: ${input.hasCaptureSignal ? 'Sim' : 'Não'}`,
    `Compartilhamento de tela ativo: ${input.screenShareActive ? 'Sim' : 'Não'}`,
    `Webcam ativa: ${input.facecamEnabled ? 'Sim' : 'Não'}`,
    `Último status: ${input.streamStatusMessage || '(nenhum)'}`,
    `Último erro: ${input.streamError || '(nenhum)'}`,
    '',
    '--- CONFIGURAÇÃO DE TRANSMISSÃO & CAPTURA ---',
    `Broadcast: ${input.broadcastConfig.resolution} @ ${input.broadcastConfig.fps}fps | ${input.broadcastConfig.bitrateKbps} kbps | encoder=${input.broadcastConfig.encoder} | overlays=${input.broadcastConfig.includeOverlays}`,
    `Captura: ${input.captureProfile.resolution} @ ${input.captureProfile.fps}fps | pixelFormat=${input.captureProfile.pixelFormat} | audioDelay=${input.captureProfile.audioDelayMs}ms`,
    `Áudio: ${input.audioQuality.channelLayout} | ${input.audioQuality.sampleRateHz}Hz | ${input.audioQuality.bitDepth}-bit | codec=${input.audioQuality.recordingCodec} | ${input.audioQuality.recordingBitrateKbps}kbps`,
    '',
    '--- PLATAFORMAS CONFIGURADAS (CHAVES MASCARADAS) ---',
  ];

  for (const p of input.platforms) {
    const diag = input.targetDiagnostics[p.id];
    const diagSummary = diag
      ? diag.reachable
        ? `OK (${diag.latencyMs ?? '?'}ms · ${diag.protocol}://${diag.host}:${diag.port})`
        : `FALHA (${diag.detail})`
      : 'não verificado';
    lines.push(
      `- ${p.name} [${p.enabled ? 'ATIVA' : 'desativada'}] | servidor=${p.rtmpUrl || '(vazio)'} | chave=${
        p.streamKey.trim() ? maskStreamKey(p.streamKey) : '(vazia)'
      } | teste=${diagSummary}`
    );
  }

  lines.push('', '--- TIMELINE DO FRONTEND (CAPIVIEW UI) ---');
  if (input.frontendLogs.length === 0) {
    lines.push('(nenhum evento registrado ainda nesta sessão)');
  } else {
    for (const entry of input.frontendLogs) {
      lines.push(`[${entry.timestamp}] [${entry.level}] [${entry.source}] ${entry.message}`);
    }
  }

  lines.push('', '--- LOG NATIVO DO MOTOR FFMPEG (TAURI / RUST) ---');
  if (input.nativeBackendLog && input.nativeBackendLog.trim().length > 0) {
    lines.push(input.nativeBackendLog.trim());
  } else {
    lines.push(
      input.isTauriEnv
        ? '(sem linhas registradas pelo motor nativo nesta sessão)'
        : '(modo Web — motor nativo Tauri não está ativo)'
    );
  }

  lines.push('', '============================================================');

  return redactSensitiveSecrets(lines.join('\n'), explicitSecrets);
}
