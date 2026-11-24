import type {
  CaptureTelemetry,
  DonationGoalConfig,
  FrameGenConfig,
  RecordingConfig,
  RecordingFormat,
  StreamBroadcastConfig,
  StreamerAlertEvent,
  StreamPlatformConfig,
  SystemLoadLevel,
  TextOverlay,
} from '../types/studio';

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function formatUptime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function resolveOverlayTokens(
  template: string,
  telemetry: CaptureTelemetry
): string {
  return template
    .replace(/\{\{uptime\}\}/gi, formatUptime(telemetry.uptimeSec))
    .replace(/\{\{fps\}\}/gi, String(telemetry.fps))
    .replace(/\{\{bitrate\}\}/gi, `${telemetry.bitrateKbps} kbps`)
    .replace(/\{\{cpu\}\}/gi, `${Math.round(telemetry.cpuPercent ?? 0)}%`)
    .replace(/\{\{ram\}\}/gi, `${Math.round(telemetry.memoryPercent ?? 0)}%`)
    .replace(/\{\{meta\}\}/gi, telemetry.goalSummary ?? 'Meta: R$ 0 / R$ 500 (0%)')
    .replace(/\{\{meta_pct\}\}/gi, telemetry.goalPercent ?? '0%')
    .replace(/\{\{meta_valor\}\}/gi, telemetry.goalCurrentBrl ?? 'R$ 0,00')
    .replace(/\{\{meta_alvo\}\}/gi, telemetry.goalTargetBrl ?? 'R$ 500,00')
    .replace(/\{\{ultimo_alerta\}\}/gi, telemetry.latestAlertText ?? 'Aguardando alertas do chat');
}

export function clampOverlayPosition(
  xPercent: number,
  yPercent: number
): { xPercent: number; yPercent: number } {
  const clamp = (val: number) => Math.min(95, Math.max(2, Number(val.toFixed(1))));
  return {
    xPercent: clamp(xPercent),
    yPercent: clamp(yPercent),
  };
}

