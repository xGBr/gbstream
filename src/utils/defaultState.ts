import type {
  CaptureProfile,
  ImageAdjustmentConfig,
  ImagePresetId,
  RecordingConfig,
  TextOverlay,
} from '../types/studio';

export const DEFAULT_CAPTURE_PROFILE: CaptureProfile = {
  resolution: 'native',
  fps: 'auto',
  pixelFormat: 'NV12',
  audioDelayMs: 0,
};

export const IMAGE_PRESET_OPTIONS: Array<{
  id: Exclude<ImagePresetId, 'custom'>;
  label: string;
  description: string;
  brightness: number;
  contrast: number;
  saturate: number;
}> = [
  {
    id: 'switch2_deep',
    label: 'Switch 2 · Preto Profundo',
    description: 'Remove aspecto lavado do Switch 2 / HD60 S+ mantendo detalhes nas sombras.',
    brightness: 96,
    contrast: 124,
    saturate: 116,
  },
  {
    id: 'full_range',
    label: 'Expandir RGB (16-235 → 0-255)',
    description: 'Corrige sinal HDMI em faixa limitada (Limited RGB) para preto e branco puros.',
    brightness: 100,
    contrast: 117,
    saturate: 108,
  },
  {
    id: 'samsung_odyssey',
    label: 'Samsung Odyssey G5 (VA)',
    description: 'Calibrado para o contraste do LS27CG552ELMZD com pretos firmes.',
    brightness: 94,
    contrast: 128,
    saturate: 120,
  },
  {
    id: 'vivid',
    label: 'Vívido / Cores Vibrantes',
    description: 'Aumenta contraste e saturação para jogos coloridos da Nintendo.',
    brightness: 102,
    contrast: 120,
    saturate: 132,
  },
  {
    id: 'original',
    label: 'Original (Sem Correção)',
    description: 'Exibe o sinal bruto da placa de captura sem ajustes.',
    brightness: 100,
    contrast: 100,
    saturate: 100,
  },
];

export const DEFAULT_IMAGE_CONFIG: ImageAdjustmentConfig = {
  preset: 'switch2_deep',
  brightness: 96,
  contrast: 124,
  saturate: 116,
};

export const DEFAULT_OVERLAYS: TextOverlay[] = [
  {
    id: 'ov-capture-header',
    label: 'Status da Captura',
    text: 'HD60 S+ · {{fps}} FPS · {{uptime}}',
    visible: false,
    xPercent: 4,
    yPercent: 5,
    fontSize: 18,
    fontFamily: 'JetBrains Mono',
    textColor: '#F4F4F5',
    bgColor: '#09090B',
    bgOpacity: 0.78,
  },
  {
    id: 'ov-lower-third',
    label: 'Rótulo Inferior',
    text: 'Elgato HD60 S+ · Captura HDMI',
    visible: false,
    xPercent: 4,
    yPercent: 86,
    fontSize: 20,
    fontFamily: 'Plus Jakarta Sans',
    textColor: '#FFFFFF',
    bgColor: '#18181B',
    bgOpacity: 0.82,
  },
];

export const DEFAULT_RECORDING_CONFIG: RecordingConfig = {
  outputDir: 'C:\\Users\\Gabriel\\Videos\\PulseCast',
  format: 'mkv',
  filenamePattern: 'PulseCast_{data}_{hora}',
  qualityPreset: 'high_bitrate',
  bitrateKbps: 16000,
  splitAudioTracks: true,
};
