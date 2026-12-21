import { computeFacecamRect } from './studioLogic';
import type { FacecamConfig } from '../types/studio';

/**
 * Picture-in-Picture da facecam sobre o canvas do Studio (cantos arredondados, espelho e borda).
 * Extraído do PreviewCanvas sem alterar o desenho.
 */
export function drawFacecamPip(
  ctx: CanvasRenderingContext2D,
  scaleX: number,
  scaleY: number,
  cfg: FacecamConfig,
  camVid: HTMLVideoElement | null,
  /** A câmera está ativa e com quadros; senão desenha o espaço reservado. */
  hasLiveCam: boolean,
  /** Canvas auxiliar reaproveitado entre quadros (criado sob demanda). */
  scratch: { current: HTMLCanvasElement | null }
): void {
  const camRect = computeFacecamRect(
    1280,
    720,
    hasLiveCam && camVid ? camVid.videoWidth || 1280 : 1280,
    hasLiveCam && camVid ? camVid.videoHeight || 720 : 720,
    cfg
  );

  if (hasLiveCam && camVid) {
    if (!scratch.current) {
      scratch.current = document.createElement('canvas');
    }
    const camOff = scratch.current;
    const offW = Math.max(2, Math.round(camRect.width * scaleX));
    const offH = Math.max(2, Math.round(camRect.height * scaleY));
    if (camOff.width !== offW || camOff.height !== offH) {
      camOff.width = offW;
      camOff.height = offH;
    }
    const offCtx = camOff.getContext('2d');
    if (offCtx) {
      offCtx.setTransform(1, 0, 0, 1, 0, 0);
      offCtx.globalCompositeOperation = 'source-over';
      offCtx.clearRect(0, 0, offW, offH);
      offCtx.save();
      if (cfg.mirror) {
        offCtx.translate(offW, 0);
        offCtx.scale(-1, 1);
      }
      offCtx.drawImage(camVid, 0, 0, offW, offH);
      offCtx.restore();

      if (camRect.radius > 0) {
        const scaledRadius = camRect.radius * Math.min(scaleX, scaleY);
        offCtx.globalCompositeOperation = 'destination-in';
        offCtx.fillStyle = '#000000';
        offCtx.beginPath();
        offCtx.roundRect(0, 0, offW, offH, scaledRadius);
        offCtx.fill();
        offCtx.globalCompositeOperation = 'source-over';
      }

      ctx.drawImage(camOff, camRect.x, camRect.y, camRect.width, camRect.height);
    }
  } else {
    ctx.save();
    ctx.fillStyle = 'rgba(13, 18, 27, 0.92)';
    ctx.beginPath();
    ctx.roundRect(camRect.x, camRect.y, camRect.width, camRect.height, camRect.radius);
    ctx.fill();
    ctx.fillStyle = '#F59E0B';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      'FACECAM PiP',
      camRect.x + camRect.width / 2,
      camRect.y + camRect.height / 2 - 9
    );
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText(
      'Aguardando câmera',
      camRect.x + camRect.width / 2,
      camRect.y + camRect.height / 2 + 10
    );
    ctx.restore();
  }

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(camRect.x, camRect.y, camRect.width, camRect.height, camRect.radius);
  ctx.strokeStyle = cfg.borderColor || '#F59E0B';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}
