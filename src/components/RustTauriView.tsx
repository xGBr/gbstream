import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2, Terminal } from 'lucide-react';
import type { TauriSourceFile } from '../types/studio';

const ARCHITECTURE_SUGGESTIONS: Array<{
  title: string;
  benefit: string;
  detail: string;
}> = [
  {
    title: '01. Captura UVC/UAC Nativa da Elgato HD60 S+',
    benefit: 'Sem drivers proprietários pesados em Windows, macOS e Linux',
    detail:
      'A HD60 S+ expõe vídeo USB 3.0 UVC (NV12/YUY2 1080p60) e áudio UAC 48kHz. No módulo src-tauri/src/capture.rs usamos nokhwa + cpal para detectar a placa automaticamente e compensar o atraso HDMI com audio_delay_ms.',
  },
  {
    title: '02. Codificação Única + FFmpeg Tee Muxer',
    benefit: 'Economiza até 65% de GPU/CPU ao transmitir para 3+ plataformas',
    detail:
      'Em vez de abrir 3 codificadores separados para Twitch, YouTube e Kick, o módulo stream.rs codifica uma única vez via NVENC/VideoToolbox e replica os pacotes FLV com -f tee e onfail=ignore (se um servidor cair, os outros continuam no ar).',
  },
  {
    title: '03. Instaladores Nativos NSIS, WiX MSI, DMG e AppImage',
    benefit: 'Instalador leve (~12 MB) graças ao WebView nativo do Tauri v2',
    detail:
      'Diferente de apps Electron (>140 MB), o tauri.conf.json empacota binários Rust otimizados com LTO e gera instaladores em português (.exe NSIS e .msi) via cargo tauri build ou GitHub Actions.',
  },
  {
    title: '04. Melhorias Recomendadas para Próxima Versão',
    benefit: 'Recursos de alto impacto mantendo a interface minimalista',
    detail:
      'Adicionar Replay Buffer em RAM (salvar últimos 30s com atalho global), separação de faixa de áudio (Discord vs Jogo no VOD) e filtro de nitidez/HDR-to-SDR tone mapping via shader WGSL/FFmpeg para consoles PS5/Xbox.',
  },
];

