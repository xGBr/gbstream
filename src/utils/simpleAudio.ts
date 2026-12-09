import type { AudioOutputDevice, AudioQualityConfig } from '../types/studio';

export type OutputKind = 'default' | 'headset' | 'speaker' | 'tv' | 'virtual' | 'other';

export interface OutputChoice {
  deviceId: string;
  label: string;
  kind: OutputKind;
}

const CHROMIUM_PREFIX = /^(default|padrão|padrao|communications|comunicações|comunicacoes)\s*-\s*/i;

function classifyOutput(label: string, virtual?: boolean): OutputKind {
  if (virtual) return 'virtual';
  if (/headset|headphone|fone|auricular|airpods|arctis|hyperx|buds|cloud/i.test(label)) return 'headset';
  if (/hdmi|displayport|nvidia|amd high definition|monitor|tv\b|samsung|lg\b/i.test(label)) return 'tv';
  if (/speaker|alto-?falante|caixa|altavoz|realtek|soundbar|echo|jbl/i.test(label)) return 'speaker';
  return 'other';
}

/**
 * Lista de saídas como o Windows as mostra: "Padrão do Windows" primeiro e depois cada dispositivo
 * com o nome do próprio sistema, sem duplicatas nem as entradas "Comunicações" repetidas.
 */
export function buildOutputChoices(outputs: AudioOutputDevice[]): OutputChoice[] {
  const choices: OutputChoice[] = [];
  const seen = new Set<string>();
  let defaultName: string | null = null;

  for (const dev of outputs) {
    const raw = dev.label.trim();
    if (dev.deviceId === 'communications' || /^(communications|comunicações|comunicacoes)\s*-/i.test(raw)) continue;
    if (dev.deviceId === 'default') {
      const name = raw.replace(CHROMIUM_PREFIX, '').replace(/\s*\(padrão\)\s*$/i, '').trim();
      defaultName = name && !/^padrão do sistema$/i.test(name) ? name : null;
      continue;
    }
    const label = raw.replace(CHROMIUM_PREFIX, '').replace(/\s*\(padrão\)\s*$/i, '').trim() || raw;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    choices.push({ deviceId: dev.deviceId, label, kind: classifyOutput(label, dev.isVirtualCable) });
  }

  return [
    {
      deviceId: 'default',
      label: defaultName ? `Padrão do Windows (${defaultName})` : 'Padrão do Windows',
      kind: 'default',
    },
    ...choices,
  ];
}

export type AudioQualityChoiceId = 'compat' | 'standard' | 'lossless';

export interface AudioQualityChoice {
  id: AudioQualityChoiceId;
  label: string;
  hint: string;
  patch: Pick<AudioQualityConfig, 'recordingCodec' | 'recordingBitrateKbps' | 'sampleRateHz' | 'bitDepth'>;
}

export const AUDIO_QUALITY_CHOICES: AudioQualityChoice[] = [
  {
    id: 'compat',
    label: 'Compatível',
    hint: 'AAC 192 kbps · funciona em qualquer player',
    patch: { recordingCodec: 'aac', recordingBitrateKbps: 192, sampleRateHz: 48000, bitDepth: 16 },
  },
  {
    id: 'standard',
    label: 'Padrão',
    hint: 'Opus 320 kbps · ótima qualidade, arquivo leve',
    patch: { recordingCodec: 'opus', recordingBitrateKbps: 320, sampleRateHz: 48000, bitDepth: 24 },
  },
  {
    id: 'lossless',
    label: 'Sem perdas',
    hint: 'FLAC 24 bits · arquivo grande, exige MKV',
    patch: { recordingCodec: 'flac', recordingBitrateKbps: 320, sampleRateHz: 48000, bitDepth: 24 },
  },
];

/** Qual opção simples descreve a configuração atual; null se foi ajustada à mão (configs antigas). */
export function detectAudioQualityChoice(config: AudioQualityConfig): AudioQualityChoiceId | null {
  const found = AUDIO_QUALITY_CHOICES.find(
    (c) =>
      c.patch.recordingCodec === config.recordingCodec &&
      c.patch.sampleRateHz === config.sampleRateHz &&
      (config.recordingCodec === 'flac' || c.patch.recordingBitrateKbps === config.recordingBitrateKbps)
  );
  return found?.id ?? null;
}
