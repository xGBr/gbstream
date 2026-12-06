/**
 * Pipeline direto de transmissão: o canvas é codificado UMA vez em H.264 pela GPU
 * (WebCodecs → NVENC/QSV/AMF) e o áudio em AAC, empacotados em FLV e enviados ao FFmpeg,
 * que só repassa para o RTMP.
 */
import {
  flvAudioConfigTag,
  flvAudioTag,
  flvFileHeader,
  flvVideoConfigTag,
  flvVideoTag,
} from './flvMuxer';
import {
  createAdaptiveBitrateState,
  stepAdaptiveBitrate,
  type AdaptiveBitrateState,
} from './adaptiveBitrate';

const SAMPLE_RATE = 48_000;
const AAC_FRAME_SAMPLES = 1024;
const SILENCE_BLOCK = 480; // 10 ms
const MAX_AUDIO_DRIFT_SEC = 0.25;

export interface LiveEncoderSettings {
  width: number;
  height: number;
  fps: number;
  videoBitrateKbps: number;
  audioBitrateKbps: number;
}

export interface LiveEncoderConfigs {
  video: VideoEncoderConfig;
  audio: AudioEncoderConfig;
}

export interface LiveEncoderStats {
  videoFps: number;
  sentKbps: number;
  bitrateKbps: number;
  targetKbps: number;
  queuedKb: number;
  backlogSeconds: number;
  droppedFrames: number;
}

export function h264CodecCandidates(width: number, height: number, fps: number): string[] {
  const pixelRate = width * height * fps;
  // High profile; o nível precisa comportar resolução × fps
  const level =
    pixelRate <= 1280 * 720 * 60 ? '20' : pixelRate <= 1920 * 1080 * 60 ? '2a' : pixelRate <= 2560 * 1440 * 60 ? '33' : '34';
  return [`avc1.6400${level}`, `avc1.4d00${level}`, `avc1.4200${level}`];
}

/** Retorna as configurações se a máquina suporta H.264 por hardware + AAC; senão, o motivo. */
export async function probeLiveEncoder(
  settings: LiveEncoderSettings
): Promise<{ configs: LiveEncoderConfigs } | { reason: string }> {
  const g = globalThis as unknown as Record<string, unknown>;
  if (!g.VideoEncoder || !g.AudioEncoder || !g.MediaStreamTrackProcessor) {
    return { reason: 'WebCodecs indisponível neste WebView' };
  }
  const audio: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    sampleRate: SAMPLE_RATE,
    numberOfChannels: 2,
    bitrate: Math.min(192, Math.max(96, settings.audioBitrateKbps)) * 1000,
  };
  try {
    if (!(await AudioEncoder.isConfigSupported(audio)).supported) {
      return { reason: 'encoder AAC indisponível' };
    }
    for (const codec of h264CodecCandidates(settings.width, settings.height, settings.fps)) {
      for (const bitrateMode of ['constant', 'variable'] as const) {
        const video: VideoEncoderConfig = {
          codec,
          width: settings.width,
          height: settings.height,
          framerate: settings.fps,
          bitrate: settings.videoBitrateKbps * 1000,
          bitrateMode,
          latencyMode: 'realtime',
          hardwareAcceleration: 'prefer-hardware',
          avc: { format: 'avc' },
        };
        if ((await VideoEncoder.isConfigSupported(video)).supported) {
          return { configs: { video, audio } };
        }
      }
    }
  } catch (err) {
    return { reason: err instanceof Error ? err.message : String(err) };
  }
  return { reason: 'encoder H.264 por hardware indisponível' };
}

function copyBuffer(source: AllowSharedBufferSource): Uint8Array {
  const view = ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    : new Uint8Array(source);
  return new Uint8Array(view);
}

function sameBytes(a: Uint8Array | null, b: Uint8Array): boolean {
  return Boolean(a) && a!.length === b.length && a!.every((v, i) => v === b[i]);
}

