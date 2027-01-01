import type {
  AudioHardwareCapabilities,
  AudioLimiterConfig,
  AudioMeterLevels,
  AudioQualityConfig,
  CaptureProfile,
  ConsoleGameProfile,
  FilterPresetOption,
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
  StudioEnhancementsConfig,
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
    description: 'Aumenta contraste e saturação para jogos coloridos e vibrantes.',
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
    label: 'Sinal puro',
    shortLabel: 'SINAL PURO',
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
  showSafeGrid: false,
  mirrorHorizontal: false,
  integerScaling: false,
  scanlines: 0,
};

export const DEFAULT_RECORDING_CONFIG: RecordingConfig = {
  outputDir: '',
  format: 'mkv',
  filenamePattern: 'CapiView_{data}_{hora}',
  qualityPreset: 'high_bitrate',
  bitrateKbps: 16000,
  splitAudioTracks: true,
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
  borderColor: '#ff9d24',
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
  toggleRecordingPause: 'Alt+R',
  addBookmark: 'Alt+K',
  takeScreenshot: 'Alt+S',
  toggleHdmiMute: 'Alt+M',
  toggleMicMute: 'Alt+Shift+M',
  toggleZeroLatency: 'Alt+Z',
  toggleFullscreen: 'F11',
  toggleFitMode: 'Alt+A',
  toggleInspectorSidebar: 'Alt+B',
  toggleFrameGen: 'Alt+G',
  toggleTranslation: 'Alt+T',
  translateNow: 'Alt+Shift+T',
  compareOriginal: 'Alt+O',
  toggleCompareSplit: 'Alt+D',
  cycleConsoleProfile: 'Alt+Shift+P',
  toggleAlwaysOnTop: 'Alt+P',
  toggleCompactMode: 'Alt+C',
  volumeUp: 'Alt+ArrowUp',
  volumeDown: 'Alt+ArrowDown',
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
    subtitle: 'F9 Gravar · F11 Tela Cheia · Alt+S Print · Alt+V Placa',
    bindings: { ...DEFAULT_HOTKEY_BINDINGS },
  },
  {
    id: 'shadowplay',
    name: 'NVIDIA ShadowPlay',
    subtitle: 'Alt+F9 Gravar · Alt+F1 Print',
    bindings: {
      toggleCaptureConnection: 'Alt+V',
      forceReconnect: 'Alt+Shift+R',
      toggleRecording: 'Alt+F9',
      toggleRecordingPause: 'Alt+R',
      addBookmark: 'Alt+K',
      takeScreenshot: 'Alt+F1',
      toggleHdmiMute: 'Alt+M',
      toggleMicMute: 'Alt+Shift+M',
      toggleZeroLatency: 'Alt+Z',
      toggleFullscreen: 'F11',
      toggleFitMode: 'Alt+A',
      toggleInspectorSidebar: 'Alt+B',
      toggleFrameGen: 'Alt+G',
      toggleTranslation: 'Alt+T',
      translateNow: 'Alt+Shift+T',
      compareOriginal: 'Alt+O',
      toggleCompareSplit: 'Alt+D',
      cycleConsoleProfile: 'Alt+Shift+P',
      toggleAlwaysOnTop: 'Alt+P',
      toggleCompactMode: 'Alt+C',
      volumeUp: 'Alt+ArrowUp',
      volumeDown: 'Alt+ArrowDown',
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
      toggleRecordingPause: 'Alt+R',
      addBookmark: 'Alt+K',
      takeScreenshot: 'F8',
      toggleHdmiMute: 'F6',
      toggleMicMute: 'F7',
      toggleZeroLatency: 'F3',
      toggleFullscreen: 'F11',
      toggleFitMode: 'Alt+A',
      toggleInspectorSidebar: 'Alt+B',
      toggleFrameGen: 'Alt+G',
      toggleTranslation: 'Alt+T',
      translateNow: 'Alt+Shift+T',
      compareOriginal: 'Alt+O',
      toggleCompareSplit: 'Alt+D',
      cycleConsoleProfile: 'Alt+Shift+P',
      toggleAlwaysOnTop: 'Alt+P',
      toggleCompactMode: 'Alt+C',
      volumeUp: 'Alt+ArrowUp',
      volumeDown: 'Alt+ArrowDown',
    },
  },
];

