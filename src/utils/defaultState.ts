import type {
  AudioHardwareCapabilities,
  AudioLimiterConfig,
  AudioMeterLevels,
  AudioQualityConfig,
  CaptureProfile,
  ChatAlertConfig,
  ConsoleGameProfile,
  FilterPresetOption,
  DonationGoalConfig,
  FacecamConfig,
  FrameGenConfig,
  HotkeyActionId,
  HotkeyBindings,
  HotkeyCategory,
  HotkeyPresetId,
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
    description: 'Corrige sinal HDMI em faixa limitada (Limited RGB): 16 vira preto e 235 vira branco, sem mexer na saturação.',
    brightness: 102,
    contrast: 115,
    saturate: 100,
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

/** Padrão fiel à placa de captura: nenhuma correção de cor até o usuário pedir. */
export const DEFAULT_IMAGE_CONFIG: ImageAdjustmentConfig = {
  preset: 'original',
  brightness: 100,
  contrast: 100,
  saturate: 100,
};

export const DEFAULT_FRAME_GEN_CONFIG: FrameGenConfig = {
  enabled: false,
  method: 'optical_flow_gpu',
  multiplier: 2,
  performanceMode: false,
  adaptiveMultiplier: false,
  motionQuality: 'medium',
};

/** Os ids ('dlss5_on' etc.) ficam como estão porque já estão salvos nas configurações dos usuários. */
export const FILTER_PRESETS: FilterPresetOption[] = [
  {
    id: 'dlss5_on',
    label: 'Nitidez + Frame Gen 2X',
    shortLabel: 'NITIDEZ + FG',
    description: 'Nitidez adaptativa, suavização de bordas e Frame Gen 2X com proteção de HUD e bordas.',
    badge: '2X · FG',
    sharpness: 52,
    antiAliasing: 'smart',
    clarityBoost: 42,
    lowLatencyMode: true,
    frameGenEnabled: true,
    frameGenMultiplier: 2,
    frameGenPerformanceMode: false,
    imagePreset: 'original',
  },
  {
    id: 'dlss5_off_60fps',
    label: 'Fiel à Captura 60 FPS',
    shortLabel: 'FIEL 60 FPS',
    description: '60 FPS nativos sem Frame Gen e sem correção de cor: imagem fiel à placa de captura.',
    badge: '60 FPS',
    sharpness: 28,
    antiAliasing: 'subtle',
    clarityBoost: 0,
    lowLatencyMode: true,
    frameGenEnabled: false,
    frameGenMultiplier: 2,
    frameGenPerformanceMode: false,
    imagePreset: 'original',
  },
  {
    id: 'vanilla',
    label: 'VANILLA',
    shortLabel: 'VANILLA',
    description: 'Sinal bruto direto da placa sem sharpening, antiserrilhado ou Frame Gen.',
    badge: 'PURO',
    sharpness: 0,
    antiAliasing: 'off',
    clarityBoost: 0,
    lowLatencyMode: true,
    frameGenEnabled: false,
    frameGenMultiplier: 2,
    frameGenPerformanceMode: false,
    imagePreset: 'original',
  },
  {
    id: 'dlss_lvl2',
    label: 'Nitidez Alta + Frame Gen',
    shortLabel: 'NITIDEZ ALTA',
    description: 'Realce forte de detalhes com cores vívidas e Frame Gen 2X em modo Performance.',
    badge: 'ALTA',
    sharpness: 74,
    antiAliasing: 'off',
    clarityBoost: 60,
    lowLatencyMode: true,
    frameGenEnabled: true,
    frameGenMultiplier: 2,
    frameGenPerformanceMode: true,
    imagePreset: 'vivid',
  },
  {
    id: 'dlss_lvl2_aa',
    label: 'Nitidez Alta + Antisserrilhado',
    shortLabel: 'ALTA + AA',
    description: 'Realce forte de detalhes com suavização leve de bordas contra serrilhados e Frame Gen 2X.',
    badge: 'ALTA · AA',
    sharpness: 64,
    antiAliasing: 'strong',
    clarityBoost: 48,
    lowLatencyMode: true,
    frameGenEnabled: true,
    frameGenMultiplier: 2,
    frameGenPerformanceMode: false,
    imagePreset: 'switch2_deep',
  },
];

export const DEFAULT_STUDIO_ENHANCEMENTS: StudioEnhancementsConfig = {
  sharpness: 28,
  filterPreset: 'dlss5_off_60fps',
  antiAliasing: 'subtle',
  clarityBoost: 20,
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
  toggleCaptureConnection: 'Alt+V',
  forceReconnect: 'Alt+Shift+R',
  toggleRecording: 'F9',
  saveReplayClip: 'F10',
  takeScreenshot: 'Alt+S',
  toggleInstantReplay: 'Alt+Shift+C',
  toggleHdmiMute: 'Alt+M',
  toggleMicMute: 'Alt+Shift+M',
  toggleZeroLatency: 'Alt+Z',
  toggleFullscreen: 'F11',
  toggleFitMode: 'Alt+A',
  toggleOverlays: 'Alt+O',
  toggleInspectorSidebar: 'Alt+B',
  toggleFrameGen: 'Alt+G',
  toggleLiveStream: 'Alt+L',
  sceneGame: 'Alt+1',
  sceneChat: 'Alt+2',
  sceneBrb: 'Alt+3',
  toggleTranslation: 'Alt+T',
};

export const HOTKEY_PRESETS: Array<{
  id: HotkeyPresetId;
  name: string;
  subtitle: string;
  bindings: HotkeyBindings;
}> = [
  {
    id: 'capiview_obs',
    name: 'Padrão CapiView (OBS)',
    subtitle: 'F9 Gravar · F10 Replay · F11 Tela Cheia · Alt+S Print · Alt+V Placa',
    bindings: { ...DEFAULT_HOTKEY_BINDINGS },
  },
  {
    id: 'shadowplay',
    name: 'NVIDIA ShadowPlay',
    subtitle: 'Alt+F9 Gravar · Alt+F10 Replay · Alt+F1 Print · Alt+F8 Live',
    bindings: {
      toggleCaptureConnection: 'Alt+V',
      forceReconnect: 'Alt+Shift+R',
      toggleRecording: 'Alt+F9',
      saveReplayClip: 'Alt+F10',
      takeScreenshot: 'Alt+F1',
      toggleInstantReplay: 'Alt+Shift+F10',
      toggleHdmiMute: 'Alt+M',
      toggleMicMute: 'Alt+Shift+M',
      toggleZeroLatency: 'Alt+Z',
      toggleFullscreen: 'F11',
      toggleFitMode: 'Alt+A',
      toggleOverlays: 'Alt+O',
      toggleInspectorSidebar: 'Alt+B',
      toggleFrameGen: 'Alt+G',
      toggleLiveStream: 'Alt+F8',
      sceneGame: 'Alt+1',
      sceneChat: 'Alt+2',
      sceneBrb: 'Alt+3',
      toggleTranslation: 'Alt+T',
    },
  },
  {
    id: 'function_keys',
    name: 'Teclas F2–F11 (1 Mão)',
    subtitle: 'Toque único sem modificadores para usar jogando no controle',
    bindings: {
      toggleCaptureConnection: 'F2',
      forceReconnect: 'F4',
      toggleRecording: 'F9',
      saveReplayClip: 'F10',
      takeScreenshot: 'F8',
      toggleInstantReplay: 'Shift+F10',
      toggleHdmiMute: 'F6',
      toggleMicMute: 'F7',
      toggleZeroLatency: 'F3',
      toggleFullscreen: 'F11',
      toggleFitMode: 'Alt+A',
      toggleOverlays: 'Alt+O',
      toggleInspectorSidebar: 'Alt+B',
      toggleFrameGen: 'Alt+G',
      toggleLiveStream: 'Shift+F9',
      sceneGame: 'Alt+1',
      sceneChat: 'Alt+2',
      sceneBrb: 'Alt+3',
      toggleTranslation: 'Alt+T',
    },
  },
];

export const HOTKEY_CATEGORY_LABELS: Array<{
  id: HotkeyCategory;
  label: string;
}> = [
  { id: 'capture', label: 'Placa de Captura & Hardware' },
  { id: 'recording', label: 'Gravação, Screenshot & Replay' },
  { id: 'audio', label: 'Áudio & Latência' },
  { id: 'studio', label: 'Tela Cheia, Live & Studio' },
];

export const HOTKEY_ACTION_LABELS: Array<{
  id: HotkeyActionId;
  category: HotkeyCategory;
  label: string;
  description: string;
  featuredInSidebar?: boolean;
}> = [
  {
    id: 'toggleCaptureConnection',
    category: 'capture',
    label: 'Conectar / Desconectar Placa',
    description: 'Liga ou desliga a captura USB/HDMI voltando ao logo CapiView.',
    featuredInSidebar: true,
  },
  {
    id: 'forceReconnect',
    category: 'capture',
    label: 'Forçar Reconexão da Placa',
    description: 'Reinicia o sinal USB/HDMI caso a imagem congele ou caia.',
    featuredInSidebar: true,
  },
  {
    id: 'toggleFrameGen',
    category: 'capture',
    label: 'Ativar / Desativar Frame Gen',
    description: 'Liga ou desliga a geração de quadros (interpolação) em tempo real.',
  },
  {
    id: 'toggleRecording',
    category: 'recording',
    label: 'Iniciar / Parar Gravação',
    description: 'Alterna a gravação local MKV/MP4 (padrão OBS / Captura).',
    featuredInSidebar: true,
  },
  {
    id: 'takeScreenshot',
    category: 'recording',
    label: 'Capturar Screenshot (PNG)',
    description: 'Tira uma foto instantânea do vídeo e envia para a Galeria.',
    featuredInSidebar: true,
  },
  {
    id: 'saveReplayClip',
    category: 'recording',
    label: 'Salvar Clipe (Replay)',
    description: 'Salva o buffer do Replay Instantâneo na Galeria.',
    featuredInSidebar: true,
  },
  {
    id: 'toggleInstantReplay',
    category: 'recording',
    label: 'Ativar / Pausar Replay Instantâneo',
    description: 'Liga ou desliga o buffer circular de clipe instantâneo.',
  },
  {
    id: 'toggleHdmiMute',
    category: 'audio',
    label: 'Mutar / Desmutar Som da Captura',
    description: 'Silencia ou ativa o áudio HDMI do jogo no fone.',
    featuredInSidebar: true,
  },
  {
    id: 'toggleMicMute',
    category: 'audio',
    label: 'Mutar / Desmutar Microfone',
    description: 'Silencia rapidamente o microfone na live ou gravação (padrão Discord).',
    featuredInSidebar: true,
  },
  {
    id: 'toggleZeroLatency',
    category: 'audio',
    label: 'Alternar Modo Latência Zero',
    description: 'Desativa buffers extras de áudio quando a placa está conectada.',
  },
  {
    id: 'toggleFullscreen',
    category: 'studio',
    label: 'Alternar Tela Cheia',
    description: 'Entra ou sai do modo tela cheia do Studio (padrão F11).',
    featuredInSidebar: true,
  },
  {
    id: 'toggleFitMode',
    category: 'studio',
    label: 'Ajuste de Tela (Cover / Contain)',
    description: 'Alterna entre preencher a tela inteira ou exibir sem cortes.',
  },
  {
    id: 'toggleOverlays',
    category: 'studio',
    label: 'Ocultar / Exibir Sobreposições',
    description: 'Mostra ou esconde textos, metas e alertas sobre o vídeo.',
  },
  {
    id: 'toggleInspectorSidebar',
    category: 'studio',
    label: 'Abrir / Ocultar Painel Lateral',
    description: 'Expande ou recolhe o inspetor lateral do Studio (padrão IDE).',
  },
  {
    id: 'toggleLiveStream',
    category: 'studio',
    label: 'Iniciar / Parar Transmissão ao Vivo',
    description: 'Inicia ou encerra o broadcast configurado no Modo Streamer.',
  },
  {
    id: 'sceneGame',
    category: 'studio',
    label: 'Cena: Jogo',
    description: 'Volta ao normal: restaura o áudio do jogo e do microfone como estavam.',
  },
  {
    id: 'sceneChat',
    category: 'studio',
    label: 'Cena: Só conversa',
    description: 'Silencia o som do jogo e mantém o microfone aberto.',
  },
  {
    id: 'sceneBrb',
    category: 'studio',
    label: 'Cena: Volto já',
    description: 'Cobre a imagem com a tela "Volto já" (inclusive na live) e silencia jogo e microfone.',
  },
  {
    id: 'toggleTranslation',
    category: 'studio',
    label: 'Ligar/desligar tradução do jogo',
    description: 'Liga ou desliga a tradução em tempo real do texto do jogo (inglês → português).',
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