export function startLiveEncoder(params: {
  canvas: HTMLCanvasElement;
  renderFrame?: () => void;
  audioTrack?: MediaStreamTrack;
  configs: LiveEncoderConfigs;
  settings: LiveEncoderSettings;
  socket: WebSocket;
  onStats: (stats: LiveEncoderStats) => void;
  onFatal: (message: string) => void;
}): { stop: () => void } {
  const { canvas, renderFrame, configs, settings, socket, onStats, onFatal } = params;
  const frameMs = 1000 / settings.fps;
  const startedAt = performance.now();
  let stopped = false;

  let bitrateState: AdaptiveBitrateState = createAdaptiveBitrateState(settings.videoBitrateKbps);
  let lastFrameIndex = -1;
  let lastKeyMs = -Infinity;
  let forceKey = true;
  let droppedFrames = 0;
  let encodedFrames = 0;
  let sentBytes = 0;

  // --- Saída FLV: segura os primeiros pacotes até conhecer os dois sequence headers
  let videoConfig: Uint8Array | null = null;
  let audioConfig: Uint8Array | null = null;
  let headerSent = false;
  let pending: Uint8Array[] = [];

  const send = (data: Uint8Array) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    sentBytes += data.byteLength;
    socket.send(data as Uint8Array<ArrayBuffer>);
  };
  const emit = (tag: Uint8Array) => {
    if (headerSent) send(tag);
    else pending.push(tag);
  };
  const tryStartOutput = () => {
    if (headerSent || !videoConfig || !audioConfig) return;
    headerSent = true;
    send(flvFileHeader());
    send(flvVideoConfigTag(videoConfig));
    send(flvAudioConfigTag(audioConfig));
    pending.forEach(send);
    pending = [];
  };

  const fail = (message: string) => {
    if (stopped) return;
    stop();
    onFatal(message);
  };

  // --- Vídeo
  const videoEncoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const description = metadata?.decoderConfig?.description;
      if (description) {
        const next = copyBuffer(description);
        if (!sameBytes(videoConfig, next)) {
          videoConfig = next;
          if (headerSent) send(flvVideoConfigTag(next));
          else tryStartOutput();
        }
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      encodedFrames += 1;
      emit(flvVideoTag(data, chunk.type === 'key', chunk.timestamp / 1000));
    },
    error: (err) => fail(`Encoder de vídeo por hardware falhou: ${err.message}`),
  });
  videoEncoder.configure(configs.video);

  const encodeVideoFrame = () => {
    if (stopped || videoEncoder.state !== 'configured') return;
    const elapsed = performance.now() - startedAt;
    const index = Math.floor(elapsed / frameMs);
    if (index <= lastFrameIndex) return;
    lastFrameIndex = index;
    if (bitrateState.dropping || videoEncoder.encodeQueueSize > 4) {
      droppedFrames += 1;
      return;
    }
    try {
      renderFrame?.();
      const timestampMs = index * frameMs;
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round(timestampMs * 1000),
        duration: Math.round(frameMs * 1000),
      });
      // Keyframe a cada 2 s (exigido por Twitch, YouTube e Kick)
      const keyFrame = forceKey || timestampMs - lastKeyMs >= 2000 - frameMs / 2;
      if (keyFrame) {
        lastKeyMs = timestampMs;
        forceKey = false;
      }
      videoEncoder.encode(frame, { keyFrame });
      frame.close();
    } catch (err) {
      fail(`Falha ao capturar quadro: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  // --- Áudio: linha do tempo contínua em amostras, completando com silêncio se faltar sinal
  const audioOffsetMs = { value: null as number | null };
  let inputSamples = 0;
  let outputFrames = 0;

  const audioEncoder = new AudioEncoder({
    output: (chunk, metadata) => {
      if (!audioConfig) {
        const description = metadata?.decoderConfig?.description;
        // 0x11 0x90 = AAC-LC, 48 kHz, estéreo
        audioConfig = description ? copyBuffer(description) : new Uint8Array([0x11, 0x90]);
        tryStartOutput();
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      const timestampMs =
        (audioOffsetMs.value ?? 0) + (outputFrames * AAC_FRAME_SAMPLES * 1000) / SAMPLE_RATE;
      outputFrames += 1;
      emit(flvAudioTag(data, timestampMs));
    },
    error: (err) => fail(`Encoder de áudio AAC falhou: ${err.message}`),
  });
  audioEncoder.configure(configs.audio);

  const pushAudio = (planar: Float32Array, frames: number) => {
    if (audioEncoder.state !== 'configured') return;
    if (audioOffsetMs.value === null) {
      audioOffsetMs.value = Math.max(0, performance.now() - startedAt - (frames * 1000) / SAMPLE_RATE);
    }
    const audio = new AudioData({
      format: 'f32-planar',
      sampleRate: SAMPLE_RATE,
      numberOfFrames: frames,
      numberOfChannels: 2,
      timestamp: Math.round((inputSamples * 1_000_000) / SAMPLE_RATE),
      data: planar as Float32Array<ArrayBuffer>,
    });
    inputSamples += frames;
    audioEncoder.encode(audio);
    audio.close();
  };

  /** Segundos que o áudio está atrás (+) ou adiante (-) do relógio da live. */
  const audioLagSeconds = () =>
    (performance.now() - startedAt - (audioOffsetMs.value ?? 0)) / 1000 - inputSamples / SAMPLE_RATE;

  const fillSilence = () => {
    if (audioLagSeconds() <= MAX_AUDIO_DRIFT_SEC) return;
    while (audioLagSeconds() > 0.05) {
      pushAudio(new Float32Array(SILENCE_BLOCK * 2), SILENCE_BLOCK);
    }
  };

  const audioTrack = params.audioTrack?.clone();
  let audioReader: ReadableStreamDefaultReader<AudioData> | null = null;
  if (audioTrack) {
    const Processor = (
      globalThis as unknown as {
        MediaStreamTrackProcessor: new (init: { track: MediaStreamTrack }) => {
          readable: ReadableStream<AudioData>;
        };
      }
    ).MediaStreamTrackProcessor;
    audioReader = new Processor({ track: audioTrack }).readable.getReader();
    const reader = audioReader;
    void (async () => {
      try {
        while (!stopped) {
          const { value, done } = await reader.read();
          if (done || !value) break;
          try {
            if (value.sampleRate !== SAMPLE_RATE) {
              fail(`Áudio em ${value.sampleRate} Hz; a transmissão exige 48000 Hz.`);
              break;
            }
            if (audioLagSeconds() < -MAX_AUDIO_DRIFT_SEC) continue;
            const frames = value.numberOfFrames;
            const planar = new Float32Array(frames * 2);
            value.copyTo(planar.subarray(0, frames), { planeIndex: 0, format: 'f32-planar' });
            value.copyTo(planar.subarray(frames), {
              planeIndex: value.numberOfChannels > 1 ? 1 : 0,
              format: 'f32-planar',
            });
            pushAudio(planar, frames);
          } finally {
            value.close();
          }
        }
      } catch {
        // Faixa encerrada: o preenchimento de silêncio mantém a live no ar
      }
    })();
  }

  // --- Relógio em Web Worker (não é estrangulado com o app em segundo plano)
  const workerUrl = URL.createObjectURL(
    new Blob(['setInterval(() => self.postMessage(0), 4);'], { type: 'application/javascript' })
  );
  const clock = new Worker(workerUrl);
  clock.onmessage = () => {
    encodeVideoFrame();
    fillSilence();
  };

  let statsAt = startedAt;
  let statsDrained = 0;
  let drainedBytes = 0;
  let sampledAt = startedAt;
  let ticks = 0;
  const controller = window.setInterval(() => {
    const audioKbps = (configs.audio.bitrate ?? 160_000) / 1000;
    const bytesPerSecond = ((bitrateState.currentKbps + audioKbps) * 1000) / 8;
    const queuedBytes = socket.bufferedAmount;
    const backlogSeconds = queuedBytes / bytesPerSecond;
    const sampleNow = performance.now();
    const totalDrained = sentBytes - queuedBytes;
    const drainKbps = Math.max(0, ((totalDrained - drainedBytes) * 8) / (sampleNow - sampledAt));
    drainedBytes = totalDrained;
    sampledAt = sampleNow;
    const previousKbps = bitrateState.currentKbps;
    bitrateState = stepAdaptiveBitrate(bitrateState, backlogSeconds, drainKbps, audioKbps);
    if (bitrateState.currentKbps !== previousKbps && videoEncoder.state === 'configured') {
      try {
        videoEncoder.configure({ ...configs.video, bitrate: bitrateState.currentKbps * 1000 });
        forceKey = true;
      } catch (err) {
        fail(`Falha ao ajustar bitrate: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    ticks += 1;
    if (ticks % 5 !== 0) return;
    const now = performance.now();
    const elapsed = (now - statsAt) / 1000;
    onStats({
      videoFps: Math.round(encodedFrames / elapsed),
      // O que de fato saiu da fila local rumo ao FFmpeg neste intervalo
      sentKbps: Math.max(0, Math.round(((totalDrained - statsDrained) * 8) / 1000 / elapsed)),
      bitrateKbps: bitrateState.currentKbps,
      targetKbps: bitrateState.targetKbps,
      queuedKb: Math.round(socket.bufferedAmount / 1024),
      backlogSeconds,
      droppedFrames,
    });
    statsAt = now;
    statsDrained = totalDrained;
    encodedFrames = 0;
  }, 1000);

  function stop() {
    if (stopped) return;
    stopped = true;
    window.clearInterval(controller);
    clock.terminate();
    URL.revokeObjectURL(workerUrl);
    void audioReader?.cancel().catch(() => undefined);
    audioTrack?.stop();
    if (videoEncoder.state !== 'closed') videoEncoder.close();
    if (audioEncoder.state !== 'closed') audioEncoder.close();
  }

  return { stop };
}
