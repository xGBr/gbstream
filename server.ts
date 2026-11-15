import express from 'express';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import JSZip from 'jszip';

const PORT = 3000;
const ROOT_DIR = process.cwd();

interface TauriFileEntry {
  path: string;
  language: string;
  content: string;
  description: string;
}

const TAURI_FILE_MANIFEST: Array<{ relPath: string; language: string; description: string }> = [
  {
    relPath: 'src-tauri/Cargo.toml',
    language: 'toml',
    description: 'Dependências Rust (Tauri v2, Tokio, Tungstenite, Nokhwa UVC, CPAL áudio).',
  },
  {
    relPath: 'src-tauri/tauri.conf.json',
    language: 'json',
    description: 'Configuração da janela minimalista e empacotador de instaladores (NSIS, WiX, DMG, AppImage).',
  },
  {
    relPath: 'src-tauri/src/main.rs',
    language: 'rust',
    description: 'Ponto de entrada Tauri com comandos IPC para captura, multi-stream, chat e overlays.',
  },
  {
    relPath: 'src-tauri/src/capture.rs',
    language: 'rust',
    description: 'Detecção automática de Elgato HD60 S+ via UVC (vídeo) e UAC 48kHz (áudio).',
  },
  {
    relPath: 'src-tauri/src/stream.rs',
    language: 'rust',
    description: 'Pipeline único de codificação GPU (NVENC/VideoToolbox/x264) com FFmpeg tee multi-RTMP.',
  },
  {
    relPath: 'src-tauri/src/chat.rs',
    language: 'rust',
    description: 'Cliente WebSocket assíncrono para Twitch IRC em tempo real.',
  },
  {
    relPath: 'src-tauri/src/overlays.rs',
    language: 'rust',
    description: 'Serialização de sobreposições de texto e geração de filtros drawtext.',
  },
  {
    relPath: 'src-tauri/capabilities/default.json',
    language: 'json',
    description: 'Permissões de segurança Tauri v2 para eventos e janela principal.',
  },
  {
    relPath: 'src-tauri/build.rs',
    language: 'rust',
    description: 'Script de compilação padrão Tauri v2.',
  },
  {
    relPath: 'src-tauri/build-windows.cmd',
    language: 'batch',
    description: 'Atalho Windows (.cmd) que executa o build-windows.ps1 sem bloqueio de ExecutionPolicy.',
  },
  {
    relPath: 'src-tauri/build-windows.ps1',
    language: 'powershell',
    description: 'Script PowerShell para compilar os instaladores Windows (.exe NSIS e .msi WiX).',
  },
  {
    relPath: 'src-tauri/release-workflow.yml',
    language: 'yaml',
    description: 'Workflow GitHub Actions para compilar instaladores .exe, .msi, .dmg e .AppImage.',
  },
  {
    relPath: 'src-tauri/README-TAURI.md',
    language: 'markdown',
    description: 'Documentação de build local e boas práticas para Elgato HD60 S+.',
  },
];

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'pulsecast-studio' });
  });

  app.get('/api/tauri-files', async (_req, res) => {
    try {
      const files: TauriFileEntry[] = await Promise.all(
        TAURI_FILE_MANIFEST.map(async (item) => {
          const fullPath = path.join(ROOT_DIR, item.relPath);
          const content = await fs.readFile(fullPath, 'utf-8');
          return {
            path: item.relPath,
            language: item.language,
            description: item.description,
            content,
          };
        })
      );
      res.json({ files });
    } catch (err) {
      res.status(500).json({ error: 'Falha ao carregar arquivos do projeto Tauri.' });
    }
  });

  app.get('/api/download-tauri-zip', async (_req, res) => {
    try {
      const zip = new JSZip();

      async function addFolderToZip(dirRel: string) {
        const fullDir = path.join(ROOT_DIR, dirRel);
        const entries = await fs.readdir(fullDir, { withFileTypes: true });
        for (const entry of entries) {
          const entryRel = path.posix.join(dirRel, entry.name);
          if (entry.isDirectory()) {
            await addFolderToZip(entryRel);
          } else if (entry.isFile()) {
            const buf = await fs.readFile(path.join(ROOT_DIR, entryRel));
            zip.file(entryRel, buf);
          }
        }
      }

      await addFolderToZip('src');
      await addFolderToZip('src-tauri');

      for (const rootFile of ['index.html', 'tsconfig.json', 'vite.config.ts']) {
        const content = await fs.readFile(path.join(ROOT_DIR, rootFile));
        zip.file(rootFile, content);
      }

      // Coloca o workflow no caminho padrão do GitHub Actions e inclui .gitignore no .zip
      const workflowBuf = await fs.readFile(path.join(ROOT_DIR, 'src-tauri/release-workflow.yml'));
      zip.file('.github/workflows/release.yml', workflowBuf);
      const gitignoreBuf = await fs.readFile(path.join(ROOT_DIR, '.gitignore'));
      zip.file('.gitignore', gitignoreBuf);

      // Gera package.json limpo para build Tauri desktop (sem esbuild 0.25 conflitante com Vite 8 nem pacotes de servidor)
      const rawPkg = JSON.parse(await fs.readFile(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
      const excludedDeps = new Set([
        'express',
        'dotenv',
        'ws',
        'jszip',
        '@google/genai',
      ]);
      const excludedDevDeps = new Set([
        'esbuild',
        'tsx',
        '@types/express',
        '@types/ws',
        '@types/node',
      ]);

      const desktopDeps = Object.fromEntries(
        Object.entries(rawPkg.dependencies ?? {}).filter(([k]) => !excludedDeps.has(k))
      );
      const desktopDevDeps = Object.fromEntries(
        Object.entries(rawPkg.devDependencies ?? {}).filter(([k]) => !excludedDevDeps.has(k))
      );

      const desktopPkg = {
        name: 'pulsecast-studio',
        version: '0.1.0',
        private: true,
        type: 'module',
        scripts: {
          dev: 'vite',
          build: 'vite build',
          tauri: 'tauri',
        },
        dependencies: desktopDeps,
        devDependencies: {
          ...desktopDevDeps,
          '@tauri-apps/cli': '^2.1.0',
        },
      };
      zip.file('package.json', JSON.stringify(desktopPkg, null, 2));

      const outBuffer = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="pulsecast-studio-windows-tauri.zip"');
      res.send(outBuffer);
    } catch {
      res.status(500).json({ error: 'Falha ao empacotar o projeto Tauri para download.' });
    }
  });

  const server = http.createServer(app);

  // Servidor WebSocket para relay unificado de chat em tempo real (noServer evita destruir upgrades do Vite)
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Set<WebSocket>();

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/ws/chat') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws) => {
    clients.add(ws);

    ws.on('message', (rawData) => {
      try {
        const parsed = JSON.parse(rawData.toString());
        const payload = JSON.stringify({
          type: 'chat_message',
          message: parsed,
        });
        for (const client of clients) {
          if (client.readyState === WebSocket.OPEN) {
            client.send(payload);
          }
        }
      } catch {
        // Ignorar payloads malformados
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PulseCast Studio ativo em http://localhost:${PORT}`);
  });
}

startServer();