export function validateRecordingConfig(
  config: RecordingConfig
): ValidationResult {
  if (!config.outputDir.trim()) {
    return {
      valid: false,
      error: 'Informe o diretório de destino para salvar a gravação local.',
    };
  }

  const pattern = config.filenamePattern.trim();
  if (!pattern) {
    return {
      valid: false,
      error: 'Informe um padrão de nome para o arquivo de gravação.',
    };
  }

  if (/[<>:"/\\|?*]/.test(pattern)) {
    return {
      valid: false,
      error: 'O nome do arquivo não pode conter caracteres inválidos (< > : " / \\ | ? *).',
    };
  }

  if (config.bitrateKbps < 2000 || config.bitrateKbps > 60000) {
    return {
      valid: false,
      error: 'Bitrate de gravação deve ficar entre 2.000 e 60.000 kbps.',
    };
  }

  return { valid: true };
}

export function buildRecordingFileName(
  pattern: string,
  format: RecordingFormat,
  date: Date = new Date()
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const dataStr = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const horaStr = `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;

  const cleanBase = (pattern.trim() || 'ARACAST_{data}_{hora}')
    .replace(/\{data\}/gi, dataStr)
    .replace(/\{hora\}/gi, horaStr)
    .replace(/[<>:"/\\|?*]/g, '_');

  return `${cleanBase}.${format}`;
}

export function estimateRecordingSizeMb(
  videoBitrateKbps: number,
  durationSec: number,
  audioBitrateKbps = 192
): number {
  const safeSec = Math.max(0, durationSec);
  const totalKbps = Math.max(0, videoBitrateKbps) + audioBitrateKbps;
  const mb = (totalKbps * safeSec) / 8 / 1024;
  return Number(mb.toFixed(1));
}

export interface DisplayResolutionInfo {
  width: number;
  height: number;
  label: string;
}

export function detectNativeDisplayResolution(
  screenWidth: number,
  screenHeight: number,
  devicePixelRatio = 1
): DisplayResolutionInfo {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const rawW = Math.max(1280, Math.round((screenWidth || 1920) * safeDpr));

  // Ajusta para proporção 16:9 padrão da HD60 S+
  const width = Math.min(3840, rawW);
  const height = Math.min(2160, Math.round((width * 9) / 16));

  let tier = 'HD';
  if (width >= 3840) tier = '4K UHD';
  else if (width >= 2560) tier = 'QuadHD';
  else if (width >= 1920) tier = 'Full HD';

  return {
    width,
    height,
    label: `${width}×${height} (${tier})`,
  };
}

export function resolveCanvasDimensions(
  captureResolution: string,
  nativeDisplay: DisplayResolutionInfo
): { width: number; height: number } {
  if (captureResolution === 'native') {
    return { width: nativeDisplay.width, height: nativeDisplay.height };
  }
  const match = /^(\d+)x(\d+)$/.exec(captureResolution);
  if (match) {
    const w = Math.max(1280, Math.min(3840, Number(match[1])));
    const h = Math.max(720, Math.min(2160, Number(match[2])));
    return { width: w, height: h };
  }
  return { width: nativeDisplay.width, height: nativeDisplay.height };
}

export function mapPointerToCanvasPercent(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  canvasWidth: number,
  canvasHeight: number,
  fitMode: 'contain' | 'cover'
): { xPercent: number; yPercent: number } {
  if (rect.width <= 0 || rect.height <= 0 || canvasWidth <= 0 || canvasHeight <= 0) {
    return { xPercent: 50, yPercent: 50 };
  }

  const scale =
    fitMode === 'cover'
      ? Math.max(rect.width / canvasWidth, rect.height / canvasHeight)
      : Math.min(rect.width / canvasWidth, rect.height / canvasHeight);

  const renderedW = canvasWidth * scale;
  const renderedH = canvasHeight * scale;
  const offsetX = (rect.width - renderedW) / 2;
  const offsetY = (rect.height - renderedH) / 2;

  const xPercent = ((clientX - rect.left - offsetX) / renderedW) * 100;
  const yPercent = ((clientY - rect.top - offsetY) / renderedH) * 100;

  return { xPercent, yPercent };
}

const STANDARD_REFRESH_RATES = [30, 60, 75, 100, 120, 144, 165, 180, 240];

export function snapRefreshRateHz(measuredHz: number): number {
  if (!Number.isFinite(measuredHz) || measuredHz < 24 || measuredHz > 360) {
    return 60;
  }
  let best = 60;
  let minDiff = Infinity;
  for (const rate of STANDARD_REFRESH_RATES) {
    const diff = Math.abs(measuredHz - rate);
    if (diff < minDiff) {
      minDiff = diff;
      best = rate;
    }
  }
  return minDiff <= 6 ? best : Math.round(measuredHz);
}

export function isElgatoAudioDevice(label: string): boolean {
  return /elgato|hd60|game capture|cam link|hdmi|usb3\.0 audio|345f:|0fd9:|avermedia|digital audio interface|interface de áudio digital/i.test(
    label
  );
}

export function isVirtualAudioCableDevice(label: string): boolean {
  return /vb-audio|cable input|cable-\w+ input|voicemeeter|wave link|stream|obs|virtual audio|blackhole|loopback|mixagem estéreo|stereo mix/i.test(
    label
  );
}

export function pickPreferredVirtualOutput<T extends { deviceId: string; label: string }>(
  outputs: T[]
): T | undefined {
  return outputs.find((dev) => isVirtualAudioCableDevice(dev.label));
}

export function formatBrl(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  return `R$ ${safe.toFixed(2).replace('.', ',')}`;
}

export function calculateGoalProgress(goal: DonationGoalConfig): {
  percent: number;
  percentLabel: string;
  currentLabel: string;
  targetLabel: string;
  summary: string;
} {
  const target = Math.max(1, Number(goal.targetBrl) || 1);
  const current = Math.max(0, Number(goal.currentBrl) || 0);
  const rawPct = Math.round((current / target) * 100);
  const percent = Math.min(100, Math.max(0, rawPct));
  const currentLabel = formatBrl(current);
  const targetLabel = formatBrl(target);
  const title = goal.title.trim() || 'Meta de Doações';
  return {
    percent,
    percentLabel: `${rawPct}%`,
    currentLabel,
    targetLabel,
    summary: `${title}: ${currentLabel} / ${targetLabel} (${rawPct}%)`,
  };
}

export function formatStreamerAlertText(alert: StreamerAlertEvent): string {
  const author = alert.author.trim() || 'Espectador';
  const msg = alert.message?.trim();
  if (alert.type === 'donation') {
    const amount = formatBrl(alert.amountBrl ?? 0);
    return msg ? `${author} doou ${amount}: "${msg}"` : `${author} doou ${amount}!`;
  }
  if (alert.type === 'sub') {
    return msg ? `Novo Sub: ${author} — "${msg}"` : `Novo Sub: ${author}!`;
  }
  if (alert.type === 'chat') {
    return msg ? `${author}: ${msg}` : `${author} enviou mensagem no chat`;
  }
  return `Novo Follow: ${author}!`;
}

export function upsertStreamerOverlayLayer(
  overlays: TextOverlay[],
  layer: TextOverlay
): TextOverlay[] {
  const exists = overlays.some((ov) => ov.id === layer.id);
  if (exists) {
    return overlays.map((ov) => (ov.id === layer.id ? { ...ov, ...layer } : ov));
  }
  return [...overlays, layer];
}

export function detectHdrCompatibility(
  dynamicRangeHigh: boolean,
  colorGamutP3: boolean
): { supported: boolean; label: string } {
  if (dynamicRangeHigh) {
    return { supported: true, label: 'HDR10 Compatível' };
  }
  if (colorGamutP3) {
    return { supported: false, label: 'Wide Gamut (ative HDR no Windows)' };
  }
  return { supported: false, label: 'Monitor SDR' };
}

export function buildCanvasFilterString(config: {
  brightness: number;
  contrast: number;
  saturate: number;
}): string {
  const b = Math.min(200, Math.max(50, Math.round(config.brightness)));
  const c = Math.min(200, Math.max(50, Math.round(config.contrast)));
  const s = Math.min(200, Math.max(0, Math.round(config.saturate)));
  if (b === 100 && c === 100 && s === 100) {
    return 'none';
  }
  return `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
}

export function maskStreamKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return 'Não configurada';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function parseRtmpEndpoint(rtmpUrl: string): {
  valid: boolean;
  protocol: 'rtmp' | 'rtmps' | 'invalid';
  host: string;
  port: number;
} {
  const trimmed = rtmpUrl.trim();
  const match = /^(rtmps?):\/\/([^/:?#\s]+)(?::(\d+))?(?:\/.*)?$/i.exec(trimmed);
  if (!match) {
    return { valid: false, protocol: 'invalid', host: '', port: 0 };
  }
  const protocol = match[1].toLowerCase() === 'rtmps' ? 'rtmps' : 'rtmp';
  const host = match[2];
  const explicitPort = match[3] ? Number(match[3]) : 0;
  const port = explicitPort > 0 && explicitPort <= 65535 ? explicitPort : protocol === 'rtmps' ? 443 : 1935;
  return { valid: true, protocol, host, port };
}

export function validateStreamPlatform(platform: StreamPlatformConfig): ValidationResult & {
  protocol: 'rtmp' | 'rtmps' | 'invalid';
  host: string;
  port: number;
} {
  const { valid: endpointValid, protocol, host, port } = parseRtmpEndpoint(platform.rtmpUrl);
  if (!endpointValid) {
    return {
      valid: false,
      error:
        platform.id === 'tiktok'
          ? 'Cole a URL do servidor RTMP/RTMPS gerada no painel do TikTok LIVE.'
          : `URL do servidor RTMP inválida para ${platform.name} (use rtmp:// ou rtmps://).`,
      protocol,
      host,
      port,
    };
  }

  const key = platform.streamKey.trim();
  if (!key) {
    return {
      valid: false,
      error: `Informe a Chave de Transmissão (Stream Key) de ${platform.name}.`,
      protocol,
      host,
      port,
    };
  }

  if (/\s/.test(key) || key.length < 6) {
    return {
      valid: false,
      error: `Chave de Transmissão de ${platform.name} parece incompleta ou contém espaços.`,
      protocol,
      host,
      port,
    };
  }

  return { valid: true, protocol, host, port };
}

export function validateBroadcastTargets(
  platforms: StreamPlatformConfig[],
  broadcastConfig: StreamBroadcastConfig
): ValidationResult & { readyPlatforms: StreamPlatformConfig[] } {
  const enabled = platforms.filter((p) => p.enabled);
  if (enabled.length === 0) {
    return {
      valid: false,
      error: 'Ative pelo menos uma plataforma (Twitch, YouTube, Kick ou TikTok) antes de iniciar.',
      readyPlatforms: [],
    };
  }

  for (const p of enabled) {
    const check = validateStreamPlatform(p);
    if (!check.valid) {
      return {
        valid: false,
        error: check.error,
        readyPlatforms: [],
      };
    }
  }

  if (broadcastConfig.bitrateKbps < 1500 || broadcastConfig.bitrateKbps > 50000) {
    return {
      valid: false,
      error: 'O bitrate da live deve ficar entre 1.500 e 50.000 kbps.',
      readyPlatforms: [],
    };
  }

  return { valid: true, readyPlatforms: enabled };
}

export function buildTauriBroadcastPayload(params: {
  platforms: StreamPlatformConfig[];
  broadcastConfig: StreamBroadcastConfig;
  recordingConfig: RecordingConfig;
  audioDelayMs: number;
  videoDeviceName?: string;
  audioDeviceName?: string;
}) {
  const [wStr, hStr] = params.broadcastConfig.resolution.split('x');
  const width = Number(wStr) || 1920;
  const height = Number(hStr) || 1080;

  return {
    video_device_name: params.videoDeviceName || 'Game Capture HD60 S+',
    audio_device_name: params.audioDeviceName || 'Interface de áudio digital (Game Capture HD60 S+)',
    mic_device_name: null,
    audio_delay_ms: params.audioDelayMs,
    encoder: params.broadcastConfig.encoder,
    bitrate_kbps: params.broadcastConfig.bitrateKbps,
    fps: params.broadcastConfig.fps,
    width,
    height,
    targets: params.platforms.map((p) => ({
      id: p.id,
      name: p.name,
      enabled: p.enabled,
      rtmp_url: p.rtmpUrl.trim(),
      stream_key: p.streamKey.trim(),
    })),
    recording: params.broadcastConfig.recordBackup
      ? {
          enabled: true,
          output_dir: params.recordingConfig.outputDir,
          format: params.recordingConfig.format,
          filename: buildRecordingFileName(
            params.recordingConfig.filenamePattern,
            params.recordingConfig.format
          ),
          split_audio_tracks: params.recordingConfig.splitAudioTracks,
        }
      : null,
  };
}

export function formatMemoryGb(mb: number): string {
  const safeMb = Number.isFinite(mb) ? Math.max(0, mb) : 0;
  return `${(safeMb / 1024).toFixed(1)} GB`;
}

export function classifyPerformanceLoad(params: {
  cpuPercent: number;
  memoryPercent: number;
  renderFps?: number;
  targetFps?: number;
}): {
  level: SystemLoadLevel;
  label: string;
  hint: string;
} {
  const cpu = Math.min(100, Math.max(0, Number(params.cpuPercent) || 0));
  const mem = Math.min(100, Math.max(0, Number(params.memoryPercent) || 0));
  const targetFps = Math.max(1, Number(params.targetFps) || 60);
  const renderFps =
    typeof params.renderFps === 'number' && params.renderFps > 0
      ? params.renderFps
      : targetFps;
  const severeFrameDrop = renderFps < targetFps * 0.72;
  const moderateFrameDrop = renderFps < targetFps * 0.88;

  if (cpu >= 85 || mem >= 88 || severeFrameDrop) {
    return {
      level: 'overloaded',
      label: 'Sobrecarregado',
      hint: 'Uso crítico — risco de queda de quadros ou áudio picotado.',
    };
  }

  if (cpu >= 65 || mem >= 75 || moderateFrameDrop) {
    return {
      level: 'elevated',
      label: 'Carga Alta',
      hint: 'Sistema exigido — monitore FPS durante gravação ou live.',
    };
  }

  return {
    level: 'normal',
    label: 'Estável',
    hint: 'Folga de CPU e memória para captura sem engasgos.',
  };
}

export function buildDefaultOverlayResetPatch(
  overlay: TextOverlay,
  defaultOverlays: TextOverlay[]
): Partial<TextOverlay> {
  const factory = defaultOverlays.find((item) => item.id === overlay.id);
  if (factory) {
    return {
      label: factory.label,
      text: factory.text,
      xPercent: factory.xPercent,
      yPercent: factory.yPercent,
      fontSize: factory.fontSize,
      fontFamily: factory.fontFamily,
      textColor: factory.textColor,
      bgColor: factory.bgColor,
      bgOpacity: factory.bgOpacity,
    };
  }
  return {
    xPercent: 8,
    yPercent: 18,
    fontSize: 20,
    fontFamily: 'Plus Jakarta Sans',
    textColor: '#FFFFFF',
    bgColor: '#12151B',
    bgOpacity: 0.85,
  };
}

export function buildSharpenKernel(sharpness: number): string {
  const clamped = Math.min(100, Math.max(0, Number(sharpness) || 0));
  const amount = Number(((clamped / 100) * 0.85).toFixed(3));
  const center = Number((1 + 4 * amount).toFixed(3));
  const edge = Number((-amount).toFixed(3));
  return `0 ${edge} 0 ${edge} ${center} ${edge} 0 ${edge} 0`;
}

export interface FrameGenPlan {
  requestedFps: number;
  outputFps: number;
  effectiveMultiplier: number;
  exceedsMonitor: boolean;
  recommendedMultiplier: 2 | 3;
  estimatedLatencyMs: number;
  warningText: string | null;
}

export function evaluateFrameGenPlan(
  config: FrameGenConfig,
  sourceFps: number,
  monitorHz: number
): FrameGenPlan {
  const safeSource = Math.max(15, Math.round(sourceFps || 60));
  const safeMonitor = Math.max(30, Math.round(monitorHz || 60));

  if (!config.enabled) {
    return {
      requestedFps: safeSource,
      outputFps: safeSource,
      effectiveMultiplier: 1,
      exceedsMonitor: false,
      recommendedMultiplier: 2,
      estimatedLatencyMs: 0,
      warningText: null,
    };
  }

  const requestedFps = safeSource * config.multiplier;
  const exceedsMonitor = !config.adaptiveMultiplier && requestedFps > safeMonitor;
  const outputFps = config.adaptiveMultiplier
    ? Math.min(requestedFps, safeMonitor)
    : requestedFps;
  const effectiveMultiplier = Number((outputFps / safeSource).toFixed(2));
  const recommendedMultiplier: 2 | 3 = safeMonitor / safeSource >= 3 ? 3 : 2;

  const baseFrameMs = 1000 / safeSource;
  const pacingFactor = config.strictPacing ? 1.15 : 0.85;
  const repairMs = config.framePacingRepair ? 8 : 0;
  const perfOffset = config.performanceMode ? -2 : 2;
  const estimatedLatencyMs = Math.max(
    4,
    Math.round(baseFrameMs * pacingFactor + repairMs + perfOffset)
  );

  const warningText = exceedsMonitor
    ? `Taxa alvo (${requestedFps} fps) excede os ${safeMonitor} Hz do monitor; reduza para ${recommendedMultiplier}X ou ative Multiplicador Adaptativo para menor latência.`
    : null;

  return {
    requestedFps,
    outputFps,
    effectiveMultiplier,
    exceedsMonitor,
    recommendedMultiplier,
    estimatedLatencyMs,
    warningText,
  };
}


