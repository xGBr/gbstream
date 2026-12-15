import { Cpu, Download, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import type { FfmpegComponent } from '../hooks/useFfmpegComponent';
import { describeFfmpegSource, describeInstallProgress } from '../utils/ffmpegComponent';

interface FfmpegComponentPanelProps {
  ffmpeg: FfmpegComponent;
  isStreamingLive: boolean;
}

/** Estado do FFmpeg (necessário para transmitir) e do AV1 por hardware, com instalação em 1 clique. */
export function FfmpegComponentPanel({ ffmpeg, isStreamingLive }: FfmpegComponentPanelProps) {
  if (!ffmpeg.supported) return null;
  const { status, progress, installing } = ffmpeg;
  const found = status?.found === true;
  const canInstall = status?.canInstall === true;
  const bar = progress ? describeInstallProgress(progress) : null;

  return (
    <div
      data-testid="ffmpeg-panel"
      className="flex flex-col gap-2 rounded-lg bg-[#090C11] border border-white/[0.06] p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Componente de transmissão (FFmpeg)
        </span>
        {status && (
          <span
            data-testid="ffmpeg-status"
            className={`text-[11px] font-mono ${found ? 'text-emerald-300' : 'text-amber-300'}`}
          >
            {describeFfmpegSource(status)}
          </span>
        )}
      </div>

      {!found && status && (
        <p className="text-xs leading-snug text-zinc-400">
          Para transmitir, o CapiView precisa do FFmpeg. Ele não vem no instalador:
          {canInstall
            ? ' o download é feito uma vez (cerca de 100 MB), fica na sua pasta de dados e as atualizações do app não o apagam.'
            : ' instale pelo gerenciador de pacotes do seu sistema (por exemplo: sudo apt install ffmpeg).'}{' '}
          Gravar, tirar prints e usar a Galeria funcionam sem ele.
        </p>
      )}

      {installing && bar && (
        <div className="space-y-1" role="status" aria-live="polite">
          <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
            <div
              className={`h-full bg-sky-400 transition-[width] ${bar.percent === null ? 'w-1/3 animate-pulse' : ''}`}
              style={bar.percent === null ? undefined : { width: `${bar.percent}%` }}
            />
          </div>
          <p className="text-[11px] text-zinc-400">{bar.text}</p>
        </div>
      )}

      {!installing && progress?.phase === 'error' && bar && (
        <p role="alert" className="text-xs text-rose-300 leading-snug">
          {bar.text}
        </p>
      )}
      {ffmpeg.error && !installing && (
        <p role="alert" className="text-xs text-rose-300 leading-snug">
          {ffmpeg.error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!found && canInstall && !installing && (
          <button
            type="button"
            data-testid="ffmpeg-install-btn"
            onClick={() => void ffmpeg.install()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/40 text-xs font-semibold text-sky-100 hover:bg-sky-500/25 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Instalar FFmpeg
          </button>
        )}
        {installing && (
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            Instalando…
          </span>
        )}
        {status?.source === 'componente' && !installing && (
          <button
            type="button"
            data-testid="ffmpeg-remove-btn"
            disabled={isStreamingLive}
            onClick={() => void ffmpeg.remove()}
            title="Apaga o FFmpeg baixado pelo CapiView (não mexe no que você instalou por conta própria)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.1] text-xs text-zinc-300 hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Remover
          </button>
        )}
      </div>

      {found && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
          <p data-testid="av1-status" className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
            <Cpu className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
            {ffmpeg.detectingAv1
              ? 'Testando o AV1 por hardware…'
              : ffmpeg.av1Encoders.length > 0
              ? `AV1 por hardware disponível: ${ffmpeg.av1Encoders.map((e) => e.label.split(' (')[0]).join(', ')}`
              : 'Nenhum encoder AV1 de hardware detectado nesta placa de vídeo.'}
          </p>
          <button
            type="button"
            disabled={ffmpeg.detectingAv1 || isStreamingLive}
            onClick={() => void ffmpeg.detectAv1()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/[0.1] text-[11px] text-zinc-300 hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${ffmpeg.detectingAv1 ? 'animate-spin' : ''}`} aria-hidden="true" />
            Testar de novo
          </button>
        </div>
      )}
    </div>
  );
}
