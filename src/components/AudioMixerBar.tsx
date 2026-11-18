import React, { useEffect, useState } from 'react';
import {
  Headphones,
  HelpCircle,
  RefreshCw,
  Share2,
  Speaker,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AudioInputDevice,
  AudioOutputDevice,
  ShareAudioConfig,
  ShareAudioMode,
} from '../types/studio';

interface AudioMixerBarProps {
  hdmiGain: number;
  hdmiMuted: boolean;
  hdmiMonitor: boolean;
  audioDelayMs: number;
  audioInputs: AudioInputDevice[];
  selectedAudioInputId: string;
  audioInputStatus: string | null;
  audioOutputs: AudioOutputDevice[];
  selectedAudioOutputId: string;
  audioOutputStatus: string | null;
  isScanningOutputs: boolean;
  shareConfig: ShareAudioConfig;
  onChangeHdmiGain: (val: number) => void;
  onToggleHdmiMute: () => void;
  onToggleHdmiMonitor: () => void;
  onChangeAudioDelay: (ms: number) => void;
  onSelectAudioInput: (deviceId: string) => void;
  onSelectAudioOutput: (deviceId: string) => void;
  onVerifyAudioOutputs: () => void;
  onToggleShareEnabled: () => void;
  onChangeShareMode: (mode: ShareAudioMode) => void;
  onSelectShareOutput: (deviceId: string) => void;
  onChangeShareGain: (val: number) => void;
}

