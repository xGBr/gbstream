import type {
  AntiAliasingLevel,
  AudioChannelLayout,
  AudioHardwareCapabilities,
  AudioQualityConfig,
  AudioRecordingCodec,
  CaptureTelemetry,
  DlssFilterPresetId,
  DlssFilterPresetOption,
  DonationGoalConfig,
  FacecamConfig,
  FacecamCorner,
  FrameGenConfig,
  HotkeyActionId,
  HotkeyBindings,
  ImageAdjustmentConfig,
  RecordingConfig,
  RecordingFormat,
  ScreenShareDisplaySurface,
  StreamBroadcastConfig,
  StreamerAlertEvent,
  StreamPlatformConfig,
  StudioEnhancementsConfig,
  SystemLoadLevel,
  TextOverlay,
  VideoCropConfig,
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

  const cleanBase = (pattern.trim() || 'CapiView_{data}_{hora}')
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
  _screenHeight: number,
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

const LOOPBACK_AUDIO_INPUT_RE =
  /stereo\s*mix|mixagem\s*est[eé]reo|what\s*u\s*hear|loopback|monitor\s+of|cable\s*output|vb-audio\s*virtual|voicemeeter\s*(out|aux|vaio)|wave\s*link|sonar\s*-\s*(gaming|chat|media|aux|stream)|broadcast\s*stream\s*mix|stream\s*mix|desktop\s*audio|[aá]udio\s+do\s+desktop|virtual\s*audio\s*cable|blackhole|soundflower|virtual\s*cable/i;

const CAPTURE_CARD_VIDEO_RE =
  /elgato|hd60|4k60|4k\s*x|game\s*capture|cam\s*link|avermedia|live\s*gamer|razer\s*ripsaw|magewell|blackmagic|decklink|evga\s*xr1|nzxt\s*signal|genki|shadowcast|ugreen|macrosilicon|ms2109|ms2130|usb3\.0\s*(capture|video)|hdmi\s*capture|capture\s*card|345f:|0fd9:/i;

const VIRTUAL_OR_WEBCAM_VIDEO_RE =
  /obs\s*virtual|virtual\s*camera|snap\s*camera|droidcam|iriun|manycam|nvidia\s*broadcast/i;

export function isLoopbackAudioInput(label: string, deviceId?: string): boolean {
  const id = (deviceId ?? '').trim().toLowerCase();
  if (id === 'default' || id === 'communications') {
    return true;
  }
  return LOOPBACK_AUDIO_INPUT_RE.test(label ?? '');
}

export function isElgatoAudioDevice(label: string): boolean {
  if (!label || LOOPBACK_AUDIO_INPUT_RE.test(label)) return false;
  return /elgato|hd60|4k60|4k\s*x|game\s*capture|cam\s*link|hdmi|usb3\.0\s*audio|345f:|0fd9:|avermedia|live\s*gamer|razer\s*ripsaw|evga\s*xr1|nzxt\s*signal|genki|shadowcast|macrosilicon|digital\s*audio\s*interface|interface\s*de\s*[aá]udio\s*digital/i.test(
    label
  );
}

export function isCaptureVideoDevice(label: string): boolean {
  if (!label || VIRTUAL_OR_WEBCAM_VIDEO_RE.test(label)) return false;
  return CAPTURE_CARD_VIDEO_RE.test(label);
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

export function isSameAudioOutputDevice(
  outputIdA?: string | null,
  outputIdB?: string | null
): boolean {
  const norm = (v?: string | null) => {
    const clean = (v ?? '').trim().toLowerCase();
    return clean === '' || clean === 'default' ? 'default' : clean;
  };
  return norm(outputIdA) === norm(outputIdB);
}

export interface SafeCaptureAudioResult {
  deviceId: string | null;
  label: string | null;
  reason: 'explicit' | 'group_match' | 'capture_match' | 'blocked_loopback' | 'none';
}

/**
 * Seleciona com segurança a entrada de áudio da placa de captura sem nunca
 * capturar "Stereo Mix", cabos virtuais de desktop ou o microfone padrão por engano
 * (o que duplicaria o áudio de YouTube, lives e navegador no PC).
 */
export function resolveSafeCaptureAudioInput(
  audioInputs: Array<{ deviceId: string; label: string; groupId?: string }>,
  options?: {
    explicitDeviceId?: string;
    videoGroupId?: string;
    allowExplicitLoopback?: boolean;
  }
): SafeCaptureAudioResult {
  const explicitId = (options?.explicitDeviceId ?? '').trim();
  if (explicitId) {
    const matched = audioInputs.find((d) => d.deviceId === explicitId);
    if (matched) {
      if (
        !options?.allowExplicitLoopback &&
        isLoopbackAudioInput(matched.label, matched.deviceId)
      ) {
        return {
          deviceId: null,
          label: matched.label,
          reason: 'blocked_loopback',
        };
      }
      return {
        deviceId: matched.deviceId,
        label: matched.label,
        reason: 'explicit',
      };
    }
    // Se um ID salvo não for 'default'/'communications' mas ainda não constar na lista (ex: sem rótulos), não cai em loopback
    if (
      explicitId.toLowerCase() === 'default' ||
      explicitId.toLowerCase() === 'communications'
    ) {
      return { deviceId: null, label: null, reason: 'blocked_loopback' };
    }
  }

  const safeInputs = audioInputs.filter(
    (d) => !isLoopbackAudioInput(d.label, d.deviceId)
  );

  // 1. Mesmo groupId físico da placa de captura USB/HDMI conectada
  const targetGroupId = (options?.videoGroupId ?? '').trim();
  if (targetGroupId) {
    const byGroup = safeInputs.find(
      (d) => d.groupId && d.groupId === targetGroupId
    );
    if (byGroup) {
      return {
        deviceId: byGroup.deviceId,
        label: byGroup.label,
        reason: 'group_match',
      };
    }
  }

  // 2. Correspondência explícita de placa de captura (Elgato, AVerMedia, HDMI UAC, etc.)
  const byCaptureBrand = safeInputs.find((d) => isElgatoAudioDevice(d.label));
  if (byCaptureBrand) {
    return {
      deviceId: byCaptureBrand.deviceId,
      label: byCaptureBrand.label,
      reason: 'capture_match',
    };
  }

  // 3. Nunca captura microfone comum ou Stereo Mix automaticamente
  return { deviceId: null, label: null, reason: 'none' };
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

/**
 * Converte a resolução de transmissão (ex: "1920x1080") em dimensões pares seguras
 * para renderização no canvas dedicado de broadcast sem sobrecarga de 1440p/4K.
 */
export function parseBroadcastResolution(resolution: string): { width: number; height: number } {
  const [wStr, hStr] = String(resolution || '1920x1080').split('x');
  const rawW = Number(wStr);
  const rawH = Number(hStr);
  const clampedW = Number.isFinite(rawW) && rawW > 0 ? Math.min(3840, Math.max(320, Math.round(rawW))) : 1920;
  const clampedH = Number.isFinite(rawH) && rawH > 0 ? Math.min(2160, Math.max(240, Math.round(rawH))) : 1080;
  return {
    width: Math.floor(clampedW / 2) * 2,
    height: Math.floor(clampedH / 2) * 2,
  };
}

export function buildTauriBroadcastPayload(params: {
  platforms: StreamPlatformConfig[];
  broadcastConfig: StreamBroadcastConfig;
  recordingConfig: RecordingConfig;
  audioDelayMs: number;
  audioQuality?: AudioQualityConfig;
  videoDeviceName?: string;
  audioDeviceName?: string;
  hasAudio?: boolean;
}) {
  const { width, height } = parseBroadcastResolution(params.broadcastConfig.resolution);
  const targetChannels = params.audioQuality
    ? getRequestedChannelCount(params.audioQuality.channelLayout, 2)
    : 2;

  return {
    video_device_name: params.videoDeviceName || 'Placa de Captura USB/HDMI',
    audio_device_name: params.audioDeviceName || 'Interface de áudio digital (USB/HDMI)',
    mic_device_name: null,
    audio_delay_ms: params.audioDelayMs,
    has_audio: params.hasAudio ?? true,
    audio_channels: targetChannels,
    audio_sample_rate_hz: params.audioQuality?.sampleRateHz ?? 48000,
    audio_bit_depth: params.audioQuality?.bitDepth ?? 24,
    audio_codec: params.audioQuality?.recordingCodec ?? 'aac',
    // Respeita o bitrate AAC configurado para a transmissão (ex: 160 kbps recomendado pela Twitch)
    audio_bitrate_kbps:
      params.broadcastConfig.audioBitrateKbps ?? params.audioQuality?.recordingBitrateKbps ?? 160,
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

/**
 * Escolhe o melhor MIME type WebM suportado pelo MediaRecorder para envio em tempo real
 * ao motor FFmpeg. Prioriza VP8 multi-thread em tempo real (nativo yuv420p sem quedas
 * dinâmicas de resolução do OpenH264 no Chromium/WebView2) com fallback para H.264/VP9.
 */
export function pickBestStreamRecorderMimeType(
  hasAudio: boolean,
  isSupported?: (mime: string) => boolean
): string {
  const check =
    isSupported ??
    ((mime: string) =>
      typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
        ? MediaRecorder.isTypeSupported(mime)
        : false);

  const candidates = hasAudio
    ? [
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=h264,opus',
        'video/webm;codecs=avc1.42E01E,opus',
        'video/webm;codecs=vp9,opus',
        'video/webm',
      ]
    : [
        'video/webm;codecs=vp8',
        'video/webm;codecs=h264',
        'video/webm;codecs=avc1.42E01E',
        'video/webm;codecs=vp9',
        'video/webm',
      ];

  return candidates.find((mime) => check(mime)) ?? 'video/webm';
}

/**
 * Calcula o bitrate da ponte local WebView2 -> FFmpeg (127.0.0.1 em RAM) equilibrando
 * nitidez sem sobrecarregar o encoder de ingestão do navegador antes do NVENC CBR final.
 */
export function computeLocalIngestBitrateBps(outputBitrateKbps: number): number {
  const safeKbps = Number.isFinite(outputBitrateKbps) ? Math.max(1500, outputBitrateKbps) : 6000;
  return Math.min(14_000_000, Math.max(8_000_000, Math.round(safeKbps * 1500)));
}

export interface TauriTextOverlayPayload {
  id: string;
  label: string;
  text: string;
  visible: boolean;
  x_percent: number;
  y_percent: number;
  font_size: number;
  text_color: string;
  bg_color: string;
  bg_opacity: number;
}

/**
 * Converte camadas de texto do formato camelCase (UI) para o contrato snake_case
 * esperado pelo comando Rust `sync_overlays` no Tauri.
 */
export function buildTauriOverlayPayload(
  overlays: TextOverlay[],
  telemetry: CaptureTelemetry
): TauriTextOverlayPayload[] {
  return overlays
    .filter((o) => o.visible)
    .map((o) => {
      const clamped = clampOverlayPosition(o.xPercent, o.yPercent);
      const fontSize = Math.min(96, Math.max(10, Math.round(Number(o.fontSize) || 24)));
      const bgOpacity = Math.min(1, Math.max(0, Number(o.bgOpacity ?? 0.72)));
      return {
        id: String(o.id || ''),
        label: String(o.label || ''),
        text: resolveOverlayTokens(o.text, telemetry),
        visible: Boolean(o.visible),
        x_percent: Number(clamped.xPercent),
        y_percent: Number(clamped.yPercent),
        font_size: fontSize,
        text_color: String(o.textColor || '#FFFFFF'),
        bg_color: String(o.bgColor || '#09090B'),
        bg_opacity: Number(bgOpacity.toFixed(2)),
      };
    });
}

/**
 * Resolve nomes reais de dispositivos de vídeo e áudio detectados pelo sistema
 * para enviar ao motor FFmpeg nativo em vez de rótulos genéricos.
 */
export function resolveTauriBroadcastDeviceNames(params: {
  videoDevices: Array<{ deviceId: string; label: string }>;
  audioInputs: Array<{ deviceId: string; label: string; isElgato?: boolean }>;
  selectedAudioInputId?: string;
}): { videoDeviceName?: string; audioDeviceName?: string } {
  const realVideo =
    params.videoDevices.find((d) => isCaptureVideoDevice(d.label)) ??
    params.videoDevices.find((d) => d.label.trim().length > 0);

  const selectedAudio = params.selectedAudioInputId
    ? params.audioInputs.find(
        (a) =>
          a.deviceId === params.selectedAudioInputId &&
          !isLoopbackAudioInput(a.label, a.deviceId)
      )
    : undefined;
  const fallbackAudio =
    selectedAudio ??
    params.audioInputs.find((a) => a.isElgato && !isLoopbackAudioInput(a.label, a.deviceId)) ??
    params.audioInputs.find(
      (a) => isElgatoAudioDevice(a.label) && !isLoopbackAudioInput(a.label, a.deviceId)
    );

  return {
    videoDeviceName: realVideo?.label.trim() || undefined,
    audioDeviceName: fallbackAudio?.label.trim() || undefined,
  };
}

export function formatMemoryGb(mb: number): string {
  const safeMb = Number.isFinite(mb) ? Math.max(0, mb) : 0;
  return `${(safeMb / 1024).toFixed(1)} GB`;
}

export function formatCaptureDeviceLabel(
  rawLabel: string,
  fallbackIndex: number
): string {
  const cleaned = String(rawLabel ?? '')
    .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length > 0) {
    return cleaned;
  }
  return `Placa / Vídeo USB ${fallbackIndex + 1}`;
}

export function resolvePreferredCaptureDeviceId(
  devices: Array<{ deviceId: string; label: string }>,
  currentSelectedId?: string,
  preferredLabel?: string
): string {
  if (devices.length === 0) return '';
  if (currentSelectedId && devices.some((d) => d.deviceId === currentSelectedId)) {
    return currentSelectedId;
  }
  if (preferredLabel) {
    const normalizedTarget = preferredLabel.trim().toLowerCase();
    const byLabel = devices.find(
      (d) => d.label.trim().toLowerCase() === normalizedTarget
    );
    if (byLabel) return byLabel.deviceId;
  }
  const captureCard = devices.find((d) =>
    /elgato|hd60|4k60|4k x|game capture|cam link|avermedia|live gamer|razer ripsaw|magewell|blackmagic|decklink|evga xr1|nzxt signal|usb3\.0 video|usb video|hdmi capture|capture card|345f:|0fd9:/i.test(
      d.label
    )
  );
  return captureCard ? captureCard.deviceId : devices[0].deviceId;
}

export function classifyPerformanceLoad(params: {
  cpuPercent: number;
  memoryPercent: number;
  renderFps?: number;
  targetFps?: number;
  monitorFps?: number;
  isCaptureActive?: boolean;
}): {
  level: SystemLoadLevel;
  label: string;
  hint: string;
} {
  const cpu = Math.min(100, Math.max(0, Number(params.cpuPercent) || 0));
  const mem = Math.min(100, Math.max(0, Number(params.memoryPercent) || 0));
  const rawTargetFps = Math.max(1, Number(params.targetFps) || 60);
  const monitorCap =
    typeof params.monitorFps === 'number' && params.monitorFps > 0
      ? params.monitorFps
      : rawTargetFps;
  // O preview via requestAnimationFrame nunca excede a taxa do monitor
  const effectiveTargetFps = Math.max(1, Math.min(rawTargetFps, monitorCap));
  const renderFps =
    typeof params.renderFps === 'number' && params.renderFps > 0
      ? params.renderFps
      : effectiveTargetFps;
  const isCaptureActive = params.isCaptureActive ?? true;

  const severeFrameDrop = isCaptureActive && renderFps < effectiveTargetFps * 0.65;
  const moderateFrameDrop = isCaptureActive && renderFps < effectiveTargetFps * 0.82;
  const systemResourcesLow = cpu < 40 && mem < 60;

  if (cpu >= 85 || mem >= 88 || (severeFrameDrop && !systemResourcesLow)) {
    return {
      level: 'overloaded',
      label: 'Sobrecarregado',
      hint: 'Uso crítico de CPU/RAM — risco de queda de quadros ou áudio picotado.',
    };
  }

  if (severeFrameDrop && systemResourcesLow) {
    return {
      level: 'elevated',
      label: 'FPS Limitado',
      hint: 'CPU e RAM estão baixos, mas o preview está abaixo do FPS alvo (economia de energia ou aba em segundo plano).',
    };
  }

  if (cpu >= 65 || mem >= 75 || (moderateFrameDrop && !systemResourcesLow)) {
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

export interface DlssFilterPipelineSpec {
  useSvgFilter: boolean;
  blurStdDeviation: number;
  sharpenKernel: string;
  clarityContrastDeltaPct: number;
  claritySaturateDeltaPct: number;
  aaLabel: string;
}

export function buildDlssFilterPipeline(params: {
  sharpness: number;
  antiAliasing: AntiAliasingLevel;
  clarityBoost: number;
}): DlssFilterPipelineSpec {
  const clampedSharp = Math.min(100, Math.max(0, Number(params.sharpness) || 0));
  const clampedClarity = Math.min(100, Math.max(0, Number(params.clarityBoost) || 0));
  const blurStdDeviation =
    params.antiAliasing === 'strong'
      ? 0.65
      : params.antiAliasing === 'smart'
      ? 0.35
      : params.antiAliasing === 'subtle'
      ? 0.2
      : 0;

  // Quando antiserrilhado está ativo, compensamos levemente o ganho de borda para manter contornos definidos sem serrilhado
  const effectiveSharpness =
    blurStdDeviation > 0
      ? Math.min(100, Math.round(clampedSharp + blurStdDeviation * 22))
      : clampedSharp;

  const sharpenKernel = buildSharpenKernel(effectiveSharpness);
  const useSvgFilter = blurStdDeviation > 0 || clampedSharp > 0;
  const clarityContrastDeltaPct = Math.round((clampedClarity / 100) * 14);
  const claritySaturateDeltaPct = Math.round((clampedClarity / 100) * 8);

  const aaLabel =
    params.antiAliasing === 'strong'
      ? 'FXAA Forte'
      : params.antiAliasing === 'smart'
      ? 'AA Adaptativo'
      : params.antiAliasing === 'subtle'
      ? 'AA Suave'
      : 'Desativado';

  return {
    useSvgFilter,
    blurStdDeviation,
    sharpenKernel,
    clarityContrastDeltaPct,
    claritySaturateDeltaPct,
    aaLabel,
  };
}

export function resolveDlssPresetPatch(
  presetId: DlssFilterPresetId,
  presets: ReadonlyArray<DlssFilterPresetOption>,
  imagePresets: ReadonlyArray<{
    id: string;
    brightness: number;
    contrast: number;
    saturate: number;
  }>
): {
  preset: DlssFilterPresetOption;
  enhancementsPatch: Partial<StudioEnhancementsConfig>;
  frameGenPatch: Partial<FrameGenConfig>;
  imageConfigPatch: ImageAdjustmentConfig;
} | null {
  const preset = presets.find((p) => p.id === presetId);
  if (!preset) return null;
  const imgPreset =
    imagePresets.find((p) => p.id === preset.imagePreset) ?? {
      id: 'original',
      brightness: 100,
      contrast: 100,
      saturate: 100,
    };

  return {
    preset,
    enhancementsPatch: {
      dlssPreset: preset.id,
      sharpness: preset.sharpness,
      antiAliasing: preset.antiAliasing,
      clarityBoost: preset.clarityBoost,
      lowLatencyMode: preset.lowLatencyMode,
    },
    frameGenPatch: {
      enabled: preset.frameGenEnabled,
      multiplier: preset.frameGenMultiplier,
      performanceMode: preset.frameGenPerformanceMode,
      autoHudLock: preset.frameGenAutoHudLock,
      edgeProtection: preset.frameGenEdgeProtection,
    },
    imageConfigPatch: {
      preset: preset.imagePreset,
      brightness: imgPreset.brightness,
      contrast: imgPreset.contrast,
      saturate: imgPreset.saturate,
    },
  };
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

export function getRequestedChannelCount(
  layout: AudioChannelLayout,
  detectedMaxChannels = 2
): number {
  if (layout === 'surround_7_1') return 8;
  if (layout === 'surround_5_1') return 6;
  if (layout === 'stereo_2_0') return 2;
  if (detectedMaxChannels >= 8) return 8;
  if (detectedMaxChannels >= 6) return 6;
  return 2;
}

export function formatChannelLayoutLabel(channels: number): string {
  if (channels >= 8) return '7.1 Surround (8 ch)';
  if (channels >= 6) return '5.1 Surround (6 ch)';
  return '2.0 Estéreo';
}

export function formatAudioSampleRate(hz: number): string {
  if (hz >= 192000) return '192 kHz';
  if (hz >= 96000) return '96 kHz';
  return `${Math.round((hz || 48000) / 1000)} kHz`;
}

export function getAudioCodecLabel(codec: AudioRecordingCodec): string {
  switch (codec) {
    case 'pcm_24':
      return 'PCM 24-bit (Bruto)';
    case 'flac':
      return 'FLAC (Lossless)';
    case 'opus':
      return 'Opus (Surround/Alta Eficiência)';
    case 'aac':
    default:
      return 'AAC (Compatível)';
  }
}

export function normalizeAudioCapabilities(params: {
  deviceLabel?: string;
  maxChannels?: number;
  activeChannels?: number;
  maxSampleRateHz?: number;
  activeSampleRateHz?: number;
  maxSampleSizeBits?: number;
  source: 'browser' | 'tauri';
}): AudioHardwareCapabilities {
  const maxCh = Math.max(1, Math.min(16, Math.round(params.maxChannels || params.activeChannels || 2)));
  const activeCh = Math.max(1, Math.min(maxCh, Math.round(params.activeChannels || Math.min(2, maxCh))));
  const maxSr = Math.max(44100, Math.round(params.maxSampleRateHz || params.activeSampleRateHz || 48000));
  const activeSr = Math.max(44100, Math.round(params.activeSampleRateHz || Math.min(48000, maxSr)));
  const maxBits = params.maxSampleSizeBits && params.maxSampleSizeBits >= 24 ? 24 : 16;

  return {
    probed: true,
    deviceLabel: params.deviceLabel?.trim() || 'Placa de Captura USB/HDMI',
    maxChannels: maxCh,
    activeChannels: activeCh,
    maxSampleRateHz: maxSr,
    activeSampleRateHz: activeSr,
    maxSampleSizeBits: maxBits,
    supportsSurround51: maxCh >= 6,
    supportsSurround71: maxCh >= 8,
    supportsHiRes96k: maxSr >= 96000,
    supportsHiRes192k: maxSr >= 192000,
    source: params.source,
  };
}

export interface AudioCapturePlan {
  requestedChannels: number;
  effectiveChannels: number;
  requestedSampleRateHz: number;
  effectiveSampleRateHz: number;
  effectiveBitDepth: 16 | 24;
  estimatedAudioBitrateKbps: number;
  isSurroundRequested: boolean;
  isSurroundActive: boolean;
  isLosslessCodec: boolean;
  hardwareStatus: 'supported' | 'fallback' | 'unverified';
  summaryBadge: string;
  hardwareWarning: string | null;
  containerWarning: string | null;
}

export function evaluateAudioCapturePlan(
  config: AudioQualityConfig,
  capabilities: AudioHardwareCapabilities,
  recordingFormat: RecordingFormat
): AudioCapturePlan {
  const requestedChannels = getRequestedChannelCount(
    config.channelLayout,
    capabilities.probed ? capabilities.maxChannels : 2
  );
  const requestedSampleRateHz = config.sampleRateHz;

  const effectiveChannels = capabilities.probed
    ? Math.min(requestedChannels, Math.max(2, capabilities.maxChannels))
    : requestedChannels;

  const effectiveSampleRateHz = capabilities.probed
    ? Math.min(requestedSampleRateHz, Math.max(48000, capabilities.maxSampleRateHz))
    : requestedSampleRateHz;

  const effectiveBitDepth: 16 | 24 =
    capabilities.probed && capabilities.maxSampleSizeBits < 24 && config.bitDepth === 24
      ? 16
      : config.bitDepth;

  const isLosslessCodec =
    config.recordingCodec === 'flac' || config.recordingCodec === 'pcm_24';

  let estimatedAudioBitrateKbps: number;
  if (config.recordingCodec === 'pcm_24') {
    estimatedAudioBitrateKbps = Math.round(
      (effectiveSampleRateHz * effectiveChannels * 24) / 1000
    );
  } else if (config.recordingCodec === 'flac') {
    const rawPcmKbps = (effectiveSampleRateHz * effectiveChannels * effectiveBitDepth) / 1000;
    estimatedAudioBitrateKbps = Math.round(rawPcmKbps * 0.58);
  } else {
    const channelFactor =
      effectiveChannels >= 8 ? 2.4 : effectiveChannels >= 6 ? 1.8 : 1;
    estimatedAudioBitrateKbps = Math.min(
      1536,
      Math.round(config.recordingBitrateKbps * channelFactor)
    );
  }

  const channelFallback =
    capabilities.probed && requestedChannels > capabilities.maxChannels;
  const sampleRateFallback =
    capabilities.probed && requestedSampleRateHz > capabilities.maxSampleRateHz;

  let hardwareStatus: AudioCapturePlan['hardwareStatus'] = 'unverified';
  let hardwareWarning: string | null = null;

  if (capabilities.probed) {
    if (channelFallback || sampleRateFallback) {
      hardwareStatus = 'fallback';
      const parts: string[] = [];
      if (channelFallback) {
        parts.push(
          `a placa atual expõe até ${formatChannelLayoutLabel(capabilities.maxChannels)} (solicitado ${formatChannelLayoutLabel(requestedChannels)})`
        );
      }
      if (sampleRateFallback) {
        parts.push(
          `taxa máxima detectada de ${formatAudioSampleRate(capabilities.maxSampleRateHz)} (solicitado ${formatAudioSampleRate(requestedSampleRateHz)})`
        );
      }
      hardwareWarning = `Fallback automático aplicado: ${parts.join(' e ')}. Em placas compatíveis com LPCM 5.1/7.1 ou UAC2 Hi-Res, o CapiView ativa a qualidade total automaticamente.`;
    } else {
      hardwareStatus = 'supported';
    }
  } else if (requestedChannels > 2 || requestedSampleRateHz > 48000) {
    hardwareWarning =
      'Conecte a placa de captura ou clique em Detectar Capacidades para confirmar se o hardware suporta Surround multicanal e taxas Hi-Res.';
  }

  let containerWarning: string | null = null;
  if (recordingFormat === 'mp4') {
    if (isLosslessCodec) {
      containerWarning =
        'Formato MKV recomendado: o contêiner MP4 tem suporte limitado para áudio sem perdas (FLAC / PCM 24-bit).';
    } else if (requestedChannels >= 6 && config.recordingCodec === 'opus') {
      containerWarning =
        'Para Surround 5.1/7.1 em Opus com máxima compatibilidade em editores, prefira MKV (Matroska).';
    }
  }

  const chTag =
    effectiveChannels >= 8 ? '7.1' : effectiveChannels >= 6 ? '5.1' : '2.0';
  const srTag = formatAudioSampleRate(effectiveSampleRateHz);
  const codecTag =
    config.recordingCodec === 'pcm_24'
      ? 'PCM 24-bit'
      : config.recordingCodec === 'flac'
      ? 'FLAC'
      : config.recordingCodec === 'opus'
      ? 'Opus'
      : 'AAC';

  return {
    requestedChannels,
    effectiveChannels,
    requestedSampleRateHz,
    effectiveSampleRateHz,
    effectiveBitDepth,
    estimatedAudioBitrateKbps,
    isSurroundRequested: requestedChannels >= 6,
    isSurroundActive: effectiveChannels >= 6,
    isLosslessCodec,
    hardwareStatus,
    summaryBadge: `${chTag} · ${srTag} · ${effectiveBitDepth}-bit · ${codecTag}`,
    hardwareWarning,
    containerWarning,
  };
}

export interface StandbyStateInput {
  hasCaptureSignal: boolean;
  isRecording: boolean;
  isStreamingLive: boolean;
  screenShareActive?: boolean;
}

/**
 * Determina se o CapiView está em modo de espera (sem sinal ativo da placa,
 * sem compartilhamento de tela ativo, sem gravação local em andamento e sem transmissão ao vivo).
 */
export function isAppInStandby(state: StandbyStateInput): boolean {
  return (
    !state.hasCaptureSignal &&
    !state.isRecording &&
    !state.isStreamingLive &&
    !state.screenShareActive
  );
}

/**
 * Calcula o retângulo de recorte (Crop / Overscan) garantindo dimensões positivas seguras.
 */
export function computeCroppedSourceRect(
  sourceWidth: number,
  sourceHeight: number,
  crop: VideoCropConfig
): { sx: number; sy: number; sw: number; sh: number; hasCrop: boolean } {
  const safeW = Math.max(1, Math.round(Number(sourceWidth) || 1920));
  const safeH = Math.max(1, Math.round(Number(sourceHeight) || 1080));
  const topPct = Math.min(35, Math.max(0, Number(crop.topPercent) || 0));
  const bottomPct = Math.min(35, Math.max(0, Number(crop.bottomPercent) || 0));
  const leftPct = Math.min(35, Math.max(0, Number(crop.leftPercent) || 0));
  const rightPct = Math.min(35, Math.max(0, Number(crop.rightPercent) || 0));

  // Impede que cortes opostos eliminem totalmente o quadro (mínimo 20% visível)
  const totalV = topPct + bottomPct;
  const normTop = totalV > 80 ? (topPct / totalV) * 80 : topPct;
  const normBottom = totalV > 80 ? (bottomPct / totalV) * 80 : bottomPct;

  const totalH = leftPct + rightPct;
  const normLeft = totalH > 80 ? (leftPct / totalH) * 80 : leftPct;
  const normRight = totalH > 80 ? (rightPct / totalH) * 80 : rightPct;

  const sx = Math.round((safeW * normLeft) / 100);
  const sy = Math.round((safeH * normTop) / 100);
  const sw = Math.max(2, safeW - sx - Math.round((safeW * normRight) / 100));
  const sh = Math.max(2, safeH - sy - Math.round((safeH * normBottom) / 100));
  const hasCrop = normTop > 0 || normBottom > 0 || normLeft > 0 || normRight > 0;
  return { sx, sy, sw, sh, hasCrop };
}

/**
 * Calcula posição e tamanho da janela Picture-in-Picture da Facecam no canvas.
 */
export function computeFacecamRect(
  canvasWidth: number,
  canvasHeight: number,
  camWidth: number,
  camHeight: number,
  config: FacecamConfig
): { x: number; y: number; width: number; height: number; radius: number } {
  const cw = Math.max(320, Number(canvasWidth) || 1280);
  const ch = Math.max(180, Number(canvasHeight) || 720);
  const aspect =
    camWidth > 0 && camHeight > 0 ? Math.min(2.2, Math.max(0.75, camWidth / camHeight)) : 16 / 9;

  const sizePct = Math.min(40, Math.max(12, Number(config.sizePercent) || 22));
  const width = Math.round((cw * sizePct) / 100);
  const height = Math.round(width / aspect);
  const margin = Math.round(Math.min(cw, ch) * 0.03);
  const radius = Math.min(
    Math.round(Math.min(width, height) / 2),
    Math.max(0, Math.round(Number(config.borderRadiusPx) || 0))
  );

  let x = margin;
  let y = margin;
  if (config.corner === 'top-right') {
    x = cw - width - margin;
    y = margin;
  } else if (config.corner === 'bottom-left') {
    x = margin;
    y = ch - height - margin;
  } else if (config.corner === 'bottom-right') {
    x = cw - width - margin;
    y = ch - height - margin;
  }

  return { x, y, width, height, radius };
}

/**
 * Calcula nível de VU Meter (percentual 0..100, decibéis -60..0 e aviso de clip) a partir de amostras PCM float.
 */
export function computeAudioMeterLevel(samples: Float32Array | number[]): {
  rmsPct: number;
  peakPct: number;
  db: number;
  clipping: boolean;
} {
  if (!samples || samples.length === 0) {
    return { rmsPct: 0, peakPct: 0, db: -60, clipping: false };
  }
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const abs = Math.abs(samples[i] || 0);
    sumSq += abs * abs;
    if (abs > peak) peak = abs;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  const dbRaw = peak > 0.0001 ? 20 * Math.log10(peak) : -60;
  const db = Math.max(-60, Math.min(0, Math.round(dbRaw * 10) / 10));
  // Mapeamento logarítmico (-60dB .. 0dB -> 0% .. 100%) mais fiel a VU meters de broadcast
  const peakPct = Math.round(Math.min(100, Math.max(0, ((db + 60) / 60) * 100)));
  const rmsDb = rms > 0.0001 ? Math.max(-60, Math.min(0, 20 * Math.log10(rms))) : -60;
  const rmsPct = Math.round(Math.min(100, Math.max(0, ((rmsDb + 60) / 60) * 100)));
  return {
    rmsPct,
    peakPct,
    db,
    clipping: peak >= 0.96,
  };
}

export interface KeyEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}

const MODIFIER_ONLY_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'Unidentified']);

export function normalizeHotkeyKeyName(rawKey: string, code?: string): string {
  if (code) {
    if (/^Key([A-Z])$/.test(code) && (!rawKey || rawKey === 'Dead' || (rawKey.length === 1 && !/^[a-z0-9]$/i.test(rawKey)))) {
      return code.slice(3).toUpperCase();
    }
    if (/^Digit([0-9])$/.test(code) && (!rawKey || rawKey === 'Dead' || (rawKey.length === 1 && !/^[0-9]$/.test(rawKey)))) {
      return code.slice(5);
    }
    if (/^F([1-9]|1[0-2])$/.test(code)) {
      return code.toUpperCase();
    }
  }
  if (!rawKey || rawKey === 'Dead') return '';
  if (rawKey === ' ') return 'Space';
  if (rawKey.length === 1) return rawKey.toUpperCase();
  if (/^F\d{1,2}$/i.test(rawKey)) return rawKey.toUpperCase();
  return rawKey;
}

export function formatHotkeyFromEvent(evt: KeyEventLike): string | null {
  if (!evt?.key || MODIFIER_ONLY_KEYS.has(evt.key)) return null;
  const parts: string[] = [];
  if (evt.ctrlKey) parts.push('Ctrl');
  if (evt.altKey) parts.push('Alt');
  if (evt.shiftKey) parts.push('Shift');
  if (evt.metaKey) parts.push('Meta');
  const mainKey = normalizeHotkeyKeyName(evt.key, evt.code);
  if (!mainKey) return null;
  // Exige modificador para teclas comuns (letras/números), liberando F1-F12 diretas
  const isFunctionKey = /^F([1-9]|1[0-2])$/.test(mainKey);
  if (parts.length === 0 && !isFunctionKey) {
    return null;
  }
  parts.push(mainKey);
  return parts.join('+');
}

export function matchHotkeyEvent(binding: string, evt: KeyEventLike): boolean {
  const formatted = formatHotkeyFromEvent(evt);
  if (!formatted || !binding) return false;
  return formatted.toLowerCase() === binding.trim().toLowerCase();
}

export function findHotkeyConflict(
  bindings: HotkeyBindings,
  action: HotkeyActionId,
  candidate: string
): HotkeyActionId | null {
  const norm = candidate.trim().toLowerCase();
  if (!norm) return null;
  for (const [key, value] of Object.entries(bindings) as Array<[HotkeyActionId, string]>) {
    if (key !== action && value.trim().toLowerCase() === norm) {
      return key;
    }
  }
  return null;
}

export function detectActiveHotkeyPreset<T extends string>(
  bindings: HotkeyBindings,
  presets: ReadonlyArray<{ id: T; bindings: HotkeyBindings }>
): T | 'custom' {
  const keys = Object.keys(bindings) as HotkeyActionId[];
  for (const preset of presets) {
    const matchesAll = keys.every(
      (action) =>
        (bindings[action] ?? '').trim().toLowerCase() ===
        (preset.bindings[action] ?? '').trim().toLowerCase()
    );
    if (matchesAll) return preset.id;
  }
  return 'custom';
}

export function renameGalleryFileName(
  currentFileName: string,
  nextNameInput: string
): string {
  const extMatch = /(\.[a-z0-9]{2,5})$/i.exec(currentFileName.trim());
  const originalExt = extMatch ? extMatch[1].toLowerCase() : '';
  const sanitized = nextNameInput
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '')
    .replace(/\s+/g, '_');
  if (!sanitized) return currentFileName;
  if (originalExt && !sanitized.toLowerCase().endsWith(originalExt)) {
    return `${sanitized}${originalExt}`;
  }
  return sanitized;
}

export function clampTrimRange(
  startSec: number,
  endSec: number,
  durationSec: number
): { startSec: number; endSec: number; clippedDurationSec: number } {
  const safeDur = Math.max(0.5, Number(durationSec) || 0.5);
  const s = Math.min(safeDur - 0.5, Math.max(0, Number(startSec) || 0));
  const e = Math.min(safeDur, Math.max(s + 0.5, Number(endSec) || safeDur));
  return {
    startSec: Number(s.toFixed(1)),
    endSec: Number(e.toFixed(1)),
    clippedDurationSec: Number(Math.max(0.5, e - s).toFixed(1)),
  };
}

/**
 * Converte percentual de ganho (0..150%) em leitura de decibéis de mesa de som.
 */
export function gainPercentToDbLabel(gainPct: number, muted = false): string {
  const safe = Math.max(0, Number(gainPct) || 0);
  if (muted || safe <= 0.5) return '-∞ dB';
  const db = 20 * Math.log10(safe / 100);
  const rounded = Math.round(db * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '0.0 dB';
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
}

/**
 * Combina os níveis dos canais ativos (Jogo HDMI e Microfone) no barramento Master.
 */
export function computeMasterMixLevel(input: {
  hdmiPeakPct: number;
  hdmiDb: number;
  hdmiMuted?: boolean;
  micPeakPct: number;
  micDb: number;
  micActive?: boolean;
  micMuted?: boolean;
}): { masterPeakPct: number; masterDb: number; masterClipping: boolean } {
  const hdmiAmp =
    !input.hdmiMuted && input.hdmiPeakPct > 0
      ? Math.pow(10, Math.max(-60, Math.min(0, input.hdmiDb)) / 20)
      : 0;
  const micAmp =
    input.micActive && !input.micMuted && input.micPeakPct > 0
      ? Math.pow(10, Math.max(-60, Math.min(0, input.micDb)) / 20)
      : 0;

  // Soma quadrática (RMS-energy sum) + teto realista 0 dBFS
  const combinedAmp = Math.min(1, Math.sqrt(hdmiAmp * hdmiAmp + micAmp * micAmp));
  if (combinedAmp <= 0.001) {
    return { masterPeakPct: 0, masterDb: -60, masterClipping: false };
  }
  const dbRaw = 20 * Math.log10(combinedAmp);
  const masterDb = Math.max(-60, Math.min(0, Math.round(dbRaw * 10) / 10));
  const masterPeakPct = Math.round(
    Math.min(100, Math.max(0, ((masterDb + 60) / 60) * 100))
  );
  return {
    masterPeakPct,
    masterDb,
    masterClipping: combinedAmp >= 0.96,
  };
}

export interface VuSegmentState {
  index: number;
  zone: 'nominal' | 'warn' | 'clip';
  lit: boolean;
  isPeakHold: boolean;
}

/**
 * Calcula estado de cada segmento LED de um VU Meter vertical (índice 0 = base -60 dB, topo = 0 dB).
 */
export function computeVuSegmentStates(
  levelPct: number,
  peakHoldPct: number,
  segmentCount = 20
): VuSegmentState[] {
  const count = Math.max(8, Math.min(32, Math.round(segmentCount)));
  const clampedLevel = Math.min(100, Math.max(0, Number(levelPct) || 0));
  const clampedHold = Math.min(100, Math.max(0, Number(peakHoldPct) || 0));
  const litCount = Math.round((clampedLevel / 100) * count);
  const holdIdx =
    clampedHold > 2 ? Math.min(count - 1, Math.max(0, Math.ceil((clampedHold / 100) * count) - 1)) : -1;

  const segments: VuSegmentState[] = [];
  for (let i = 0; i < count; i += 1) {
    const ratio = (i + 1) / count;
    const zone: 'nominal' | 'warn' | 'clip' =
      ratio > 0.88 ? 'clip' : ratio > 0.68 ? 'warn' : 'nominal';
    segments.push({
      index: i,
      zone,
      lit: i < litCount,
      isPeakHold: i === holdIdx && holdIdx >= litCount,
    });
  }
  return segments;
}

/**
 * Atualiza o marcador Peak Hold com decaimento suave a cada tick do medidor.
 */
export function updatePeakHold(
  currentHoldPct: number,
  incomingPeakPct: number,
  decayPerTick = 3.5
): number {
  const cur = Math.min(100, Math.max(0, Number(currentHoldPct) || 0));
  const next = Math.min(100, Math.max(0, Number(incomingPeakPct) || 0));
  if (next >= cur) return next;
  return Math.max(0, Math.round((cur - Math.max(0.5, decayPerTick)) * 10) / 10);
}

export interface AudioLatencyPlan {
  enabled: boolean;
  isActive: boolean;
  status: 'active' | 'armed' | 'off';
  statusLabel: string;
  bypassDelayBuffer: boolean;
  bypassDynamicsLimiter: boolean;
  forceDirectLpcm: boolean;
  effectiveDelayMs: number;
  standardLatencyMs: number;
  estimatedLatencyMs: number;
  savedLatencyMs: number;
  targetCaptureLatencySec: number;
  bypassedStages: string[];
}

/**
 * Avalia o plano do Modo Latência Zero para o pipeline de áudio da placa de captura.
 * Quando ativado e com a placa conectada, desativa buffers extras (DelayNode, lookahead
 * do compressor/limiter e DSP de voz do navegador) para reduzir o atraso console → PC.
 */
export function evaluateZeroLatencyPlan(params: {
  enabled: boolean;
  hasCaptureSignal: boolean;
  audioDelayMs: number;
  limiterEnabled: boolean;
  directLpcmPassthrough: boolean;
  sampleRateHz: number;
}): AudioLatencyPlan {
  const safeDelayMs = Math.max(0, Math.round(Number(params.audioDelayMs) || 0));
  const quantumMs = (params.sampleRateHz || 48000) >= 96000 ? 4 : 6;
  const dspOverheadMs = params.directLpcmPassthrough ? 0 : 12;
  const limiterLookaheadMs = params.limiterEnabled ? 6 : 0;
  const standardBufferMs = 14 + quantumMs;
  const standardLatencyMs = standardBufferMs + safeDelayMs + limiterLookaheadMs + dspOverheadMs;

  if (!params.enabled) {
    return {
      enabled: false,
      isActive: false,
      status: 'off',
      statusLabel: 'Desativado',
      bypassDelayBuffer: false,
      bypassDynamicsLimiter: false,
      forceDirectLpcm: false,
      effectiveDelayMs: safeDelayMs,
      standardLatencyMs,
      estimatedLatencyMs: standardLatencyMs,
      savedLatencyMs: 0,
      targetCaptureLatencySec: 0.02,
      bypassedStages: [],
    };
  }

  const isActive = Boolean(params.hasCaptureSignal);
  const directLatencyMs = quantumMs + 2;
  const savedLatencyMs = Math.max(0, standardLatencyMs - directLatencyMs);

  const bypassedStages: string[] = [
    'Buffer de sincronia (DelayNode)',
    'Lookahead do Limiter/Compressor',
    'Filtros DSP (AEC / AGC / NS)',
    'Quantum mínimo de áudio (WASAPI/WebAudio)',
  ];

  return {
    enabled: true,
    isActive,
    status: isActive ? 'active' : 'armed',
    statusLabel: isActive ? 'Ativo · Bypass Direto' : 'Armado · Aguardando Placa',
    bypassDelayBuffer: isActive,
    bypassDynamicsLimiter: isActive,
    forceDirectLpcm: true,
    effectiveDelayMs: isActive ? 0 : safeDelayMs,
    standardLatencyMs,
    estimatedLatencyMs: isActive ? directLatencyMs : standardLatencyMs,
    savedLatencyMs,
    targetCaptureLatencySec: 0.004,
    bypassedStages,
  };
}

export interface FacecamCornerPreset {
  corner: FacecamCorner;
  label: string;
  shortLabel: string;
}

export const FACECAM_CORNER_PRESETS: FacecamCornerPreset[] = [
  { corner: 'top-left', label: 'Superior Esquerdo', shortLabel: 'Sup. Esq.' },
  { corner: 'top-right', label: 'Superior Direito', shortLabel: 'Sup. Dir.' },
  { corner: 'bottom-left', label: 'Inferior Esquerdo', shortLabel: 'Inf. Esq.' },
  { corner: 'bottom-right', label: 'Inferior Direito', shortLabel: 'Inf. Dir.' },
];

export function getFacecamCornerLabel(corner: FacecamCorner): string {
  return (
    FACECAM_CORNER_PRESETS.find((item) => item.corner === corner)?.label ??
    'Inferior Direito'
  );
}

export function cycleFacecamCorner(current: FacecamCorner): FacecamCorner {
  const order: FacecamCorner[] = [
    'top-left',
    'top-right',
    'bottom-right',
    'bottom-left',
  ];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

export function buildScreenShareConstraints(
  displaySurface: ScreenShareDisplaySurface,
  includeAudio: boolean,
  targetFps = 60
): DisplayMediaStreamOptions {
  const safeFps = Math.min(120, Math.max(30, Math.round(Number(targetFps) || 60)));
  return {
    video: {
      displaySurface,
      frameRate: { ideal: safeFps, max: safeFps },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    } as MediaTrackConstraints,
    audio: includeAudio
      ? ({
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        } as MediaTrackConstraints)
      : false,
  };
}

export function formatScreenShareSourceLabel(
  displaySurface: ScreenShareDisplaySurface | string | undefined,
  trackLabel?: string | null
): string {
  const prefix =
    displaySurface === 'window'
      ? 'Janela'
      : displaySurface === 'browser'
      ? 'Aba'
      : 'Tela';
  const clean = (trackLabel ?? '')
    .trim()
    .replace(/^(screen|window|web-contents-media-stream):[^\s]*\s*/i, '')
    .trim();
  if (!clean || /^(screen|window):\d+:\d+$/i.test(clean)) {
    return displaySurface === 'window'
      ? 'Janela de Jogo / App'
      : displaySurface === 'browser'
      ? 'Aba do Navegador'
      : 'Monitor Inteiro';
  }
  return `${prefix}: ${clean.length > 48 ? `${clean.slice(0, 45)}...` : clean}`;
}

export function resolveActiveVideoSource(params: {
  screenShareActive: boolean;
  hasCaptureSignal: boolean;
}): 'screen' | 'capture' | 'standby' {
  if (params.screenShareActive) return 'screen';
  if (params.hasCaptureSignal) return 'capture';
  return 'standby';
}

export function computeScreenShareDrawRect(
  canvasWidth: number,
  canvasHeight: number,
  sourceWidth: number,
  sourceHeight: number
): { dx: number; dy: number; dw: number; dh: number } {
  const cw = Math.max(1, Number(canvasWidth) || 1280);
  const ch = Math.max(1, Number(canvasHeight) || 720);
  const sw = Math.max(1, Number(sourceWidth) || cw);
  const sh = Math.max(1, Number(sourceHeight) || ch);
  const scale = Math.min(cw / sw, ch / sh);
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
  const dx = Math.round((cw - dw) / 2);
  const dy = Math.round((ch - dh) / 2);
  return { dx, dy, dw, dh };
}
