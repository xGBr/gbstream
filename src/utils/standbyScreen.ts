/**
 * Tela de espera do Studio: o que o canvas mostra quando não há sinal da placa de captura.
 * Fundo grafite, logo da identidade CapiView e só a orientação de conexão (sem chips de filtro).
 */
export interface StandbyScreenInfo {
  /** Logo vertical do CapiView já carregada (null enquanto não carregou). */
  logo: HTMLImageElement | null;
  /** Mensagem de estado da conexão; null mostra a orientação padrão. */
  statusText: string | null;
}

export const STANDBY_DEFAULT_TEXT =
  'Conecte a placa de captura via USB/HDMI e clique em "Conectar Placa" acima.';

export function drawStandbyScreen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scaleX: number,
  scaleY: number,
  info: StandbyScreenInfo
): void {
  if ('filter' in ctx) {
    ctx.filter = 'none';
  }
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#0f1626');
  grad.addColorStop(1, '#0b101a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  const lw = 1280;
  const lh = 720;

  // Logo vertical (mascote + CapiView + CAPTURE • RECORD), inteira e sem recorte
  const logo = info.logo;
  if (logo && logo.complete && logo.naturalWidth > 0) {
    const drawH = 400;
    const drawW = Math.round((logo.naturalWidth / logo.naturalHeight) * drawH);
    ctx.drawImage(logo, (lw - drawW) / 2, lh / 2 - drawH / 2 - 36, drawW, drawH);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(161, 172, 190, 0.92)';
  ctx.font = '400 15px "DM Sans", sans-serif';
  ctx.fillText(info.statusText ?? STANDBY_DEFAULT_TEXT, lw / 2, lh / 2 + 196);
  ctx.textAlign = 'left';
}
