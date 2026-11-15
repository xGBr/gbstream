import type {
  CaptureProfile,
  RecordingConfig,
  TextOverlay,
} from '../types/studio';

export const DEFAULT_CAPTURE_PROFILE: CaptureProfile = {
  resolution: 'native',
  fps: 'auto',
  pixelFormat: 'NV12',
  audioDelayMs: 0,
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
