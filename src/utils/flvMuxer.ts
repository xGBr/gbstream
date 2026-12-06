/**
 * Muxer FLV mínimo (H.264 AVCC + AAC) para entregar ao FFmpeg um fluxo já codificado,
 * que ele apenas repassa (`-c copy`) para o RTMP, sem decodificar nem recodificar.
 */

const TAG_AUDIO = 8;
const TAG_VIDEO = 9;

/** Cabeçalho FLV declarando áudio e vídeo, seguido do PreviousTagSize0. */
export function flvFileHeader(): Uint8Array {
  return new Uint8Array([0x46, 0x4c, 0x56, 0x01, 0x05, 0, 0, 0, 9, 0, 0, 0, 0]);
}

function flvTag(type: number, timestampMs: number, prefix: number[], payload: Uint8Array): Uint8Array {
  const bodySize = prefix.length + payload.byteLength;
  const out = new Uint8Array(11 + bodySize + 4);
  const ts = Math.max(0, Math.round(timestampMs)) >>> 0;
  out[0] = type;
  out[1] = (bodySize >>> 16) & 0xff;
  out[2] = (bodySize >>> 8) & 0xff;
  out[3] = bodySize & 0xff;
  out[4] = (ts >>> 16) & 0xff;
  out[5] = (ts >>> 8) & 0xff;
  out[6] = ts & 0xff;
  out[7] = (ts >>> 24) & 0xff;
  // bytes 8..10: StreamID = 0
  out.set(prefix, 11);
  out.set(payload, 11 + prefix.length);
  new DataView(out.buffer).setUint32(11 + bodySize, 11 + bodySize);
  return out;
}

/** Sequence header H.264 (AVCDecoderConfigurationRecord). */
export function flvVideoConfigTag(avcC: Uint8Array): Uint8Array {
  return flvTag(TAG_VIDEO, 0, [0x17, 0x00, 0, 0, 0], avcC);
}

export function flvVideoTag(data: Uint8Array, isKeyFrame: boolean, timestampMs: number): Uint8Array {
  return flvTag(TAG_VIDEO, timestampMs, [isKeyFrame ? 0x17 : 0x27, 0x01, 0, 0, 0], data);
}

/** Sequence header AAC (AudioSpecificConfig). */
export function flvAudioConfigTag(audioSpecificConfig: Uint8Array): Uint8Array {
  return flvTag(TAG_AUDIO, 0, [0xaf, 0x00], audioSpecificConfig);
}

export function flvAudioTag(data: Uint8Array, timestampMs: number): Uint8Array {
  return flvTag(TAG_AUDIO, timestampMs, [0xaf, 0x01], data);
}
