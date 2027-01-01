import { useEffect, useRef, type MutableRefObject } from 'react';
import type { AudioHardwareCapabilities, AudioQualityConfig, RecordingConfig } from '../types/studio';
import { buildRecordingFileName, evaluateAudioCapturePlan } from '../utils/studioLogic';
import { canSaveToDisk } from '../utils/mediaSave';

interface UseCanvasRecorderOptions {
  isRecording: boolean;
  /** Pausa o gravador sem fechar o arquivo; o trecho pausado não entra no vídeo. */
  isPaused?: boolean;
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  effectiveFps: number;
  recordingConfig: RecordingConfig;
  audioQuality: AudioQualityConfig;
  audioCapabilities: AudioHardwareCapabilities;
  /** Áudio dedicado à gravação (sem o retorno do monitor); se faltar, usa o áudio ao vivo. */
  recordAudioStreamRef: MutableRefObject<MediaStream | null>;
  liveAudioStreamRef: MutableRefObject<MediaStream | null>;
  /** Recebe o arquivo pronto quando a gravação termina. */
  onBlob: (blob: Blob) => void;
  /** Endereço de download (null quando o arquivo já vai direto para o disco) e nome sugerido. */
  onFinished: (url: string | null, fileName: string) => void;
  onUnavailable: () => void;
}

/** Grava o canvas (imagem + áudio da placa) com MediaRecorder enquanto `isRecording` estiver ligado. */
export function useCanvasRecorder({
  isRecording,
  isPaused = false,
  canvasRef,
  effectiveFps,
  recordingConfig,
  audioQuality,
  audioCapabilities,
  recordAudioStreamRef,
  liveAudioStreamRef,
  onBlob,
  onFinished,
  onUnavailable,
}: UseCanvasRecorderOptions): MutableRefObject<MediaRecorder | null> {
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordedUrlRef = useRef<string | null>(null);
  // Sempre a versão mais recente: o fim da gravação (onstop) acontece muito depois de ela começar
  const callbacksRef = useRef({ onBlob, onFinished, onUnavailable });
  callbacksRef.current = { onBlob, onFinished, onUnavailable };

  useEffect(() => {
    if (!isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') return;
    // Gravando ou pausado: já existe um gravador em andamento, não cria outro
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') return;

    try {
      const videoStream = canvas.captureStream(effectiveFps);
      const combinedTracks = [...videoStream.getVideoTracks()];
      const audioTracks =
        recordAudioStreamRef.current?.getAudioTracks() ??
        liveAudioStreamRef.current?.getAudioTracks() ??
        [];
      if (audioTracks.length > 0) {
        combinedTracks.push(audioTracks[0]);
      }
      const stream = new MediaStream(combinedTracks);

      const audioPlan = evaluateAudioCapturePlan(audioQuality, audioCapabilities, recordingConfig.format);
      const preferredMime =
        recordingConfig.format === 'mp4' &&
        !audioPlan.isLosslessCodec &&
        MediaRecorder.isTypeSupported('video/mp4;codecs=avc1,mp4a.40.2')
          ? 'video/mp4;codecs=avc1,mp4a.40.2'
          : recordingConfig.format === 'mp4' && MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')
          ? 'video/mp4;codecs=avc1'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
          ? 'video/webm;codecs=vp9,opus'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm';

      const targetAudioBps = Math.min(510000, Math.max(128000, audioPlan.estimatedAudioBitrateKbps * 1000));
      const recorder = new MediaRecorder(stream, {
        mimeType: preferredMime,
        audioBitsPerSecond: targetAudioBps,
        videoBitsPerSecond: recordingConfig.bitrateKbps * 1000,
      });
      recordedChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: preferredMime });
        if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
        // O captureStream do canvas não precisa mais produzir quadros (o áudio é compartilhado: fica)
        videoStream.getVideoTracks().forEach((t) => t.stop());
        // No app instalado o arquivo já vai para o disco: não mantém uma cópia do vídeo na memória
        const url = canSaveToDisk() ? null : URL.createObjectURL(blob);
        recordedUrlRef.current = url;
        callbacksRef.current.onFinished(
          url,
          buildRecordingFileName(recordingConfig.filenamePattern, recordingConfig.format)
        );
        callbacksRef.current.onBlob(blob);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
    } catch {
      callbacksRef.current.onUnavailable();
    }
  }, [
    isRecording,
    canvasRef,
    effectiveFps,
    recordingConfig.format,
    recordingConfig.filenamePattern,
    recordingConfig.bitrateKbps,
    audioQuality,
    audioCapabilities,
    recordAudioStreamRef,
    liveAudioStreamRef,
  ]);

  useEffect(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    try {
      if (isPaused && recorder.state === 'recording') recorder.pause();
      else if (!isPaused && recorder.state === 'paused') recorder.resume();
    } catch {
      /* o gravador já foi fechado */
    }
  }, [isPaused, isRecording]);

  return mediaRecorderRef;
}
