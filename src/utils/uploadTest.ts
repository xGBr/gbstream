export interface BroadcastRecommendation {
  resolution: '1920x1080' | '1280x720';
  fps: 30 | 60;
  bitrateKbps: number;
  label: string;
}

/** Fração do upload medido que a live pode usar com folga (o resto absorve oscilações e o áudio). */
const USABLE_FRACTION = 0.8;
const AUDIO_RESERVE_KBPS = 160;

/** Converte o upload medido (kbps) em resolução/fps/bitrate que a conexão sustenta de forma estável. */
export function recommendBroadcastSettings(uploadKbps: number): BroadcastRecommendation {
  const usable = Math.max(0, uploadKbps * USABLE_FRACTION - AUDIO_RESERVE_KBPS);
  const round = (v: number) => Math.max(1000, Math.floor(v / 250) * 250);
  if (usable >= 7000) {
    return { resolution: '1920x1080', fps: 60, bitrateKbps: round(Math.min(usable, 8000)), label: '1080p60' };
  }
  if (usable >= 4500) {
    return { resolution: '1920x1080', fps: 30, bitrateKbps: round(usable), label: '1080p30' };
  }
  if (usable >= 2500) {
    return { resolution: '1280x720', fps: 60, bitrateKbps: round(Math.min(usable, 6000)), label: '720p60' };
  }
  return { resolution: '1280x720', fps: 30, bitrateKbps: round(usable), label: '720p30' };
}

/** Calcula kbps a partir de amostras (bytes, ms), ignorando a primeira (aquecimento TCP). */
export function computeUploadKbps(samples: Array<{ bytes: number; ms: number }>): number {
  const usable = samples.length > 1 ? samples.slice(1) : samples;
  const bytes = usable.reduce((sum, s) => sum + s.bytes, 0);
  const ms = usable.reduce((sum, s) => sum + s.ms, 0);
  if (ms <= 0) return 0;
  return Math.round((bytes * 8) / ms);
}

const UPLOAD_ENDPOINT = 'https://speed.cloudflare.com/__up';

/** Envia blocos aleatórios ao endpoint público de teste da Cloudflare e mede o upload real. */
export async function measureUploadKbps(
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<number> {
  const sizes = [500_000, 1_500_000, 2_500_000, 2_500_000];
  const samples: Array<{ bytes: number; ms: number }> = [];
  for (let i = 0; i < sizes.length; i += 1) {
    const body = new Uint8Array(sizes[i]);
    for (let off = 0; off < body.length; off += 65536) {
      crypto.getRandomValues(body.subarray(off, Math.min(off + 65536, body.length)));
    }
    const start = performance.now();
    const res = await fetch(UPLOAD_ENDPOINT, { method: 'POST', body, signal, cache: 'no-store' });
    await res.arrayBuffer();
    samples.push({ bytes: body.length, ms: performance.now() - start });
    onProgress?.(i + 1, sizes.length);
  }
  return computeUploadKbps(samples);
}