export const HOTKEY_CATEGORY_LABELS: Array<{
  id: HotkeyCategory;
  label: string;
}> = [
  { id: 'capture', label: 'Placa de Captura & Hardware' },
  { id: 'recording', label: 'Gravação & Screenshot' },
  { id: 'audio', label: 'Áudio & Latência' },
  { id: 'studio', label: 'Tela Cheia & Studio' },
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
    id: 'toggleRecordingPause',
    category: 'recording',
    label: 'Pausar / Retomar Gravação',
    description: 'Pausa a gravação em andamento sem fechar o arquivo; o trecho pausado não entra no vídeo.',
  },
  {
    id: 'addBookmark',
    category: 'recording',
    label: 'Marcar momento na gravação',
    description: 'Marca o segundo exato da gravação. Na Galeria, os marcadores levam direto àquele ponto do vídeo.',
  },
  {
    id: 'takeScreenshot',
    category: 'recording',
    label: 'Capturar Screenshot (PNG)',
    description: 'Tira uma foto instantânea do vídeo e envia para a Galeria.',
    featuredInSidebar: true,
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
    description: 'Silencia rapidamente o microfone na gravação (padrão Discord).',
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
    id: 'toggleInspectorSidebar',
    category: 'studio',
    label: 'Abrir / fechar Configurações',
    description: 'Alterna entre a tela de Configurações (Qualidade, Frame Gen, Cor, Áudio, Tela e Tradução) e a Captura USB.',
  },
  {
    id: 'toggleTranslation',
    category: 'studio',
    label: 'Ligar/desligar tradução do jogo',
    description: 'Liga ou desliga a tradução em tempo real do texto do jogo (inglês → português).',
  },
  {
    id: 'translateNow',
    category: 'studio',
    label: 'Traduzir a tela agora',
    description:
      'Lê e traduz a tela inteira uma única vez (menus, inventário, tutoriais) e deixa a tradução na tela por alguns segundos. Aperte de novo para limpar.',
  },
  {
    id: 'compareOriginal',
    category: 'studio',
    label: 'Ver o original (segurar)',
    description:
      'Enquanto a tecla estiver apertada, mostra o sinal puro da placa, sem filtros nem ajustes. Solte para voltar. Não vale durante a gravação.',
  },
  {
    id: 'toggleCompareSplit',
    category: 'studio',
    label: 'Dividir antes e depois',
    description: 'Liga ou desliga a tela dividida: o original à esquerda e a imagem com ajustes à direita.',
  },
  {
    id: 'cycleConsoleProfile',
    category: 'studio',
    label: 'Próximo perfil de console/jogo',
    description: 'Passa para o próximo perfil da lista (imagem, corte e Frame Gen) e mostra o nome dele.',
  },
  {
    id: 'toggleAlwaysOnTop',
    category: 'studio',
    label: 'Janela sempre no topo',
    description: 'Mantém o CapiView por cima das outras janelas.',
  },
  {
    id: 'toggleCompactMode',
    category: 'studio',
    label: 'Mini-player (janela compacta)',
    description: 'Reduz a janela para só o vídeo, sempre no topo. Repita o atalho para voltar.',
  },
  {
    id: 'volumeUp',
    category: 'audio',
    label: 'Aumentar volume do jogo',
    description: 'Sobe 5% o volume do som da placa.',
  },
  {
    id: 'volumeDown',
    category: 'audio',
    label: 'Diminuir volume do jogo',
    description: 'Desce 5% o volume do som da placa.',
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
