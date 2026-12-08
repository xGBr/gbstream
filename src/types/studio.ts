export type NavTab = 'studio' | 'streamer' | 'audio' | 'overlays' | 'recording' | 'gallery';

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

export type FilterPresetId =
  | 'dlss5_on'
  | 'dlss5_off_60fps'
  | 'vanilla'
  | 'dlss_lvl2'
  | 'dlss_lvl2_aa';

export type AntiAliasingLevel = 'off' | 'subtle' | 'smart' | 'strong';

export interface FilterPresetOption {
  id: FilterPresetId;
  label: string;
  shortLabel: string;
  description: string;
  badge: string;
  sharpness: number;
  antiAliasing: AntiAliasingLevel;
  clarityBoost: number;
  lowLatencyMode: boolean;
  frameGenEnabled: boolean;
  frameGenMultiplier: FrameGenMultiplier;
  frameGenPerformanceMode: boolean;
  frameGenAutoHudLock: boolean;
  frameGenEdgeProtection: boolean;
  imagePreset: Exclude<ImagePresetId, 'custom'>;
}

export interface StudioEnhancementsConfig {
  sharpness: number;
  /** Nome do campo mantido por compatibilidade com configurações já salvas. */
  dlssPreset: FilterPresetId;
  antiAliasing: AntiAliasingLevel;
  clarityBoost: number;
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
  maxChannels?: number;
  maxSampleRateHz?: number;
}

export type AudioChannelLayout =
  | 'auto'
  | 'stereo_2_0'
  | 'surround_5_1'
  | 'surround_7_1';

export type AudioSampleRateHz = 48000 | 96000 | 192000;

export type AudioBitDepth = 16 | 24;

export type AudioRecordingCodec = 'aac' | 'opus' | 'flac' | 'pcm_24';

export interface AudioQualityConfig {
  channelLayout: AudioChannelLayout;
  sampleRateHz: AudioSampleRateHz;
  bitDepth: AudioBitDepth;
  recordingCodec: AudioRecordingCodec;
  recordingBitrateKbps: 192 | 320 | 512 | 768;
  directLpcmPassthrough: boolean;
  headphoneDownmixStereo: boolean;
  zeroLatencyMode: boolean;
}

export interface AudioHardwareCapabilities {
  probed: boolean;
  deviceLabel: string;
  maxChannels: number;
  activeChannels: number;
  maxSampleRateHz: number;
  activeSampleRateHz: number;
  maxSampleSizeBits: number;
  supportsSurround51: boolean;
  supportsSurround71: boolean;
  supportsHiRes96k: boolean;
  supportsHiRes192k: boolean;
  source: 'browser' | 'tauri' | 'none';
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

export interface VideoCropConfig {
  topPercent: number;
  bottomPercent: number;
  leftPercent: number;
  rightPercent: number;
}

export type FacecamCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface FacecamConfig {
  enabled: boolean;
  deviceId: string;
  corner: FacecamCorner;
  sizePercent: number;
  borderRadiusPx: number;
  mirror: boolean;
  borderColor: string;
}

export interface AudioLimiterConfig {
  enabled: boolean;
  thresholdDb: number; // -20 .. -1
  applyToMic: boolean;
}

export interface AudioMeterLevels {
  hdmiPeakPct: number;
  hdmiRmsPct: number;
  hdmiDb: number;
  hdmiClipping: boolean;
  micPeakPct: number;
  micRmsPct: number;
  micDb: number;
  micClipping: boolean;
  masterPeakPct: number;
  masterDb: number;
  masterClipping: boolean;
  limiterReductionDb: number;
  active: boolean;
}

export interface ConsoleGameProfile {
  id: string;
  name: string;
  tag: string;
  builtIn?: boolean;
  captureProfile: CaptureProfile;
  imageConfig: ImageAdjustmentConfig;
  frameGenConfig: FrameGenConfig;
  cropConfig: VideoCropConfig;
  fitMode: VideoFitMode;
  hdrEnabled: boolean;
}

export type HotkeyCategory =
  | 'capture'
  | 'recording'
  | 'audio'
  | 'studio';

export type HotkeyPresetId = 'capiview_obs' | 'shadowplay' | 'function_keys';

export type HotkeyActionId =
  | 'toggleCaptureConnection'
  | 'forceReconnect'
  | 'toggleRecording'
  | 'saveReplayClip'
  | 'takeScreenshot'
  | 'toggleInstantReplay'
  | 'toggleHdmiMute'
  | 'toggleMicMute'
  | 'toggleZeroLatency'
  | 'toggleFullscreen'
  | 'toggleFitMode'
  | 'toggleOverlays'
  | 'toggleInspectorSidebar'
  | 'toggleFrameGen'
  | 'toggleLiveStream';

export type HotkeyBindings = Record<HotkeyActionId, string>;

export type GalleryItemKind = 'screenshot' | 'replay_clip' | 'recording';

export interface GalleryMediaItem {
  id: string;
  kind: GalleryItemKind;
  fileName: string;
  outputDir: string;
  mimeType: string;
  sizeMb: number;
  durationSec?: number;
  width?: number;
  height?: number;
  createdAtMs: number;
  url: string;
  trimStartSec?: number;
  trimEndSec?: number;
}

export type ScreenShareDisplaySurface = 'monitor' | 'window' | 'browser';

export interface ScreenShareState {
  active: boolean;
  displaySurface: ScreenShareDisplaySurface;
  includeAudio: boolean;
  sourceLabel: string | null;
  status: string | null;
}

export interface StudioQuickActions {
  toggleCaptureConnection: () => void;
  takeScreenshot: () => void;
  saveReplayClip: () => void;
  forceReconnect: () => void;
  toggleFullscreen: () => void;
  startScreenShare: (options?: {
    displaySurface?: ScreenShareDisplaySurface;
    includeAudio?: boolean;
  }) => Promise<boolean>;
  stopScreenShare: () => void;
}

