export type NavTab = 'studio' | 'streamer' | 'audio' | 'overlays' | 'recording';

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

export type FrameGenMethod =
  | 'temporal_blend'
  | 'optical_flow_gpu'
  | 'external_lossless';

export type FrameGenMotionSource = 'zero_motion' | 'optical_flow';

export type FrameGenMultiplier = 2 | 3 | 4;

export interface FrameGenConfig {
  enabled: boolean;
  method: FrameGenMethod;
  motionSource: FrameGenMotionSource;
  multiplier: FrameGenMultiplier;
  performanceMode: boolean;
  strictPacing: boolean;
  adaptiveMultiplier: boolean;
  framePacingRepair: boolean;
  autoHudLock: boolean;
  edgeProtection: boolean;
  motionQuality: 'low' | 'medium' | 'high';
}

export interface StudioEnhancementsConfig {
  sharpness: number;
  lowLatencyMode: boolean;
  instantReplayEnabled: boolean;
  instantReplaySec: 15 | 30 | 60;
  showSafeGrid: boolean;
  mirrorHorizontal: boolean;
}

export type StudioInspectorTab =
  | 'quality'
  | 'framegen'
  | 'color'
  | 'audio'
  | 'display';

export interface AudioOutputDevice {
  deviceId: string;
  label: string;
  source?: 'browser' | 'tauri';
  isVirtualCable?: boolean;
}

export type ShareAudioMode = 'stream' | 'teamspeak';

export interface ShareAudioConfig {
  enabled: boolean;
  mode: ShareAudioMode;
  outputId: string;
  gain: number;
}

export type StreamerAlertType = 'follow' | 'sub' | 'donation' | 'chat';

export interface StreamerAlertEvent {
  id: string;
  type: StreamerAlertType;
  author: string;
  message?: string;
  amountBrl?: number;
  createdAtMs: number;
}

export interface DonationGoalConfig {
  enabled: boolean;
  title: string;
  currentBrl: number;
  targetBrl: number;
}

export interface ChatAlertConfig {
  enabled: boolean;
  showInCanvas: boolean;
  soundAlert: boolean;
  durationSec: number;
  minDonationBrl: number;
}

export interface AudioInputDevice {
  deviceId: string;
  label: string;
  isElgato: boolean;
}

export interface MicInputConfig {
  enabled: boolean;
  deviceId: string;
  gain: number;
  muted: boolean;
  noiseSuppression: boolean;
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
  cpuPercent?: number;
  memoryPercent?: number;
  goalSummary?: string;
  goalPercent?: string;
  goalCurrentBrl?: string;
  goalTargetBrl?: string;
  latestAlertText?: string;
}

export type SystemLoadLevel = 'normal' | 'elevated' | 'overloaded';

export interface SystemPerformanceMetrics {
  cpuPercent: number;
  cpuCores: number;
  cpuModel: string;
  memoryPercent: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  jsHeapUsedMb?: number;
  jsHeapLimitMb?: number;
  renderFps: number;
  frameTimeMs: number;
  source: 'host' | 'browser';
  timestampMs: number;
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

export type StreamPlatformId = 'twitch' | 'youtube' | 'kick' | 'tiktok';

export type StreamEncoder =
  | 'h264_nvenc'
  | 'h264_qsv'
  | 'h264_amf'
  | 'h264_videotoolbox'
  | 'libx264';

export interface StreamPlatformConfig {
  id: StreamPlatformId;
  name: string;
  enabled: boolean;
  rtmpUrl: string;
  streamKey: string;
  channelHandle: string;
  streamTitle: string;
  category: string;
  clientId: string;
  accessToken: string;
  broadcastId: string;
}

export interface StreamBroadcastConfig {
  encoder: StreamEncoder;
  resolution: '1920x1080' | '1280x720' | '2560x1440';
  fps: 30 | 60 | 120;
  bitrateKbps: number;
  audioBitrateKbps: 160 | 256 | 320;
  includeOverlays: boolean;
  recordBackup: boolean;
}

export interface StreamTargetDiagnostic {
  id: StreamPlatformId;
  reachable: boolean;
  protocol: 'rtmp' | 'rtmps' | 'invalid';
  host: string;
  port: number;
  latencyMs?: number;
  detail: string;
}