export const RustTauriView: React.FC = () => {
  const [files, setFiles] = useState<TauriSourceFile[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('src-tauri/src/main.rs');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/tauri-files')
      .then((res) => {
        if (!res.ok) throw new Error('Falha ao carregar arquivos Rust.');
        return res.json();
      })
      .then((data: { files: TauriSourceFile[] }) => {
        if (!active) return;
        setFiles(data.files);
        if (data.files.length > 0) {
          setSelectedPath(data.files[0].path);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erro desconhecido');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const currentFile =
    files.find((f) => f.path === selectedPath) ?? files[0] ?? null;

  const handleCopy = async () => {
    if (!currentFile) return;
    try {
      await navigator.clipboard.writeText(currentFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard indisponível
    }
  };

  const handleDownloadZip = () => {
    window.location.href = '/api/download-tauri-zip';
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-100">
            Código Rust + Tauri v2 & Instalador
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Arquivos reais do backend nativo em Rust e configurações de empacotamento para Windows, macOS e Linux.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={files.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Baixar Projeto Windows + Tauri (.zip)</span>
        </button>
      </div>

      {/* Guia direto para gerar .exe e .msi no Windows */}
      <section aria-label="Como gerar o instalador Windows" className="flex flex-col gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Como Gerar o Instalador Windows (.exe e .msi)
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Este servidor web roda em Linux sem compilador MSVC/Rust; por isso, o arquivo .zip acima já inclui ícones .ico, frontend completo, backend Rust e scripts prontos para gerar o instalador nativo:
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-[#12151B] border border-white/[0.08] p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
              <Terminal className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
              <span>Opção 1: Gerar no seu PC Windows (1 comando)</span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Extraia o .zip, instale o Rust (<code className="font-mono text-zinc-300">rustup.rs</code> + C++ Build Tools) e Node.js, depois execute (ou dê duplo clique):
            </p>
            <pre className="rounded-md bg-black/50 border border-white/[0.06] px-3 py-2 text-xs font-mono text-emerald-300 overflow-x-auto">
              .\src-tauri\build-windows.cmd
            </pre>
            <p className="text-[11px] text-zinc-500">
              O <code className="font-mono">.cmd</code> contorna bloqueios do PowerShell e gera <code className="font-mono">-setup.exe</code> (NSIS) e <code className="font-mono">.msi</code> (WiX em pt-BR).
            </p>
          </div>

          <div className="rounded-xl bg-[#12151B] border border-white/[0.08] p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
              <FileCode2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Opção 2: GitHub Actions Automático (Releases .exe / .msi)</span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              O arquivo <code className="font-mono text-zinc-300">.github/workflows/release.yml</code> já está configurado no repositório. A cada deploy para <code className="font-mono text-zinc-300">main</code> ou tag <code className="font-mono text-zinc-300">v*</code>, o GitHub compila o app e cria uma Release com os instaladores:
            </p>
            <pre className="rounded-md bg-black/50 border border-white/[0.06] px-3 py-2 text-xs font-mono text-zinc-200 overflow-x-auto">
              Aba GitHub Releases → PulseCast Studio (.exe / .msi)
            </pre>
          </div>
        </div>
      </section>

      {/* Sugestões e Melhorias Arquiteturais */}
      <section aria-label="Sugestões e Melhorias para Elgato HD60 S+">
        <h2 className="font-display text-base font-semibold text-zinc-100 mb-4">
          Sugestões Técnicas e Melhorias para o Projeto
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ARCHITECTURE_SUGGESTIONS.map((item) => (
            <div
              key={item.title}
              className="rounded-xl bg-[#12151B] border border-white/[0.08] p-5 flex flex-col gap-2"
            >
              <h3 className="font-display text-sm font-semibold text-zinc-100">
                {item.title}
              </h3>
              <p className="text-xs font-medium text-emerald-400">
                {item.benefit}
              </p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Explorador de Código Rust / Tauri */}
      <section aria-label="Explorador de Código Fonte Rust e Tauri">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Estrutura Completa em <code className="font-mono text-zinc-300">src-tauri/</code>
          </h2>
          <span className="text-xs font-mono text-zinc-400">
            Comando de build: cargo tauri build
          </span>
        </div>

        {loading ? (
          <div className="rounded-xl bg-[#12151B] border border-white/[0.08] p-8 text-center text-xs text-zinc-400">
            Carregando arquivos Rust e Tauri...
          </div>
        ) : error ? (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-xs text-rose-300">
            {error}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 rounded-xl bg-[#12151B] border border-white/[0.08] overflow-hidden">
            {/* Lista de Arquivos */}
            <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/[0.08] p-3 flex flex-col gap-1 max-h-[540px] overflow-y-auto">
              {files.map((file) => {
                const active = currentFile?.path === file.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`flex items-start gap-2.5 text-left px-3 py-2.5 rounded-lg transition-colors cursor-pointer ${
                      active
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60'
                    }`}
                  >
                    <FileCode2 className="w-4 h-4 mt-0.5 shrink-0 text-zinc-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="block text-xs font-mono truncate">
                        {file.path}
                      </span>
                      <span className="block text-[11px] text-zinc-500 line-clamp-1">
                        {file.description}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Conteúdo do Arquivo */}
            <div className="lg:col-span-8 flex flex-col min-w-0">
              {currentFile && (
                <>
                  <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-4 bg-zinc-950/40">
                    <div className="min-w-0">
                      <span className="block text-xs font-mono text-zinc-200 truncate">
                        {currentFile.path}
                      </span>
                      <span className="block text-[11px] text-zinc-500 truncate">
                        {currentFile.description}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-4 text-xs font-mono text-zinc-300 overflow-x-auto max-h-[480px] leading-relaxed">
                    <code>{currentFile.content}</code>
                  </pre>
                </>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
