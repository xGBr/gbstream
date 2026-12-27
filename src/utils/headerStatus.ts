import type { AudioHardwareCapabilities, AudioQualityConfig } from '../types/studio';

/** "1080p60": altura e taxa de quadros do sinal, no formato que o jogador reconhece. */
export function formatSignalShort(height: number, fps: number): string {
  const h = Math.round(height);
  const f = Math.round(fps);
  if (!(h > 0)) return '';
  return f > 0 ? `${h}p${f}` : `${h}p`;
}

/** "242 GB" (ou "1,2 TB"): espaço livre em bytes, arredondado para leitura rápida. */
export function formatStorage(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  const gb = bytes / 1024 ** 3;
  if (gb >= 1000) return `${(gb / 1024).toFixed(1).replace('.', ',')} TB`;
  if (gb >= 10) return `${Math.round(gb)} GB`;
  return `${gb.toFixed(1).replace('.', ',')} GB`;
}

const CHANNEL_NAMES: Record<number, string> = { 1: 'Mono', 2: 'Stereo', 6: '5.1', 8: '7.1' };

/** "Stereo 48 kHz": o que a captura de áudio está usando (medido, ou o configurado se ainda não mediu). */
export function describeAudioFormat(
  quality: Pick<AudioQualityConfig, 'channelLayout' | 'sampleRateHz'>,
  caps: Pick<AudioHardwareCapabilities, 'probed' | 'activeChannels' | 'activeSampleRateHz'>
): string {
  let channels = 2;
  if (quality.channelLayout === 'surround_5_1') channels = 6;
  else if (quality.channelLayout === 'surround_7_1') channels = 8;
  else if (quality.channelLayout === 'auto' && caps.probed && caps.activeChannels > 0) {
    channels = caps.activeChannels;
  }
  const rate = caps.probed && caps.activeSampleRateHz > 0 ? caps.activeSampleRateHz : quality.sampleRateHz;
  const khz = Number((rate / 1000).toFixed(1));
  return `${CHANNEL_NAMES[channels] ?? `${channels} canais`} ${khz} kHz`;
}
