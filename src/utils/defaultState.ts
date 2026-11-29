import type {
  AudioHardwareCapabilities,
  AudioLimiterConfig,
  AudioMeterLevels,
  AudioQualityConfig,
  CaptureProfile,
  ChatAlertConfig,
  ConsoleGameProfile,
  DonationGoalConfig,
  FacecamConfig,
  FrameGenConfig,
  HotkeyActionId,
  HotkeyBindings,
  ImageAdjustmentConfig,
  ImagePresetId,
  MicInputConfig,
  RecordingConfig,
  StreamBroadcastConfig,
  StreamerAlertEvent,
  StreamPlatformConfig,
  StreamPlatformId,
  StudioEnhancementsConfig,
  TextOverlay,
  VideoCropConfig,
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
    label: 'Preto Profundo (Console / HDMI)',
    description: 'Remove o aspecto lavado típico de placas de captura mantendo detalhes nas sombras.',
    brightness: 96,
    contrast: 124,
    saturate: 116,
  },
  {
    id: 'full_range',
    label: 'Expansão RGB (16–235 → 0–255)',
    description: 'Corrige sinal HDMI em faixa limitada (Limited RGB) para preto e branco puros.',
    brightness: 100,
    contrast: 117,
    saturate: 108,
  },
  {
    id: 'samsung_odyssey',
    label: 'Alto Contraste (Painel VA / Escuro)',
    description: 'Contraste firme e saturação equilibrada para monitores de alto contraste ou ambiente escuro.',
    brightness: 94,
    contrast: 128,
    saturate: 120,
  },
  {
    id: 'vivid',
    label: 'Vívido (Cores Vibrantes)',
    description: 'Aumenta contraste e saturação para jogos coloridos e transmissões vibrantes.',
    brightness: 102,
    contrast: 120,
    saturate: 132,
  },
  {
    id: 'original',
    label: 'Original (Sem Correção)',
    description: 'Exibe o sinal bruto da placa de captura sem ajustes de cor.',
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

export const DEFAULT_FRAME_GEN_CONFIG: FrameGenConfig = {
  enabled: false,
  method: 'temporal_blend',
  motionSource: 'optical_flow',
  multiplier: 2,
  performanceMode: false,
  strictPacing: false,
  adaptiveMultiplier: false,
  framePacingRepair: false,
  autoHudLock: true,
  edgeProtection: true,
  motionQuality: 'medium',
};

export const DEFAULT_STUDIO_ENHANCEMENTS: StudioEnhancementsConfig = {
  sharpness: 0,
  lowLatencyMode: true,
  instantReplayEnabled: false,
  instantReplaySec: 30,
  showSafeGrid: false,
  mirrorHorizontal: false,
};

export const DEFAULT_OVERLAYS: TextOverlay[] = [
  {
    id: 'ov-capture-header',
    label: 'Status da Captura',
    text: 'Captura · {{fps}} FPS · {{uptime}}',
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
    text: 'Placa de Captura · Sinal HDMI',
    visible: false,
    xPercent: 4,
    yPercent: 86,
    fontSize: 20,
    fontFamily: 'Plus Jakarta Sans',
    textColor: '#FFFFFF',
    bgColor: '#18181B',
    bgOpacity: 0.82,
  },
  {
    id: 'ov-donation-goal',
    label: 'Meta de Doações',
    text: '{{meta}}',
    visible: false,
    xPercent: 4,
    yPercent: 18,
    fontSize: 18,
    fontFamily: 'Plus Jakarta Sans',
    textColor: '#ECFDF5',
    bgColor: '#064E3B',
    bgOpacity: 0.84,
  },
  {
    id: 'ov-chat-alert',
    label: 'Último Alerta do Chat',
    text: '{{ultimo_alerta}}',
    visible: false,
    xPercent: 4,
    yPercent: 74,
    fontSize: 18,
    fontFamily: 'Plus Jakarta Sans',
    textColor: '#FFF1F2',
    bgColor: '#881337',
    bgOpacity: 0.86,
  },
];

export const DEFAULT_DONATION_GOAL: DonationGoalConfig = {
  enabled: true,
  title: 'Meta da Live · Novos Jogos',
  currentBrl: 120,
  targetBrl: 500,
};

export const DEFAULT_CHAT_ALERT_CONFIG: ChatAlertConfig = {
  enabled: true,
  showInCanvas: true,
  soundAlert: true,
  durationSec: 5,
  minDonationBrl: 5,
};

export const DEFAULT_STREAMER_ALERTS: StreamerAlertEvent[] = [
  {
    id: 'alert-seed-1',
    type: 'donation',
    author: 'Rafael_SP',
    message: 'Bora zerar hoje!',
    amountBrl: 25,
    createdAtMs: 1700000000000,
  },
  {
    id: 'alert-seed-2',
    type: 'follow',
    author: 'LunaPlays',
    createdAtMs: 1699999900000,
  },
];

export const DEFAULT_RECORDING_CONFIG: RecordingConfig = {
  outputDir: 'C:\\Users\\Gabriel\\Videos\\CapiView',
  format: 'mkv',
  filenamePattern: 'CapiView_{data}_{hora}',
  qualityPreset: 'high_bitrate',
  bitrateKbps: 16000,
  splitAudioTracks: true,
};

export interface StreamPlatformMeta {
  id: StreamPlatformId;
  name: string;
  accentColor: string;
  badgeTextColor: string;
  ingestPresets: Array<{ label: string; url: string }>;
  rtmpPlaceholder: string;
  keyPlaceholder: string;
  keyGuide: string;
  dashboardUrlLabel: string;
  channelLabel: string;
  channelPlaceholder: string;
  clientIdLabel: string;
  tokenLabel: string;
  broadcastIdLabel: string;
  recommendedBitrateNote: string;
}

export const STREAM_PLATFORM_META: Record<StreamPlatformId, StreamPlatformMeta> = {
  twitch: {
    id: 'twitch',
    name: 'Twitch',
    accentColor: '#9146FF',
    badgeTextColor: '#E9D5FF',
    ingestPresets: [
      { label: 'São Paulo (Brasil)', url: 'rtmp://sao01.contribute.live-video.net/app' },
      { label: 'Rio de Janeiro (Brasil)', url: 'rtmp://rio01.contribute.live-video.net/app' },
      { label: 'Global Automático', url: 'rtmp://live.twitch.tv/app' },
    ],
    rtmpPlaceholder: 'rtmp://sao01.contribute.live-video.net/app',
    keyPlaceholder: 'live_000000000_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    keyGuide: 'Painel do Criador → Configurações → Transmissão → Chave de transmissão principal.',
    dashboardUrlLabel: 'dashboard.twitch.tv',
    channelLabel: 'Canal Twitch (para Chat IRC)',
    channelPlaceholder: 'ex: seucanal',
    clientIdLabel: 'Client ID (opcional Helix API)',
    tokenLabel: 'OAuth Token (oauth:... opcional)',
    broadcastIdLabel: 'User ID (opcional)',
    recommendedBitrateNote: 'Recomendado Twitch: 6.000 kbps · 1080p60 · Keyframe 2s.',
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube Live',
    accentColor: '#FF0000',
    badgeTextColor: '#FECACA',
    ingestPresets: [
      { label: 'YouTube Primário (RTMP)', url: 'rtmp://a.rtmp.youtube.com/live2' },
      { label: 'YouTube Backup (RTMP)', url: 'rtmp://b.rtmp.youtube.com/live2?backup=1' },
      { label: 'YouTube Seguro (RTMPS)', url: 'rtmps://a.rtmps.youtube.com/live2' },
    ],
    rtmpPlaceholder: 'rtmp://a.rtmp.youtube.com/live2',
    keyPlaceholder: 'xxxx-xxxx-xxxx-xxxx-xxxx',
    keyGuide: 'YouTube Studio → Criar → Transmitir ao vivo → Chave da transmissão.',
    dashboardUrlLabel: 'studio.youtube.com',
    channelLabel: 'Handle / ID do Canal',
    channelPlaceholder: 'ex: @seucanal ou UC...',
    clientIdLabel: 'API Key / Client ID (opcional Chat)',
    tokenLabel: 'Access Token OAuth (opcional)',
    broadcastIdLabel: 'Live Video ID (opcional)',
    recommendedBitrateNote: 'YouTube aceita até 25.000 kbps (1440p60) ou 9.000 kbps (1080p60).',
  },
  kick: {
    id: 'kick',
    name: 'Kick',
    accentColor: '#53FC18',
    badgeTextColor: '#DCFCE7',
    ingestPresets: [
      {
        label: 'Kick Global (RTMPS)',
        url: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app',
      },
    ],
    rtmpPlaceholder: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app',
    keyPlaceholder: 'sk_us-west-2_xxxxxxxxxxxxxxxxxxxx',
    keyGuide: 'Kick Creator Dashboard → Settings → Stream Key (copie Stream URL e Stream Key).',
    dashboardUrlLabel: 'kick.com/dashboard',
    channelLabel: 'Slug do Canal Kick',
    channelPlaceholder: 'ex: seucanal',
    clientIdLabel: 'Client ID / App Key (opcional)',
    tokenLabel: 'Bearer Token (opcional)',
    broadcastIdLabel: 'Chatroom ID (opcional)',
    recommendedBitrateNote: 'Kick recomenda RTMPS em até 8.000 kbps (1080p60) e keyframe 2s.',
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok LIVE',
    accentColor: '#FE2C55',
    badgeTextColor: '#FFE4E6',
    ingestPresets: [
      { label: 'Servidor Dinâmico (cole URL do TikTok LIVE)', url: '' },
    ],
    rtmpPlaceholder: 'rtmps://push-rtmp-... (copie do painel TikTok LIVE)',
    keyPlaceholder: 'stream-xxxxxxxxxxxxxxxx?expire=...',
    keyGuide: 'TikTok LIVE / LIVE Center → Transmitir com RTMP → copie URL do Servidor + Chave (mudam a cada live).',
    dashboardUrlLabel: 'tiktok.com/live',
    channelLabel: '@Usuário TikTok',
    channelPlaceholder: 'ex: @seuperfil',
    clientIdLabel: 'App Key / Session ID (opcional)',
    tokenLabel: 'Cookie / Access Token (opcional)',
    broadcastIdLabel: 'Room ID (opcional)',
    recommendedBitrateNote: 'TikTok exige URL do servidor + chave gerada para a sessão (4.000–6.000 kbps).',
  },
};

export const DEFAULT_STREAM_PLATFORMS: StreamPlatformConfig[] = [
  {
    id: 'twitch',
    name: 'Twitch',
    enabled: false,
    rtmpUrl: 'rtmp://sao01.contribute.live-video.net/app',
    streamKey: '',
    channelHandle: '',
    streamTitle: 'Jogando ao Vivo · Placa de Captura',
    category: 'Gameplay',
    clientId: '',
    accessToken: '',
    broadcastId: '',
  },
  {
    id: 'youtube',
    name: 'YouTube Live',
    enabled: false,
    rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
    streamKey: '',
    channelHandle: '',
    streamTitle: 'Gameplay ao Vivo · Placa de Captura',
    category: 'Jogos',
    clientId: '',
    accessToken: '',
    broadcastId: '',
  },
  {
    id: 'kick',
    name: 'Kick',
    enabled: false,
    rtmpUrl: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app',
    streamKey: '',
    channelHandle: '',
    streamTitle: 'Transmissão ao Vivo · CapiView',
    category: 'Games',
    clientId: '',
    accessToken: '',
    broadcastId: '',
  },
  {
    id: 'tiktok',
    name: 'TikTok LIVE',
    enabled: false,
    rtmpUrl: '',
    streamKey: '',
    channelHandle: '',
    streamTitle: 'Gameplay ao Vivo · CapiView',
    category: 'Gaming',
    clientId: '',
    accessToken: '',
    broadcastId: '',
  },
];

export const DEFAULT_STREAM_BROADCAST_CONFIG: StreamBroadcastConfig = {
  encoder: 'h264_nvenc',
  resolution: '1920x1080',
  fps: 60,
  bitrateKbps: 6000,
  audioBitrateKbps: 160,
  includeOverlays: true,
  recordBackup: false,
};

export const DEFAULT_MIC_CONFIG: MicInputConfig = {
  enabled: false,
  deviceId: '',
  gain: 85,
  muted: false,
  noiseSuppression: true,
};

export const DEFAULT_AUDIO_QUALITY_CONFIG: AudioQualityConfig = {
  channelLayout: 'auto',
  sampleRateHz: 48000,
  bitDepth: 24,
  recordingCodec: 'opus',
  recordingBitrateKbps: 320,
  directLpcmPassthrough: true,
  headphoneDownmixStereo: true,
  zeroLatencyMode: false,
};

export const DEFAULT_AUDIO_CAPABILITIES: AudioHardwareCapabilities = {
  probed: false,
  deviceLabel: 'Aguardando placa de captura',
  maxChannels: 2,
  activeChannels: 2,
  maxSampleRateHz: 48000,
  activeSampleRateHz: 48000,
  maxSampleSizeBits: 16,
  supportsSurround51: false,
  supportsSurround71: false,
  supportsHiRes96k: false,
  supportsHiRes192k: false,
  source: 'none',
};

export const DEFAULT_VIDEO_CROP_CONFIG: VideoCropConfig = {
  topPercent: 0,
  bottomPercent: 0,
  leftPercent: 0,
  rightPercent: 0,
};

export const DEFAULT_FACECAM_CONFIG: FacecamConfig = {
  enabled: false,
  deviceId: '',
  corner: 'bottom-right',
  sizePercent: 22,
  borderRadiusPx: 14,
  mirror: true,
  borderColor: '#F59E0B',
};

export const DEFAULT_AUDIO_LIMITER_CONFIG: AudioLimiterConfig = {
  enabled: true,
  thresholdDb: -6,
  applyToMic: true,
};

export const INITIAL_AUDIO_METER_LEVELS: AudioMeterLevels = {
  hdmiPeakPct: 0,
  hdmiRmsPct: 0,
  hdmiDb: -60,
  hdmiClipping: false,
  micPeakPct: 0,
  micRmsPct: 0,
  micDb: -60,
  micClipping: false,
  masterPeakPct: 0,
  masterDb: -60,
  masterClipping: false,
  limiterReductionDb: 0,
  active: false,
};

export const DEFAULT_HOTKEY_BINDINGS: HotkeyBindings = {
  toggleRecording: 'Alt+R',
  saveReplayClip: 'Alt+C',
  takeScreenshot: 'Alt+S',
  toggleHdmiMute: 'Alt+M',
  toggleMicMute: 'Alt+Shift+M',
  forceReconnect: 'Alt+K',
  toggleFullscreen: 'Alt+F',
};

export const HOTKEY_ACTION_LABELS: Array<{
  id: HotkeyActionId;
  label: string;
  description: string;
}> = [
  {
    id: 'toggleRecording',
    label: 'Iniciar / Parar Gravação',
    description: 'Alterna a gravação local MKV/MP4.',
  },
  {
    id: 'saveReplayClip',
    label: 'Salvar Clipe (Replay)',
    description: 'Salva o buffer do Replay Instantâneo na Galeria.',
  },
  {
    id: 'takeScreenshot',
    label: 'Capturar Screenshot (PNG)',
    description: 'Tira uma foto instantânea do vídeo e envia à Galeria.',
  },
  {
    id: 'toggleHdmiMute',
    label: 'Mutar / Desmutar Captura',
    description: 'Silencia ou ativa o som HDMI no seu fone.',
  },
  {
    id: 'toggleMicMute',
    label: 'Mutar / Desmutar Microfone',
    description: 'Silencia rapidamente o microfone na live/gravação.',
  },
  {
    id: 'forceReconnect',
    label: 'Forçar Reconexão da Placa',
    description: 'Reinicia o sinal USB/HDMI caso a imagem caia.',
  },
  {
    id: 'toggleFullscreen',
    label: 'Alternar Tela Cheia',
    description: 'Entra ou sai do modo tela cheia do Studio.',
  },
];

export const DEFAULT_CONSOLE_PROFILES: ConsoleGameProfile[] = [
  {
    id: 'profile-console-4k',
    name: 'Console 4K / HDR',
    tag: '4K · HDR',
    builtIn: true,
    captureProfile: {
      resolution: 'native',
      fps: 'auto',
      pixelFormat: 'NV12',
      audioDelayMs: 0,
    },
    imageConfig: {
      preset: 'switch2_deep',
      brightness: 96,
      contrast: 124,
      saturate: 116,
    },
    frameGenConfig: { ...DEFAULT_FRAME_GEN_CONFIG, enabled: false },
    cropConfig: { ...DEFAULT_VIDEO_CROP_CONFIG },
    fitMode: 'cover',
    hdrEnabled: true,
  },
  {
    id: 'profile-handheld-1080',
    name: 'Portátil / 1080p60',
    tag: '1080p · 60fps',
    builtIn: true,
    captureProfile: {
      resolution: '1920x1080',
      fps: 60,
      pixelFormat: 'NV12',
      audioDelayMs: 0,
    },
    imageConfig: {
      preset: 'full_range',
      brightness: 100,
      contrast: 117,
      saturate: 108,
    },
    frameGenConfig: { ...DEFAULT_FRAME_GEN_CONFIG, enabled: false },
    cropConfig: { ...DEFAULT_VIDEO_CROP_CONFIG },
    fitMode: 'contain',
    hdrEnabled: false,
  },
  {
    id: 'profile-retro-43',
    name: 'Retrô 4:3 / Overscan',
    tag: 'Retrô · Crop',
    builtIn: true,
    captureProfile: {
      resolution: '1920x1080',
      fps: 60,
      pixelFormat: 'YUY2',
      audioDelayMs: 0,
    },
    imageConfig: {
      preset: 'samsung_odyssey',
      brightness: 94,
      contrast: 128,
      saturate: 120,
    },
    frameGenConfig: { ...DEFAULT_FRAME_GEN_CONFIG, enabled: false },
    cropConfig: {
      topPercent: 2,
      bottomPercent: 2,
      leftPercent: 12,
      rightPercent: 12,
    },
    fitMode: 'contain',
    hdrEnabled: false,
  },
];
