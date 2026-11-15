export type NavTab = 'studio' | 'overlays' | 'recording' | 'tauri';

export type CapturePixelFormat = 'NV12' | 'YUY2' | 'MJPEG';

export type VideoFitMode = 'contain' | 'cover';

export type ImagePresetId =
  | 'original'
  | 'full_range'
  | 'switch2_deep'
  | 'samsung_odyssey'
  | 'vivid'
  | 'custom';

export interface ImageAdjustmentConfig {
  preset: ImagePresetId;
  brightness: number;
  contrast: number;
  saturate: number;
}

export interface AudioOutputDevice {
  deviceId: string;
  label: string;
  source?: 'browser' | 'tauri';
}

export interface AudioInputDevice {
  deviceId: string;
  label: string;
  isElgato: boolean;
}

export interface CaptureProfile {
  resolution: 'native' | '1920x1080' | '1280x720' | '2560x1440' | '3840x2160';
  fps: 'auto' | 30 | 60 | 120 | 144;
  pixelFormat: CapturePixelFormat;
  audioDelayMs: number;
}

export interface TextOverlay {
  id: string;
  label: string;
  text: string;
  visible: boolean;
  xPercent: number;
  yPercent: number;
  fontSize: number;
  fontFamily: 'Plus Jakarta Sans' | 'DM Sans' | 'JetBrains Mono';
  textColor: string;
  bgColor: string;
  bgOpacity: number;
}

export interface TauriSourceFile {
  path: string;
  language: string;
  description: string;
  content: string;
}

export interface CaptureTelemetry {
  uptimeSec: number;
  fps: number;
  bitrateKbps: number;
}

export type RecordingFormat = 'mp4' | 'mkv';

export type RecordingQualityPreset =
  | 'standard'
  | 'high_bitrate'
  | 'master_archive'
  | 'custom';

export interface RecordingConfig {
  outputDir: string;
  format: RecordingFormat;
  filenamePattern: string;
  qualityPreset: RecordingQualityPreset;
  bitrateKbps: number;
  splitAudioTracks: boolean;
}

export interface RecordingSession {
  id: string;
  fileName: string;
  outputDir: string;
  format: RecordingFormat;
  durationSec: number;
  estimatedSizeMb: number;
  createdAtMs: number;
  downloadUrl?: string;
}
