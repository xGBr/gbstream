import { RecordingControls } from './RecordingControls';
import React, { useEffect, useMemo, useState } from 'react';
import { PageHeader } from './PageHeader';
import {
  AlertTriangle,
  AudioLines,
  Circle,
  Download,
  FolderOpen,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import { canSaveToDisk, normalizeOutputDir, resolveMediaDir } from '../utils/mediaSave';
import type {
  AudioChannelLayout,
  AudioHardwareCapabilities,
  AudioQualityConfig,
  AudioRecordingCodec,
  AudioSampleRateHz,
  CapturePixelFormat,
  CaptureProfile,
  RecordingConfig,
  RecordingFormat,
  RecordingQualityPreset,
  RecordingSession,
} from '../types/studio';
import {
  buildRecordingFileName,
  estimateRecordingSizeMb,
  evaluateAudioCapturePlan,
  formatUptime,
  validateRecordingConfig,
} from '../utils/studioLogic';
import { getInvoke } from '../utils/tauri';

interface RecordingViewProps {
  config: RecordingConfig;
  captureProfile: CaptureProfile;
  audioQuality: AudioQualityConfig;
  audioCapabilities: AudioHardwareCapabilities;
  isRecording: boolean;
  isRecordingPaused: boolean;
  recordingBookmarkCount: number;
  onToggleRecordingPause: () => void;
  onAddBookmark: () => void;
  recordingDurationSec: number;
  hasDirectoryHandle: boolean;
  sessions: RecordingSession[];
  onUpdateConfig: (patch: Partial<RecordingConfig>) => void;
  onUpdateCaptureProfile: (patch: Partial<CaptureProfile>) => void;
  onUpdateAudioQuality: (patch: Partial<AudioQualityConfig>) => void;
  onResetAudioQuality: () => void;
  onDirectoryHandleSelected: (handle: FileSystemDirectoryHandle, dirName: string) => void;
  onToggleRecording: () => void;
  onDeleteSession: (id: string) => void;
  onResetCaptureProfile: () => void;
  onResetRecordingPaths: () => void;
  onResetRecordingQuality: () => void;
  onResetAllRecording: () => void;
}

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

const FORMAT_OPTIONS: Array<{
  id: RecordingFormat;
  title: string;
  extension: string;
  summary: string;
}> = [
  {
    id: 'mkv',
    title: 'MKV (Matroska)',
    extension: '.mkv',
    summary:
      'Resistente a quedas de energia ou travamentos (o arquivo nunca corrompe) e suporta múltiplas trilhas de áudio separadas.',
  },
  {
    id: 'mp4',
    title: 'MP4 (MPEG-4 Fragmentado)',
    extension: '.mp4',
    summary:
      'Compatibilidade direta com Premiere, DaVinci Resolve, CapCut e Windows Media Player sem precisar remuxar.',
  },
];

export const RecordingView: React.FC<RecordingViewProps> = ({
  config,
  captureProfile,
  audioQuality,
  audioCapabilities,
  isRecording,
  recordingDurationSec,
  isRecordingPaused,
  recordingBookmarkCount,
  onToggleRecordingPause,
  onAddBookmark,
  hasDirectoryHandle,
  sessions,
  onUpdateConfig,
  onUpdateCaptureProfile,
  onUpdateAudioQuality,
  onResetAudioQuality,
  onDirectoryHandleSelected,
  onToggleRecording,
  onDeleteSession,
  onResetCaptureProfile,
  onResetRecordingPaths,
  onResetRecordingQuality,
  onResetAllRecording,
}) => {
  const [pickerFeedback, setPickerFeedback] = useState<string | null>(null);
  const validation = validateRecordingConfig(config);

  const audioPlan = useMemo(
    () => evaluateAudioCapturePlan(audioQuality, audioCapabilities, config.format),
    [audioQuality, audioCapabilities, config.format]
  );

  const previewFileName = buildRecordingFileName(
    config.filenamePattern,
    config.format
  );

  const liveEstimatedMb = estimateRecordingSizeMb(
    config.bitrateKbps,
    recordingDurationSec,
    audioPlan.estimatedAudioBitrateKbps
  );

  // App instalado: pasta automática (Vídeos\CapiView do usuário do Windows/Linux)
  const isInstalledApp = canSaveToDisk();
  const customDir = normalizeOutputDir(config.outputDir);
  const [autoDir, setAutoDir] = useState<string | null>(null);
  useEffect(() => {
    if (!isInstalledApp) return;
    let cancelled = false;
    resolveMediaDir(customDir).then((info) => {
      if (!cancelled) setAutoDir(info?.path ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [isInstalledApp, customDir]);
  const effectiveDir = isInstalledApp
    ? (autoDir ?? customDir ?? 'Vídeos\\CapiView')
    : config.outputDir || 'Downloads do navegador';

  const handleOpenFolder = async () => {
    setPickerFeedback(null);
    const invoke = getInvoke();
    const info = await resolveMediaDir(customDir);
    if (!invoke || !info) {
      setPickerFeedback('Não foi possível abrir a pasta de vídeos.');
      return;
    }
    try {
      await invoke('open_output_folder', { path: info.path });
    } catch {
      setPickerFeedback(`Pasta: ${info.path}`);
    }
  };

  const handleSelectDirectory = async () => {
    setPickerFeedback(null);
    const pickerWin = window as DirectoryPickerWindow;
    if (typeof pickerWin.showDirectoryPicker !== 'function') {
      setPickerFeedback(
        'Seletor nativo indisponível neste navegador. Digite o caminho completo da pasta ao lado.'
      );
      return;
    }

    try {
      const handle = await pickerWin.showDirectoryPicker({ mode: 'readwrite' });
      onDirectoryHandleSelected(handle, handle.name);
      setPickerFeedback(
        `Pasta "${handle.name}" vinculada para gravação direta no disco.`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setPickerFeedback(
        'O seletor do sistema foi bloqueado neste contexto de preview. Digite o diretório manualmente abaixo ou baixe os arquivos gravados.'
      );
    }
  };

  const handlePresetChange = (preset: RecordingQualityPreset) => {
    const nextBitrate =
      preset === 'standard'
        ? 8000
        : preset === 'high_bitrate'
        ? 16000
        : preset === 'master_archive'
        ? 30000
        : config.bitrateKbps;
    onUpdateConfig({ qualityPreset: preset, bitrateKbps: nextBitrate });
  };

  return (
    <>
      <PageHeader
        title="Gravação Local & Perfil da Placa"
        subtitle="Configure a pasta de destino, formato do arquivo e resolução/taxa de quadros da placa de captura."
        actions={<>
          {isRecording && (
            <div className="text-right">
              <span className="block text-xs font-mono tabular-nums text-rose-400">
                {isRecordingPaused ? 'PAUSADA' : 'GRAVANDO'} · {formatUptime(recordingDurationSec)}
              </span>
              <span className="block text-[11px] font-mono tabular-nums text-zinc-400">
                ~{liveEstimatedMb} MB estimados
              </span>
            </div>
          )}

          {isRecording && (
            <RecordingControls
              idPrefix="recording"
              isPaused={isRecordingPaused}
              bookmarkCount={recordingBookmarkCount}
              onTogglePause={onToggleRecordingPause}
              onAddBookmark={onAddBookmark}
            />
          )}

          <button
            type="button"
            data-testid="reset-all-recording-btn"
            disabled={isRecording}
            onClick={onResetAllRecording}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0c1220] border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white hover:bg-[#1a2334] disabled:opacity-40 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Redefinir Tudo</span>
          </button>

          <button
            type="button"
            disabled={!validation.valid}
            onClick={onToggleRecording}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
              isRecording
                ? 'bg-rose-500/25 hover:bg-rose-500/35 text-rose-50 border border-rose-500/70 shadow-[0_0_14px_rgba(242,56,88,0.25)]'
                : 'bg-rose-500 hover:bg-rose-400 text-white border border-rose-400/60'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current text-rose-400" aria-hidden="true" />
                <span>Parar Gravação</span>
              </>
            ) : (
              <>
                <Circle className="w-3.5 h-3.5 fill-white text-white" aria-hidden="true" />
                <span>Iniciar Gravação ({config.format.toUpperCase()})</span>
              </>
            )}
          </button>
        </>}
      />
      <div className="w-full max-w-6xl mx-auto px-6 py-6 flex flex-col gap-8">

      {!validation.valid && (
        <div
          role="alert"
          className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300"
        >
          {validation.error}
        </div>
      )}

      {/* Perfil de Captura USB */}
      <section
        aria-label="Perfil de Captura da Placa de Vídeo"
        className="rounded-xl bg-[#151d2c] border border-white/[0.08] p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-zinc-100">
            Perfil de Captura da Placa de Vídeo
          </h2>
          <button
            type="button"
            data-testid="reset-capture-profile-btn"
            disabled={isRecording}
            onClick={onResetCaptureProfile}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0c1220] border border-white/[0.08] text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-[#1a2334] disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Redefinir</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-zinc-400">Resolução de Captura</span>
          <select
            disabled={isRecording}
            value={captureProfile.resolution}
            onChange={(e) =>
              onUpdateCaptureProfile({
                resolution: e.target.value as CaptureProfile['resolution'],
              })
            }
            className="bg-[#0c1220] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100"
          >
            <option value="native">Nativa do Monitor (Auto)</option>
            <option value="2560x1440">2560×1440 (QuadHD)</option>
            <option value="1920x1080">1920×1080 (Full HD)</option>
            <option value="1280x720">1280×720 (HD)</option>
            <option value="3840x2160">3840×2160 (4K UHD)</option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-zinc-400">Taxa de Quadros (FPS)</span>
          <select
            disabled={isRecording}
            value={String(captureProfile.fps)}
            onChange={(e) => {
              const raw = e.target.value;
              onUpdateCaptureProfile({
                fps: raw === 'auto' ? 'auto' : (Number(raw) as 30 | 60 | 120 | 144),
              });
            }}
            className="bg-[#0c1220] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100"
          >
            <option value="auto">Taxa do Monitor (Auto)</option>
            <option value="60">60 fps</option>
            <option value="120">120 fps</option>
            <option value="144">144 fps</option>
            <option value="30">30 fps</option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-zinc-400">Formato UVC da Placa</span>
          <select
            disabled={isRecording}
            value={captureProfile.pixelFormat}
            onChange={(e) =>
              onUpdateCaptureProfile({
                pixelFormat: e.target.value as CapturePixelFormat,
              })
            }
            className="bg-[#0c1220] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100"
          >
            <option value="NV12">NV12 (Recomendado USB 3.0)</option>
            <option value="YUY2">YUY2 (Sem compressão)</option>
            <option value="MJPEG">MJPEG (Compatibilidade USB)</option>
          </select>
        </label>
        </div>
      </section>

      {/* Diretório de Destino + Formato MP4/MKV */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section
          aria-label="Diretório de destino e nomenclatura"
          className="lg:col-span-7 rounded-xl bg-[#151d2c] border border-white/[0.08] p-5 flex flex-col gap-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Diretório de Destino e Arquivo
            </h2>
            <button
              type="button"
              data-testid="reset-recording-paths-btn"
              disabled={isRecording}
              onClick={onResetRecordingPaths}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0c1220] border border-white/[0.08] text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-[#1a2334] disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Redefinir</span>
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="recording-output-dir" className="text-xs text-zinc-400">
              Pasta de Salvamento
            </label>
            <div className="flex items-center gap-2">
              <input
                id="recording-output-dir"
                type="text"
                disabled={isRecording}
                value={isInstalledApp ? (customDir ?? '') : config.outputDir}
                onChange={(e) => onUpdateConfig({ outputDir: e.target.value })}
                placeholder={
                  isInstalledApp
                    ? `Automática: ${effectiveDir}`
                    : 'Ex: C:\\Users\\Gabriel\\Videos\\CapiView'
                }
                className="flex-1 min-w-0 bg-[#0c1220] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-60"
              />
              {isInstalledApp ? (
                <button
                  type="button"
                  onClick={handleOpenFolder}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1a2334] hover:bg-zinc-700 text-xs font-medium text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Abrir pasta</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={handleSelectDirectory}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1a2334] hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Selecionar Pasta</span>
                </button>
              )}
            </div>
            {isInstalledApp && (
              <p className="text-[11px] text-zinc-500">
                Prints, gravações e clipes ficam todos nesta pasta: {effectiveDir}. Deixe o campo vazio para usar a pasta padrão.
              </p>
            )}
            {hasDirectoryHandle && (
              <p className="text-[11px] text-emerald-400">
                Pasta local vinculada via navegador para escrita direta em disco.
              </p>
            )}
            {pickerFeedback && (
              <p className="text-[11px] text-zinc-400">{pickerFeedback}</p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="recording-filename-pattern" className="text-xs text-zinc-400">
              Padrão do Nome do Arquivo
            </label>
            <input
              id="recording-filename-pattern"
              type="text"
              disabled={isRecording}
              value={config.filenamePattern}
              onChange={(e) =>
                onUpdateConfig({ filenamePattern: e.target.value })
              }
              className="bg-[#0c1220] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-60"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
              <span>
                Tokens disponíveis: <code className="font-mono text-zinc-300">{'{data}'}</code> e{' '}
                <code className="font-mono text-zinc-300">{'{hora}'}</code>
              </span>
              <span className="font-mono text-zinc-300 truncate max-w-full">
                Prévia: {previewFileName}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-white/[0.06] flex flex-col gap-3">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <span className="block text-xs font-medium text-zinc-200">
                  Preservar trilha de áudio HDMI sem recompressão
                </span>
                <span className="block text-[11px] text-zinc-500">
                  Mantém o áudio da placa de captura ({audioPlan.summaryBadge}) em faixa dedicada no contêiner.
                </span>
              </div>
              <input
                type="checkbox"
                disabled={isRecording}
                checked={config.splitAudioTracks}
                onChange={(e) =>
                  onUpdateConfig({ splitAudioTracks: e.target.checked })
                }
                className="w-4 h-4 accent-sky-400 cursor-pointer"
              />
            </label>
          </div>
        </section>

        <section
          aria-label="Formato do arquivo e qualidade de gravação"
          className="lg:col-span-5 rounded-xl bg-[#151d2c] border border-white/[0.08] p-5 flex flex-col gap-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-base font-semibold text-zinc-100">
                Formato do Arquivo
              </h2>
              <button
                type="button"
                data-testid="reset-recording-quality-btn"
                disabled={isRecording}
                onClick={onResetRecordingQuality}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0c1220] border border-white/[0.08] text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-[#1a2334] disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Redefinir</span>
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3">
              {FORMAT_OPTIONS.map((fmt) => {
                const active = config.format === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    disabled={isRecording}
                    aria-pressed={active}
                    onClick={() => onUpdateConfig({ format: fmt.id })}
                    className={`text-left rounded-lg p-3.5 border transition-colors cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'bg-sky-500/10 border-sky-400/55'
                        : 'bg-[#0c1220]/50 border-white/[0.08] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-semibold text-zinc-100">
                        {fmt.title}
                      </span>
                      <span className="text-xs font-mono text-zinc-400">
                        {fmt.extension}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      {fmt.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-white/[0.06] flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-zinc-400">Perfil de Qualidade Local</span>
              <select
                disabled={isRecording}
                value={config.qualityPreset}
                onChange={(e) =>
                  handlePresetChange(e.target.value as RecordingQualityPreset)
                }
                className="bg-[#0c1220] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-zinc-100"
              >
                <option value="standard">Padrão (8.000 kbps · arquivos leves)</option>
                <option value="high_bitrate">
                  Alta Qualidade (16.000 kbps · ideal para gameplay)
                </option>
                <option value="master_archive">
                  Arquivo Master (30.000 kbps · edição profissional)
                </option>
                <option value="custom">Personalizado</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-zinc-400">
                Bitrate de Gravação (kbps)
              </span>
              <input
                type="number"
                disabled={isRecording}
                min={2000}
                max={60000}
                step={1000}
                value={config.bitrateKbps}
                onChange={(e) =>
                  onUpdateConfig({
                    qualityPreset: 'custom',
                    bitrateKbps: Number(e.target.value) || 16000,
                  })
                }
                className="bg-[#0c1220] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-zinc-100 disabled:opacity-50"
              />
            </label>

            {/* Áudio da Gravação (Surround & Lossless) */}
            <div
              data-testid="recording-audio-quality-section"
              className="pt-3 border-t border-white/[0.06] flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                  <AudioLines className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  Áudio da Gravação (Surround / Hi-Res)
                </span>
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={onResetAudioQuality}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0c1220] border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white disabled:opacity-40 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Redefinir</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Canais</span>
                  <select
                    aria-label="Canais de áudio na gravação"
                    disabled={isRecording}
                    value={audioQuality.channelLayout}
                    onChange={(e) =>
                      onUpdateAudioQuality({
                        channelLayout: e.target.value as AudioChannelLayout,
                      })
                    }
                    className="bg-[#0c1220] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                  >
                    <option value="auto">Auto (Placa)</option>
                    <option value="stereo_2_0">2.0 Estéreo</option>
                    <option value="surround_5_1">5.1 Surround</option>
                    <option value="surround_7_1">7.1 Surround</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Taxa (Hz)</span>
                  <select
                    aria-label="Taxa de amostragem na gravação"
                    disabled={isRecording}
                    value={audioQuality.sampleRateHz}
                    onChange={(e) =>
                      onUpdateAudioQuality({
                        sampleRateHz: Number(e.target.value) as AudioSampleRateHz,
                      })
                    }
                    className="bg-[#0c1220] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                  >
                    <option value={48000}>48 kHz</option>
                    <option value={96000}>96 kHz Hi-Res</option>
                    <option value={192000}>192 kHz Master</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">Codec de Áudio</span>
                <select
                  aria-label="Codec de áudio na gravação"
                  disabled={isRecording}
                  value={audioQuality.recordingCodec}
                  onChange={(e) =>
                    onUpdateAudioQuality({
                      recordingCodec: e.target.value as AudioRecordingCodec,
                    })
                  }
                  className="bg-[#0c1220] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="opus">Opus (Alta Eficiência / Surround)</option>
                  <option value="aac">AAC (Compatível MP4)</option>
                  <option value="flac">FLAC (Sem Perdas · Lossless)</option>
                  <option value="pcm_24">PCM 24-bit (Sem Compressão)</option>
                </select>
              </label>

              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                <span className="text-sky-300">{audioPlan.summaryBadge}</span>
                <span>~{audioPlan.estimatedAudioBitrateKbps.toLocaleString('pt-BR')} kbps</span>
              </div>

              {audioPlan.containerWarning && (
                <div className="rounded-lg bg-sky-500/10 border border-sky-400/30 px-2.5 py-2 text-[11px] text-sky-200 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{audioPlan.containerWarning}</span>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Histórico de Gravações Locais */}
      <section aria-label="Gravações Salvas">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Gravações da Sessão ({sessions.length})
          </h2>
          <span className="text-xs text-zinc-500">
            Saída configurada: <code className="font-mono text-zinc-300">{effectiveDir}</code>
          </span>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-xl bg-[#151d2c] border border-white/[0.08] p-8 text-center">
            <p className="text-xs text-zinc-400 mb-3">
              Nenhuma gravação registrada nesta sessão ainda. Clique em{' '}
              <strong className="text-zinc-200">Iniciar Gravação</strong> acima ou em{' '}
              <strong className="text-zinc-200">Gravar</strong> na barra de ferramentas da Captura USB.
            </p>
          </div>
        ) : (
          <div className="rounded-xl bg-[#151d2c] border border-white/[0.08] overflow-hidden divide-y divide-white/[0.06]">
            {sessions.map((item) => (
              <div
                key={item.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-4 hover:bg-[#0c1220]/40"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-medium text-zinc-100 truncate">
                      {item.fileName}
                    </span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span className="font-mono text-zinc-400 uppercase">
                      {item.format}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                    {item.outputDir || effectiveDir}
                  </p>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right text-xs font-mono tabular-nums text-zinc-300">
                    <span>{formatUptime(item.durationSec)}</span>
                    <span aria-hidden="true" className="text-zinc-600 mx-1.5">·</span>
                    <span>{item.estimatedSizeMb} MB</span>
                  </div>

                  {item.downloadUrl && (
                    <a
                      href={item.downloadUrl}
                      download={item.fileName}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Baixar</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeleteSession(item.id)}
                    aria-label={`Remover registro ${item.fileName}`}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
    </>
  );
};
