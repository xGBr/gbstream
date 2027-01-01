export type ConvertFormat = 'jpg' | 'webp';

const FORMAT_INFO: Record<ConvertFormat, { mime: string; ext: string; label: string }> = {
  jpg: { mime: 'image/jpeg', ext: 'jpg', label: 'JPG' },
  webp: { mime: 'image/webp', ext: 'webp', label: 'WebP' },
};

export function convertFormatInfo(format: ConvertFormat) {
  return FORMAT_INFO[format];
}

/** Qualidade da conversão: alta o bastante para não aparecer a diferença numa captura de jogo. */
export const CONVERT_QUALITY = 0.92;

/** Nome do arquivo convertido: `print.png` → `print.jpg`. */
export function convertedFileName(fileName: string, format: ConvertFormat): string {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, '');
  return `${base}.${FORMAT_INFO[format].ext}`;
}

/** Só PNG (e o outro formato de compressão) vale converter; o mesmo formato seria perda de qualidade à toa. */
export function canConvertTo(fileName: string, format: ConvertFormat): boolean {
  const ext = /\.([a-z0-9]{2,5})$/i.exec(fileName)?.[1]?.toLowerCase() ?? '';
  if (!['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return false;
  if (format === 'jpg') return ext !== 'jpg' && ext !== 'jpeg';
  return ext !== 'webp';
}

async function decode(source: Blob): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D) => void; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(source);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx) => ctx.drawImage(bitmap, 0, 0),
      close: () => bitmap.close(),
    };
  }
  throw new Error('Este navegador não consegue abrir a imagem.');
}

/**
 * Converte a foto para JPG ou WebP. JPG não tem transparência: o fundo vira preto, como na captura.
 * `source` é o conteúdo da foto; lança se a imagem não puder ser lida ou o formato não for suportado.
 */
export async function convertImageBlob(source: Blob, format: ConvertFormat): Promise<Blob> {
  const info = FORMAT_INFO[format];
  const image = await decode(source);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível preparar a conversão.');
    if (format === 'jpg') {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    image.draw(ctx);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, info.mime, CONVERT_QUALITY)
    );
    // Se o navegador não sabe o formato, toBlob devolve PNG: isso não é o que foi pedido.
    if (!blob || blob.type !== info.mime) {
      throw new Error(`Este sistema não consegue gerar ${info.label}.`);
    }
    return blob;
  } finally {
    image.close();
  }
}
