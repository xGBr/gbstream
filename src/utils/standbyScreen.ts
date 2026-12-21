/**
 * Tela de espera do Studio: o que o canvas mostra quando não há sinal da placa de captura.
 * Extraído do PreviewCanvas sem alterar o desenho.
 */
export interface StandbyScreenInfo {
  /** Logo do CapiView já carregado (null enquanto não carregou). */
  logo: HTMLImageElement | null;
  /** Mensagem de estado da conexão; null mostra a orientação padrão. */
  statusText: string | null;
  presetLabel: string;
  filterLabel: string;
  sharpness: number;
}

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
  grad.addColorStop(0, '#090D14');
  grad.addColorStop(1, '#06080D');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  const lw = 1280;
  const lh = 720;

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.035)';
  ctx.lineWidth = 1;
  const step = 64;
  ctx.beginPath();
  for (let x = step; x < lw; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, lh);
  }
  for (let y = step; y < lh; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(lw, y);
  }
  ctx.stroke();

  // Mascote Capivara CapiView no centro do palco em standby (recorte limpo sem botões inferiores)
  const capyImg = info.logo;
  if (capyImg && capyImg.complete && capyImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighten';
    const sx = Math.round(capyImg.naturalWidth * 0.24);
    const sy = Math.round(capyImg.naturalHeight * 0.06);
    const sw = Math.round(capyImg.naturalWidth * 0.52);
    const sh = Math.round(capyImg.naturalHeight * 0.55);
    const drawH = 152;
    const drawW = Math.round((sw / sh) * drawH);
    ctx.drawImage(
      capyImg,
      sx,
      sy,
      sw,
      sh,
      (lw - drawW) / 2,
      lh / 2 - 178,
      drawW,
      drawH
    );
    ctx.restore();
  }

  // Logotipo vetorial nítido CAPIVIEW (CAPI branco + VIEW âmbar-dourado)
  ctx.textBaseline = 'middle';
  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  const capiW = ctx.measureText('CAPI').width;
  const viewW = ctx.measureText('VIEW').width;
  const totalWordW = capiW + viewW;
  const startX = (lw - totalWordW) / 2;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText('CAPI', startX, lh / 2 - 2);

  const viewGrad = ctx.createLinearGradient(startX + capiW, 0, startX + totalWordW, 0);
  viewGrad.addColorStop(0, '#FDE047');
  viewGrad.addColorStop(0.55, '#F59E0B');
  viewGrad.addColorStop(1, '#F97316');
  ctx.fillStyle = viewGrad;
  ctx.fillText('VIEW', startX + capiW, lh / 2 - 2);

  // Tagline do emblema: CAPTURE · RECORD · STREAM
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.82)';
  ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('C A P T U R E   •   R E C O R D   •   S T R E A M', lw / 2, lh / 2 + 23);

  // Arco/filete sutil verde-esmeralda para âmbar (assinatura CapiView)
  const accentGrad = ctx.createLinearGradient(lw / 2 - 84, 0, lw / 2 + 84, 0);
  accentGrad.addColorStop(0, 'rgba(34, 197, 94, 0)');
  accentGrad.addColorStop(0.32, '#22C55E');
  accentGrad.addColorStop(0.68, '#FACC15');
  accentGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.strokeStyle = accentGrad;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lw / 2 - 84, lh / 2 + 40);
  ctx.quadraticCurveTo(lw / 2, lh / 2 + 33, lw / 2 + 84, lh / 2 + 40);
  ctx.stroke();

  ctx.fillStyle = 'rgba(161, 161, 170, 0.88)';
  ctx.font = '400 14px "DM Sans", sans-serif';
  ctx.fillText(
    info.statusText ??
      'Conecte a placa de captura via USB/HDMI e clique em "Conectar Placa" acima.',
    lw / 2,
    lh / 2 + 64
  );

  ctx.fillStyle = 'rgba(34, 211, 238, 0.88)';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillText(
    `Filtro: ${info.filterLabel} · Cor: ${info.presetLabel} · Nitidez ${info.sharpness}%`,
    lw / 2,
    lh / 2 + 92
  );
  ctx.textAlign = 'left';
}
