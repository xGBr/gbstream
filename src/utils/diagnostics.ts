import type { SignalHealth } from './signalHealth';

export interface DiagnosticData {
  appVersion: string | null;
  deviceLabel: string | null;
  deviceCount: number;
  signalWidth: number | null;
  signalHeight: number | null;
  signalFps: number | null;
  measuredFps: number;
  targetFps: number;
  monitorFps: number;
  canvasWidth: number;
  canvasHeight: number;
  health: SignalHealth;
  connected: boolean;
  frameGenEnabled: boolean;
  recording: boolean;
  userAgent: string;
  generatedAt: Date;
}

const HEALTH_LABEL: Record<SignalHealth, string> = {
  ok: 'ok',
  frozen: 'sem quadros novos',
  black: 'imagem preta',
};

/** Texto curto, sem dados pessoais, para colar numa conversa de suporte. */
export function buildDiagnosticReport(d: DiagnosticData): string {
  const size =
    d.signalWidth && d.signalHeight ? `${d.signalWidth}×${d.signalHeight}` : 'não informado pela placa';
  const lines = [
    'Diagnóstico CapiView',
    `Gerado em: ${d.generatedAt.toISOString()}`,
    `Versão do app: ${d.appVersion ?? 'desconhecida (versão web)'}`,
    `Placa: ${d.deviceLabel ?? 'nenhuma'} (${d.deviceCount} dispositivo(s) de vídeo)`,
    `Conectada: ${d.connected ? 'sim' : 'não'}`,
    `Sinal informado pela placa: ${size}${d.signalFps ? ` a ${d.signalFps} fps` : ''}`,
    `FPS medido de verdade: ${d.measuredFps}`,
    `FPS alvo da captura: ${d.targetFps} · monitor: ${d.monitorFps} Hz`,
    `Tamanho de saída: ${d.canvasWidth}×${d.canvasHeight}`,
    `Saúde do sinal: ${HEALTH_LABEL[d.health]}`,
    `Geração de Quadros: ${d.frameGenEnabled ? 'ligada' : 'desligada'} · gravando: ${d.recording ? 'sim' : 'não'}`,
    `Sistema: ${d.userAgent}`,
  ];
  return lines.join('\n');
}

/** Copia para a área de transferência; devolve false se o sistema bloquear. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