export const AudioMixerBar: React.FC<AudioMixerBarProps> = ({
  hdmiGain,
  hdmiMuted,
  hdmiMonitor,
  audioDelayMs,
  audioInputs,
  selectedAudioInputId,
  audioInputStatus,
  audioOutputs,
  selectedAudioOutputId,
  audioOutputStatus,
  isScanningOutputs,
  shareConfig,
  onChangeHdmiGain,
  onToggleHdmiMute,
  onToggleHdmiMonitor,
  onChangeAudioDelay,
  onSelectAudioInput,
  onSelectAudioOutput,
  onVerifyAudioOutputs,
  onToggleShareEnabled,
  onChangeShareMode,
  onSelectShareOutput,
  onChangeShareGain,
}) => {
  const [testNote, setTestNote] = useState<string | null>(null);
  const [shareTestNote, setShareTestNote] = useState<string | null>(null);
  const [showTsGuide, setShowTsGuide] = useState(false);

  useEffect(() => {
    if (!showTsGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowTsGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showTsGuide]);

  const playTestToneToOutput = async (
    targetSinkId: string,
    setFeedback: (msg: string | null) => void
  ) => {
    setFeedback(null);
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        setFeedback('Web Audio indisponível.');
        return;
      }
      const ctx = new AudioCtx() as AudioContext & {
        setSinkId?: (id: string) => Promise<void>;
      };
      if (
        targetSinkId &&
        targetSinkId !== 'default' &&
        !targetSinkId.startsWith('tauri:') &&
        typeof ctx.setSinkId === 'function'
      ) {
        try {
          await ctx.setSinkId(targetSinkId);
        } catch {
          // Mantém saída padrão caso o sinkId exija permissão adicional
        }
      }

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.11);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);

      setFeedback('Tom enviado');
      window.setTimeout(() => {
        setFeedback(null);
        ctx.close().catch(() => undefined);
      }, 1500);
    } catch {
      setFeedback('Falha no teste.');
    }
  };

  const hasVirtualCable = audioOutputs.some((d) => d.isVirtualCable);
  const sameOutputSelected =
    shareConfig.enabled &&
    Boolean(shareConfig.outputId) &&
    shareConfig.outputId === selectedAudioOutputId;
  const activeShareLabel =
    audioOutputs.find((d) => d.deviceId === shareConfig.outputId)?.label ??
    'Padrão do Sistema';

  return (
    <>
      <section
        aria-label="Mixer de Áudio Integrado"
        className="rounded-xl bg-[#12151B] border border-white/[0.08] p-3.5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 shrink-0"
      >
        {/* Canal 1: Captura HDMI USB */}
        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-200 truncate">
              HDMI Áudio (Captura USB)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleHdmiMonitor}
                aria-pressed={hdmiMonitor}
                aria-label={hdmiMonitor ? 'Desativar retorno HDMI' : 'Ouvir retorno HDMI'}
                title="Monitorar áudio do console/HDMI na Saída 1 (seu fone)"
                className={`p-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                  hdmiMonitor
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onToggleHdmiMute}
                aria-label={hdmiMuted ? 'Ativar áudio HDMI' : 'Silenciar áudio HDMI'}
                className={`p-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                  hdmiMuted
                    ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
                }`}
              >
                {hdmiMuted ? (
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <select
            aria-label="Selecionar entrada de áudio USB/HDMI"
            value={selectedAudioInputId}
            onChange={(e) => onSelectAudioInput(e.target.value)}
            className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1 text-[11px] text-zinc-200 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            {audioInputs.length === 0 ? (
              <option value="">Entrada HDMI/USB Automática</option>
            ) : (
              audioInputs.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.isElgato ? `★ ${dev.label}` : dev.label}
                </option>
              ))
            )}
          </select>

          <div className="flex items-center gap-3">
            <input
              type="range"
              aria-label="Volume HDMI HD60 S+"
              min={0}
              max={100}
              value={hdmiGain}
              onChange={(e) => onChangeHdmiGain(Number(e.target.value))}
              className="w-full accent-rose-500 cursor-pointer"
            />
            <span className="text-xs font-mono tabular-nums text-zinc-400 w-9 text-right">
              {hdmiMuted ? '0%' : `${hdmiGain}%`}
            </span>
          </div>

          {audioInputStatus && (
            <p className="text-[11px] text-zinc-500 truncate" title={audioInputStatus}>
              {audioInputStatus}
            </p>
          )}
        </div>

        {/* Canal 2: Saída 1 (Seu Fone / Caixa) */}
        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200 truncate">
              <Speaker className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
              <span>Saída 1 · Seu Fone</span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => playTestToneToOutput(selectedAudioOutputId, setTestNote)}
                title="Reproduzir som de teste no seu fone/caixa"
                className="px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                {testNote ?? 'Testar'}
              </button>
              <button
                type="button"
                onClick={onVerifyAudioOutputs}
                disabled={isScanningOutputs}
                aria-label="Verificar dispositivos de saída de áudio"
                title="Verificar dispositivos de áudio disponíveis (fone, USB e cabo virtual)"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3 h-3 ${isScanningOutputs ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Verificar</span>
              </button>
            </div>
          </div>

          <select
            aria-label="Selecionar dispositivo de saída de áudio"
            value={selectedAudioOutputId}
            onChange={(e) => onSelectAudioOutput(e.target.value)}
            className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            {audioOutputs.length === 0 ? (
              <option value="default">Padrão do Sistema</option>
            ) : (
              audioOutputs.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label}
                </option>
              ))
            )}
          </select>

          <p className="text-[11px] text-zinc-500 truncate" title={audioOutputStatus ?? undefined}>
            {audioOutputStatus ??
              `${audioOutputs.length || 1} saída(s) · Clique em Verificar para listar nomes`}
          </p>
        </div>

        {/* Canal 3: Saída 2 (Stream / OBS ou TeamSpeak sem perder o fone) */}
        <div
          data-testid="teamspeak-output-card"
          className="flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <Share2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="text-xs font-medium text-zinc-200 whitespace-nowrap">
                Saída 2
              </span>
              <div
                role="group"
                aria-label="Modo da Saída 2"
                className="inline-flex items-center p-0.5 rounded bg-zinc-900 border border-white/[0.08] shrink-0"
              >
                <button
                  type="button"
                  data-testid="share-mode-stream"
                  aria-pressed={shareConfig.mode === 'stream'}
                  onClick={() => onChangeShareMode('stream')}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                    shareConfig.mode === 'stream'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Stream
                </button>
                <button
                  type="button"
                  data-testid="share-mode-ts"
                  aria-pressed={shareConfig.mode === 'teamspeak'}
                  onClick={() => onChangeShareMode('teamspeak')}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                    shareConfig.mode === 'teamspeak'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  TS
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="toggle-share-output"
                aria-pressed={shareConfig.enabled}
                onClick={onToggleShareEnabled}
                title="Enviar o áudio do jogo simultaneamente para a 2ª saída (OBS/Stream ou TeamSpeak)"
                className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                  shareConfig.enabled
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-zinc-900 border-white/[0.08] text-zinc-300 hover:text-white'
                }`}
              >
                {shareConfig.enabled ? 'Ativa' : 'Ativar'}
              </button>
              <button
                type="button"
                onClick={() =>
                  playTestToneToOutput(shareConfig.outputId || 'default', setShareTestNote)
                }
                title="Enviar tom de teste para a 2ª saída"
                className="px-2 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                {shareTestNote ?? 'Testar'}
              </button>
              <button
                type="button"
                data-testid="open-ts-guide"
                onClick={() => setShowTsGuide(true)}
                aria-label="Abrir guia de áudio para Stream e TeamSpeak"
                title="Como configurar áudio limpo no Modo Stream (OBS) ou TeamSpeak"
                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md bg-zinc-900 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <HelpCircle className="w-3 h-3 text-rose-400" aria-hidden="true" />
                <span>Guia</span>
              </button>
            </div>
          </div>

          <select
            aria-label="Selecionar 2ª saída para Stream ou TeamSpeak"
            value={shareConfig.outputId || selectedAudioOutputId}
            onChange={(e) => onSelectShareOutput(e.target.value)}
            className="w-full bg-zinc-900 border border-white/[0.08] rounded-lg px-2.5 py-1 text-[11px] text-zinc-200 truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            {audioOutputs.length === 0 ? (
              <option value="default">Padrão do Sistema</option>
            ) : (
              audioOutputs.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.isVirtualCable ? `★ ${dev.label}` : dev.label}
                </option>
              ))
            )}
          </select>

          <div className="flex items-center gap-3">
            <input
              type="range"
              aria-label="Volume da 2ª saída Stream ou TeamSpeak"
              min={0}
              max={100}
              value={shareConfig.gain}
              onChange={(e) => onChangeShareGain(Number(e.target.value))}
              className={`w-full accent-emerald-500 cursor-pointer ${
                shareConfig.enabled ? '' : 'opacity-65'
              }`}
            />
            <span className="text-xs font-mono tabular-nums text-zinc-400 w-9 text-right">
              {shareConfig.enabled ? `${shareConfig.gain}%` : 'Off'}
            </span>
          </div>

          <p
            className={`text-[11px] truncate ${
              sameOutputSelected
                ? 'text-amber-300'
                : shareConfig.enabled
                ? 'text-emerald-300/90'
                : 'text-zinc-500'
            }`}
          >
            {sameOutputSelected
              ? 'Mesma saída do fone — escolha um Cabo Virtual (VB-Cable / Wave Link).'
              : shareConfig.enabled
              ? shareConfig.mode === 'stream'
                ? `Stream limpo (${shareConfig.gain}%) → ${activeShareLabel}`
                : `Enviando p/ ${activeShareLabel}`
              : hasVirtualCable
              ? shareConfig.mode === 'stream'
                ? 'Bus de Stream pronto — independe do mudo do fone.'
                : 'Cabo virtual pronto — clique em Ativar.'
              : 'Sem cabo virtual — clique em Guia.'}
          </p>
        </div>

        {/* Canal 4: Compensação de Sincronia */}
        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-200">
              Sincronia Áudio / HDMI
            </span>
            <span className="text-xs font-mono tabular-nums text-zinc-300">
              {audioDelayMs > 0 ? `+${audioDelayMs}` : audioDelayMs} ms
            </span>
          </div>

          <p className="text-[11px] text-zinc-500 leading-snug">
            Ajusta atraso UAC 48kHz para alinhar som e imagem nas duas saídas.
          </p>

          <input
            type="range"
            aria-label="Sincronia de áudio em milissegundos"
            min={-100}
            max={250}
            step={5}
            value={audioDelayMs}
            onChange={(e) => onChangeAudioDelay(Number(e.target.value))}
            className="w-full accent-rose-500 cursor-pointer"
          />
        </div>
      </section>

      {showTsGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowTsGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ts-guide-title"
            data-testid="teamspeak-guide-dialog"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-xl bg-[#12151B] border border-white/15 p-5 shadow-2xl space-y-4 text-xs text-zinc-300 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="ts-guide-title" className="text-sm font-semibold text-zinc-100">
                  Guia da Saída 2 · Modo Stream (OBS/Live) &amp; TeamSpeak
                </h2>
                <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                  A Saída 2 envia um feed de áudio limpo e sincronizado, totalmente independente do volume ou do mudo do seu fone na Saída 1.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTsGuide(false)}
                aria-label="Fechar guia de áudio"
                className="p-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-lg bg-[#0B0D10] border border-rose-500/25 p-3.5 space-y-2 leading-relaxed">
              <p className="font-semibold text-rose-300">
                Modo Stream (OBS / Streamlabs — áudio do jogo isolado da sua call)
              </p>
              <ol className="list-decimal list-inside space-y-1 text-zinc-300">
                <li>
                  Selecione <strong className="text-white">Stream</strong> na Saída 2 e escolha um canal virtual como <span className="font-mono text-emerald-300">CABLE Input</span>, <span className="font-mono text-emerald-300">VoiceMeeter Input</span> ou <span className="font-mono text-emerald-300">Wave Link Stream</span>.
                </li>
                <li>
                  Deixe o volume da Saída 2 em <strong className="text-white">80–100%</strong> — mesmo que você abaixe ou mute seu fone na Saída 1, a live continua ouvindo o jogo normalmente.
                </li>
                <li>
                  No <strong className="text-white">OBS Studio</strong>, adicione uma fonte <em>Captura de Saída/Entrada de Áudio</em> apontando para <strong className="text-white">CABLE Output</strong> (ou <em>Wave Link Stream</em>). Assim o som do jogo fica separado do Discord/TeamSpeak.
                </li>
              </ol>
            </div>

            <div className="rounded-lg bg-[#0B0D10] border border-emerald-500/25 p-3.5 space-y-2 leading-relaxed">
              <p className="font-semibold text-emerald-300">
                Modo TeamSpeak (compartilhar o som do jogo com amigos na call)
              </p>
              <ol className="list-decimal list-inside space-y-1 text-zinc-300">
                <li>
                  Instale o <strong className="text-white">VB-Audio Virtual Cable</strong> (gratuito) e clique em <strong className="text-white">Verificar</strong>.
                </li>
                <li>
                  Deixe <strong className="text-white">Saída 1 · Seu Fone</strong> no seu fone normal (ex.: <span className="font-mono text-zinc-200">EDIFIER W800BT</span>) e ative <strong className="text-white">Saída 2 · TS</strong> em <span className="font-mono text-emerald-300">★ CABLE Input</span> (50–70%).
                </li>
                <li>
                  No <strong className="text-white">TeamSpeak</strong>: abra uma 2ª instância com <code className="text-emerald-300 font-mono">--nosingleinstance</code> usando <strong className="text-white">CABLE Output</strong> em <em>Options → Capture</em>, marque <em>Continuous Transmission</em> e desmarque <em>Echo cancellation</em> / <em>Noise reduction</em> (ou use <strong className="text-white">VoiceMeeter</strong> na saída <strong className="text-white">B1</strong>).
                </li>
              </ol>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onVerifyAudioOutputs}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                Verificar Dispositivos Agora
              </button>
              <button
                type="button"
                onClick={() => setShowTsGuide(false)}
                className="px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

