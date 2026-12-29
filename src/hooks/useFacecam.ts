import { useEffect, type MutableRefObject } from 'react';
import type { FacecamConfig } from '../types/studio';
import { formatCaptureDeviceLabel } from '../utils/studioLogic';

interface UseFacecamOptions {
  config: FacecamConfig;
  /** Texto de estado para a interface (null = facecam desligada). */
  onStatus?: (status: string | null) => void;
  /** Elemento <video> que recebe a câmera (fica escondido; o canvas desenha o PiP). */
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  streamRef: MutableRefObject<MediaStream | null>;
  /** Fica true enquanto a câmera está tocando, para o laço de desenho saber se pode usar o quadro. */
  activeRef: MutableRefObject<boolean>;
  /** Pede um redesenho do palco quando a facecam liga ou volta. */
  forceRedrawRef: MutableRefObject<boolean>;
  /** A aba Captura USB está visível? Ao voltar a ela, o vídeo da facecam retoma. */
  isStudioTabActive: boolean;
}

/** Câmera Picture-in-Picture (facecam), independente da placa de captura. */
export function useFacecam({
  config,
  onStatus,
  videoRef,
  streamRef,
  activeRef,
  forceRedrawRef,
  isStudioTabActive,
}: UseFacecamOptions): void {
    useEffect(() => {
    const stopFacecam = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      activeRef.current = false;
    };

    if (!config.enabled || !navigator.mediaDevices?.getUserMedia) {
      stopFacecam();
      onStatus?.(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: config.deviceId ? { exact: config.deviceId } : undefined,
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
          audio: false,
        });
        if (cancelled) {
          camStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stopFacecam();
        streamRef.current = camStream;
        if (videoRef.current) {
          videoRef.current.srcObject = camStream;
          videoRef.current.muted = true;
          await videoRef.current.play().catch(() => undefined);
        }
        activeRef.current = true;
        forceRedrawRef.current = true;
        const camLabel = formatCaptureDeviceLabel(
          camStream.getVideoTracks()[0]?.label || '',
          0
        );
        onStatus?.(`Facecam ativa: ${camLabel}`);
      } catch {
        if (!cancelled) {
          stopFacecam();
          onStatus?.(
            'Webcam indisponível ou permissão negada — prévia de posicionamento exibida no palco.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      stopFacecam();
    };
  }, [config.enabled, config.deviceId, onStatus, streamRef, videoRef, activeRef, forceRedrawRef]);

  // Garante retomada do vídeo da facecam ao voltar para a aba Captura USB
    useEffect(() => {
    if (!isStudioTabActive) return;
    if (activeRef.current && videoRef.current?.srcObject) {
      if (videoRef.current.paused) {
        videoRef.current.play().catch(() => undefined);
      }
      forceRedrawRef.current = true;
    }
  }, [isStudioTabActive, videoRef, activeRef, forceRedrawRef]);
}
