<div align="center">

<img src="docs/images/capiview-hero.png" alt="CapiView — Capture · Record · Stream" width="460" />

# CapiView

**Central moderna de captura USB/HDMI, mixagem de áudio em tempo real, gravação local e transmissão multi-plataforma.**

*Capture · Record · Stream — feito com identidade brasileira e foco em baixa latência.*

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0B0F17" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Tauri-2.0_Desktop-FFC131?style=for-the-badge&logo=tauri&logoColor=0B0F17" alt="Tauri 2 Desktop" />
  <img src="https://img.shields.io/badge/Testes-28%2F28_Passando-10B981?style=for-the-badge&logo=node.js&logoColor=white" alt="28 testes passando" />
</p>

[Recursos](#-principais-recursos) · [Capturas de Tela](#-capturas-de-tela) · [Atalhos de Teclado](#-atalhos-globais-de-teclado) · [Como Executar](#-como-executar-localmente) · [Build Desktop (Tauri)](#-build-desktop-windows--tauri-2) · [Arquitetura](#-estrutura-do-projeto)

</div>

---

## Sobre o Projeto

O **CapiView** é um estúdio completo para placas de captura USB/HDMI (Elgato, AverMedia, placas UVC 3.0/HDMI 2.1 e câmeras USB) projetado para jogadores, criadores de conteúdo e streamers que querem **visualizar o console em tela cheia com baixa latência**, **mixar jogo e microfone com precisão**, **gravar clipes instantâneos** e **transmitir ao vivo simultaneamente** sem a complexidade excessiva de múltiplos softwares abertos.

---

## Principais Recursos

### Vídeo, Captura & Frame Generation
- **Captura USB/HDMI Plug-and-Play:** Detecção automática do nome real da placa de captura, seletor de resolução (`Nativo`, `4K`, `1440p`, `1080p`, `720p`), taxa de quadros (`Auto`, `60`, `120`, `144 fps`), formato UVC (`NV12`, `YUY2`, `MJPEG`) e botão **Forçar Reconexão** em 1 clique caso o sinal caia.
- **Frame Generation no Preview:** Interpolação Temporal em tempo real (e perfis prontos para Fluxo Óptico GPU / Lossless Scaling no desktop), multiplicadores **2X / 3X / 4X**, Multiplicador Adaptativo ao Hz do monitor, **Reparo de Frame Pacing (30 fps)**, **Proteção de HUD (Auto HUD Lock)** e **Proteção de Bordas (Edge Guard)**.
- **Perfis por Console / Jogo:** Troque em 1 clique entre perfis prontos (*Console 4K / HDR*, *Portátil / 1080p60*, *Retrô 4:3 / Overscan*) ou salve seus próprios perfis personalizados com resolução, cor, Frame Gen, enquadramento e recorte.
- **Correção de Cor & HDR10:** Presets universais (*Preto Profundo*, *Expansão RGB 16–235 → 0–255*, *Alto Contraste*, *Vívido*, *Original*), controles finos de brilho/contraste/saturação, nitidez 3×3 (*Sharpening*) e detecção automática de monitor HDR10 / Wide Gamut P3.
- **Facecam (Picture-in-Picture) & Recorte (Crop / Overscan):** Sobreposição de webcam independente em qualquer um dos 4 cantos com tamanho, cantos arredondados, espelhamento e borda personalizável, além de corte fino nas 4 bordas para remover tarjas pretas ou overscan de consoles retrô.

### Mesa de Mixagem & Áudio Avançado
- **Mesa de Mixagem em Tempo Real:** Console de 4 canais (**Áudio do Jogo HDMI**, **Microfone**, **Saída 2 Aux** e **Master & Limiter**) com **medidores VU segmentados em dBFS**, marcador **Peak Hold**, controle de ganho individual com atalho de `0 dB (100%)`, **Mudo**, **Solo**, **Retorno no Fone**, **Filtro de Ruído** e modo **Testar VU** para calibração.
- **Compressor / Limiter Anti-Clip:** Proteção dinâmica via Web Audio (`DynamicsCompressorNode`) com ajuste de *Threshold* (`-20` a `-1 dB`), medidor de redução de ganho (*GR*) em tempo real e proteção dedicada para o microfone.
- **Saída 2 Independente (Live / OBS ou Chamada de Voz):** Roteamento limpo para cabos virtuais (*VB-Cable*, *VoiceMeeter*, *Wave Link*) com guia passo a passo integrado e ajuste de **Sincronia Áudio / Vídeo (0–250 ms)**.
- **Surround 5.1 / 7.1 & Áudio Hi-Res:** Detecção de capacidades do hardware da placa de captura com suporte configurável até **7.1 canais**, **96 / 192 kHz**, **24-bit** e codecs **AAC**, **Opus**, **FLAC** e **PCM 24-bit** (com recomendação inteligente de contêiner MKV e fallback automático).

### Streaming, Gravação & Galeria
- **Modo Streamer Multi-Plataforma:** Transmissão simultânea para **Twitch**, **YouTube Live**, **Kick** e **TikTok LIVE** via RTMP/RTMPS (com diagnóstico de servidores, FFmpeg no backend/desktop, metas de doação, alertas visuais/sonoros e integração com Chat IRC da Twitch).
- **Sobreposições Editáveis no Palco:** Camadas arrastáveis com variáveis dinâmicas (`{{fps}}`, `{{res}}`, `{{cpu}}`, `{{ram}}`, `{{meta}}`, `{{ultimo_alerta}}`, `{{tempo}}`).
- **Gravação Local & Replay Instantâneo:** Gravação em **MKV** ou **MP4** com escolha de pasta, padrão de nome automático, buffer circular de **Replay Instantâneo** (15s–120s) e captura de **Screenshots PNG**.
- **Galeria Integrada de Clipes e Screenshots:** Revise suas gravações, clipes de replay e capturas de tela dentro do próprio app, filtre por tipo, busque por nome, renomeie arquivos, apare início/fim de vídeos e exporte ou baixe em um clique.
- **Segurança contra Desconfiguração:** Botões **Redefinir** presentes em cada módulo (Cor, Qualidade, Crop, Frame Gen, Sincronia, Mixer, Limiter, Facecam, Atalhos e Overlays).

---

## Capturas de Tela

### Estúdio de Captura USB & Painel Frame Gen
<p align="center">
  <img src="docs/images/studio-framegen.png" alt="Estúdio de Captura USB e Frame Generation no CapiView" width="100%" />
</p>

### Mesa de Mixagem em Tempo Real (VU Meters em dBFS, Solo, Mudo & Limiter)
<p align="center">
  <img src="docs/images/audio-mixer.png" alt="Mesa de Mixagem de Áudio com medidores VU em tempo real no CapiView" width="100%" />
</p>

### Modo Streamer Multi-Plataforma & Galeria Integrada

<table>
  <tr>
    <td width="50%" align="center">
      <strong>Modo Streamer (Twitch, YouTube, Kick &amp; TikTok)</strong><br /><br />
      <img src="docs/images/streamer-mode.png" alt="Modo Streamer Multi-Plataforma do CapiView" width="100%" />
    </td>
    <td width="50%" align="center">
      <strong>Galeria Integrada de Clipes &amp; Screenshots</strong><br /><br />
      <img src="docs/images/gallery-view.png" alt="Galeria Integrada de Clipes e Screenshots do CapiView" width="100%" />
    </td>
  </tr>
</table>

---

## Atalhos Globais de Teclado

Todos os atalhos podem ser personalizados na aba **Tela** do painel lateral do Studio (com detecção automática de conflitos e botão de redefinição):

| Ação | Atalho Padrão | Descrição |
| :--- | :---: | :--- |
| **Iniciar / Parar Gravação** | `Alt + R` | Inicia ou finaliza a gravação local MKV/MP4 |
| **Salvar Clipe (Replay)** | `Alt + C` | Salva o buffer do Replay Instantâneo direto na Galeria |
| **Capturar Screenshot (PNG)** | `Alt + S` | Captura um quadro instantâneo em PNG e envia à Galeria |
| **Mutar / Desmutar Captura** | `Alt + M` | Silencia ou reativa o áudio do jogo (HDMI/USB) |
| **Mutar / Desmutar Microfone** | `Alt + Shift + M` | Silencia ou reativa rapidamente o microfone |
| **Forçar Reconexão da Placa** | `Alt + K` | Reinicia o stream USB/HDMI caso o sinal da placa trave |
| **Alternar Tela Cheia** | `Alt + F` | Entra ou sai do modo tela cheia no monitor do Studio |

---

## Stack Tecnológica

| Camada | Tecnologias |
| :--- | :--- |
| **Interface & Estado** | React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Motion |
| **Vídeo & Áudio em Tempo Real** | HTML5 Canvas 2D, MediaDevices (UVC/UAC), Web Audio API (`AnalyserNode`, `DynamicsCompressorNode`, `DelayNode`), MediaRecorder |
| **Servidor Local & Streaming** | Node.js, Express, WebSocket (`ws`), integração FFmpeg RTMP/RTMPS |
| **App Desktop Nativo** | Tauri 2 (Rust) com instalador Windows (NSIS / WiX) e telemetria real de CPU/RAM |
| **Build & Qualidade** | Vite 8, TypeScript (`tsc --noEmit`), Node Test Runner (`node:test`) |

---

## Como Executar Localmente

### Pré-requisitos
- **Node.js** 20+ (ou **Bun**)
- *(Opcional)* **FFmpeg** instalado no `PATH` para transmissão RTMP/RTMPS direta
- *(Opcional)* **Rust + Cargo** para gerar o executável desktop via Tauri 2

### 1. Clonar e instalar dependências
```bash
git clone https://github.com/SEU_USUARIO/capiview.git
cd capiview
npm install
```

### 2. Iniciar o servidor de desenvolvimento
```bash
npm run dev
```
Acesse no navegador em **`http://localhost:3000`**.

### 3. Scripts disponíveis
```bash
npm run dev       # Inicia o servidor Express + Vite na porta 3000
npm run build     # Gera o bundle de produção em /dist
npm run lint      # Validação de tipos TypeScript (tsc --noEmit)
npm run preview   # Pré-visualiza o build de produção
```

---

## Testes Automatizados

A lógica pura do estúdio (telemetria, Frame Generation, plano de áudio Surround/Hi-Res, mixer de áudio e VU meters, geometria de Crop/Facecam, atalhos, validação de gravação e streaming) é coberta por **28 testes unitários determinísticos**:

```bash
npx tsx --test src/utils/studioLogic.test.ts
```

---

## Build Desktop (Windows / Tauri 2)

O projeto já inclui a estrutura completa do **Tauri 2** em `src-tauri/` (incluindo workflow de release em `.github/workflows/release.yml` para gerar instaladores Windows `.exe` / `.msi`):

```bash
# Modo desenvolvimento nativo (requer Rust toolchain instalada)
npx @tauri-apps/cli dev

# Gerar instalador nativo de produção
npx @tauri-apps/cli build
```

---

## Estrutura do Projeto

```text
capiview/
├── docs/
│   └── images/                  # Capturas de tela e arte oficial para o README
├── public/
│   └── assets/                  # Mascote Capivara e recursos estáticos
├── src/
│   ├── components/
│   │   ├── TopBar.tsx                   # Barra superior + animação capivara em standby
│   │   ├── PreviewCanvas.tsx            # Palco de vídeo, Web Audio DSP, Facecam PiP e Replay
│   │   ├── StudioInspectorSidebar.tsx   # Abas Qualidade, Frame Gen, Cor, Áudio e Tela
│   │   ├── AudioMixerConsole.tsx        # Mesa de mixagem 4 canais com VU Meters em tempo real
│   │   ├── AudioSettingsView.tsx        # Configurações completas de som, Saída 2 e Surround
│   │   ├── StreamerModeView.tsx         # Central de live multi-plataforma, metas e alertas
│   │   ├── OverlaysView.tsx             # Editor visual de sobreposições e tokens
│   │   ├── RecordingView.tsx            # Configuração de gravação local MKV/MP4
│   │   └── MediaGalleryView.tsx         # Galeria integrada com busca, renomeação e trim
│   ├── hooks/
│   │   └── useSystemPerformance.ts      # Monitoramento de CPU, RAM e FPS real
│   ├── types/
│   │   └── studio.ts                    # Contratos TypeScript da aplicação
│   └── utils/
│       ├── defaultState.ts              # Presets, perfis de console e valores padrão
│       ├── studioLogic.ts               # Regras puras de vídeo, áudio, mixer e streaming
│       └── studioLogic.test.ts          # Suíte com 28 testes unitários
├── src-tauri/                   # Backend nativo Rust / Tauri 2 (telemetria e desktop)
├── server.ts                    # Servidor Express + bridge WebSocket/FFmpeg RTMP
└── package.json
```

---

<div align="center">
  Feito para quem captura, grava e faz live sem complicação. 🦫🎮
</div>
