<div align="center">

<img src="docs/images/capiview-hero.png" alt="CapiView — Capture · Record · Stream" width="460" />

# CapiView

**Estúdio para placa de captura USB/HDMI: preview de baixa latência, gravação local, replay instantâneo e transmissão ao vivo para várias plataformas.**

*Capture · Record · Stream — feito com identidade brasileira.*

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0B0F17" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Tauri-2.0_Desktop-FFC131?style=for-the-badge&logo=tauri&logoColor=0B0F17" alt="Tauri 2 Desktop" />
</p>

[Download](#download) · [Recursos](#principais-recursos) · [Limitações](#o-que-cada-recurso-faz-de-verdade) · [Atalhos](#atalhos-de-teclado) · [Como Executar](#como-executar-localmente) · [Releases](#como-os-releases-são-gerados) · [Estrutura](#estrutura-do-projeto)

</div>

---

## Sobre o Projeto

O **CapiView** é um estúdio para placas de captura USB/HDMI (Elgato, AverMedia, placas UVC e câmeras USB). Serve para quem quer **ver o console com baixa latência**, **gravar e salvar clipes** e **transmitir ao vivo** sem manter vários programas abertos.

O app desktop é feito com **Tauri 2** (Rust + WebView). O vídeo é capturado e composto no front-end (React + Canvas), codificado em H.264 pela GPU (WebCodecs) e enviado ao **FFmpeg**, que publica via RTMP/RTMPS.

---

## Download

Cada push na `main` gera um release em **[Releases](https://github.com/xGBr/gbstream/releases)** com os instaladores:

| Sistema | Arquivos |
| :--- | :--- |
| **Windows x64** (recomendado) | `.exe` (NSIS) e `.msi` |
| **Windows x86** (32 bits) | `.exe` e `.msi` |
| **Linux x64** | `.deb`, `.rpm` e `.AppImage` |
| **Linux ARM64** | `.deb`, `.rpm` e `.AppImage` |

- **Windows:** o instalador **não** leva o FFmpeg (fica bem menor). Para transmitir, abra *Modo Streamer → Qualidade & Encoder* e clique em **Instalar FFmpeg**: o app baixa o build do gyan.dev (cerca de 100 MB), confere o checksum SHA-256 publicado, testa o executável e o guarda em `%LOCALAPPDATA%\CapiView\ffmpeg`. Essa pasta fica fora da instalação, então **atualizar o app não apaga o FFmpeg** e não é preciso instalar de novo. Se o gyan.dev falhar, tenta o build do BtbN no GitHub. Gravar, tirar prints e usar a Galeria funcionam sem ele. O FFmpeg é de 64 bits: num Windows realmente de 32 bits, instale-o no sistema.
- **Linux:** o app não baixa o FFmpeg; instale pelo gerenciador de pacotes (`sudo apt install ffmpeg`). O `.deb` o recomenda como dependência. A transmissão direta pela GPU depende de WebCodecs, que o WebKitGTK ainda não oferece por completo, então no Linux o app tende a usar o modo de compatibilidade, que re-codifica com FFmpeg e usa mais CPU. Os pacotes Linux são compilados automaticamente, mas **ainda não foram validados com uma placa de captura real**.
- **Atualização automática:** o app instalado pelo `.exe` (Windows) ou pelo `.AppImage` (Linux) verifica sozinho se há versão nova, confere a assinatura e instala com o botão **Atualizar agora**. Ele não atualiza durante uma live ou gravação e nunca reinicia sem você clicar. A versão instalada aparece discretamente ao lado do logo (ex.: `v0.1.42`); clicar nela mostra se está atualizado, o horário da última verificação e, se a verificação falhar, o motivo provável, com o botão **Verificar agora**. O app verifica ao abrir e a cada 6 horas, e avisa uma vez "atualizado: v antiga → v nova" depois de uma atualização. Os pacotes `.msi`, `.deb` e `.rpm` não se atualizam sozinhos: o app só avisa e abre a página de download. A primeira versão com esse recurso precisa ser instalada à mão; as seguintes se atualizam.

---

## Principais Recursos

### Vídeo e captura
- **Captura plug-and-play:** detecção do nome real da placa, formato UVC (`NV12`, `YUY2`, `MJPEG`) e botão **Forçar Reconexão**. Na opção **Automática**, o tamanho e a taxa de quadros são os do próprio sinal da placa (lidos dela e mostrados na barra do topo); o seletor de resolução (`4K`, `1440p`, `1080p`, `720p`) define o tamanho de saída do preview, dos prints e da gravação. O áudio da placa entra sempre sem processamento do navegador (sem eco, ruído ou ganho automático).
- **Cor fiel à captura:** o preset *Original* não altera a imagem. Há também *Expansão RGB 16–235 → 0–255*, *Preto Profundo*, *Alto Contraste* e *Vívido*, além de brilho, contraste e saturação manuais.
- **Nitidez e Clareza:** realce 3×3 ajustável (*Nitidez*) e um ajuste de contraste/saturação (*Clareza*).
- **Geração de quadros (Frame Gen):** cria quadros intermediários quando a fonte entrega menos FPS que o alvo (por exemplo 30 → 60). Veja os detalhes e limites [abaixo](#o-que-cada-recurso-faz-de-verdade).
- **Perfis por console/jogo:** troque em 1 clique entre perfis prontos (*Console 4K*, *Portátil 1080p60*, *Retrô 4:3*) ou salve os seus.
- **Facecam (PiP) e recorte:** webcam em qualquer canto, com tamanho, bordas e espelhamento, e corte fino nas 4 bordas para remover tarjas pretas e overscan.
- **Cenas com atalho:** **Jogo**, **Só conversa** (silencia o som do jogo e mantém o microfone) e **Volto já** (cobre a imagem, inclusive na live, e silencia tudo). Botões no topo do preview ou `Alt+1/2/3`.
- **Onde ficam os arquivos:** no app instalado, prints, gravações e clipes do replay vão para **uma única pasta**, `Vídeos\CapiView` do usuário logado (por exemplo `C:\Users\<seu usuário>\Videos\CapiView` no Windows, `~/Videos/CapiView` no Linux). A pasta é criada sozinha e um arquivo nunca sobrescreve outro (se o nome já existir, vira `nome (1).ext`). Dá para trocar a pasta na aba *Gravação* digitando um caminho completo, e o botão **Abrir pasta** abre ela no explorador. Rodando só no navegador (desenvolvimento), continua valendo o download normal.

### Áudio (simplificado)
- **Onde você escuta:** lista de saídas como o próprio Windows as reporta (*Padrão do Windows*, caixas, fones, TV/HDMI, cabos virtuais), com botão **Testar som**. Só muda o que você ouve; a live e a gravação não são afetadas.
- **Som do console:** entrada da placa, volume, mudo, retorno no PC e medidor de nível.
- **Microfone:** dispositivo, volume, mudo, redução de ruído/eco e medidor.
- **Avançado (recolhido por padrão):** sincronia som/imagem (0–250 ms), **Latência zero** e qualidade da gravação em 3 opções (*Compatível* AAC 192, *Padrão* Opus 320, *Sem perdas* FLAC, que exige MKV).

### Tradução de jogos em tempo real (beta)
- Lê o texto em inglês da tela do jogo com o **OCR nativo do Windows**, traduz para português **offline** (modelo do Mozilla Firefox Translations, via Bergamot/WebAssembly) e desenha a tradução numa caixa por cima do texto original.
- Aba **Tradução** no painel do Studio: ligar/desligar (atalho `Alt+T`, editável), região lida (parte de baixo, de cima ou tela toda), frequência, **glossário por jogo** (`original = tradução`, uma regra por linha ou várias separadas por `;`, com botões para **importar** e **exportar** em `.txt` ou `.csv`) **aparência da legenda** (cor do texto, cor e transparência do fundo, tamanho do texto de 70% a 200% e contorno), e opção de mostrar a tradução **também na live** (desligada por padrão: só você vê).
- Só trabalha quando a imagem muda e guarda as frases já traduzidas, para pesar pouco no desempenho. Tudo roda no seu computador.
- Requisitos: app instalado no **Windows** com o idioma de OCR de inglês (se faltar, a aba mostra o comando `Add-WindowsCapability -Online -Name "Language.OCR~~~en-US~0.0.1.0"`).
- Limites: a qualidade depende da fonte do jogo (letras claras em menus e legendas funcionam bem; texto estilizado, pequeno ou sobre cenário falha); a tradução automática pode errar nomes e às vezes usa português de Portugal; só inglês → português por enquanto.

### Transmissão, gravação e galeria
- **Multi-plataforma:** Twitch, YouTube Live, Kick e TikTok LIVE via RTMP/RTMPS, com diagnóstico de servidores, metas de doação, alertas e chat da Twitch.
- **Pipeline direto por GPU:** codificação H.264/AAC no próprio app (WebCodecs) e envio ao FFmpeg em modo `-c copy`, com **bitrate adaptativo** conforme o upload medido.
- **Teste de upload:** mede seu upload (servidor de teste da Cloudflare) e sugere resolução e bitrate que a conexão sustenta.
- **AV1 por hardware (opcional):** com o FFmpeg instalado, o app testa de verdade (codificando um quadro e gravando em FLV) se a sua placa de vídeo tem encoder AV1: NVIDIA RTX série 40 (`av1_nvenc`), Intel Arc (`av1_qsv`) ou AMD Radeon RX 7000 (`av1_amf`). Só o que passar no teste aparece na lista de encoders. O AV1 usa sempre o modo de compatibilidade (o FFmpeg recodifica) e envia por Enhanced RTMP; o YouTube aceita, e nas outras plataformas confirme antes. Nunca vem ligado por padrão.
- **Reconexão automática:** se a rede ou o FFmpeg cair, tenta de novo até 5 vezes (3 s, 6 s, 12 s, 24 s, 30 s); *Parar* cancela.
- **Diagnóstico ao vivo:** o overlay de performance mostra FPS da fonte, FPS e bitrate da live, quadros descartados e fila de envio, com aviso do que está limitando. O resumo da sessão vai para o log exportável.
- **Sobreposições editáveis** com variáveis (`{{fps}}`, `{{res}}`, `{{cpu}}`, `{{ram}}`, `{{meta}}`, `{{ultimo_alerta}}`, `{{tempo}}`).
- **Gravação local** em MKV ou MP4, **Replay Instantâneo** (buffer circular) e **screenshots PNG**.
- **Galeria integrada:** revise, renomeie, apare e exporte gravações, clipes e capturas. No app instalado, ela carrega ao abrir tudo o que já está salvo em `Vídeos\CapiView` (fotos `.png`/`.jpg`/`.webp` e vídeos `.mp4`/`.mkv`/`.webm`/`.mov`). **Remover** só tira o item da Galeria e o arquivo continua na pasta. **Renomear** muda o nome do arquivo de verdade.
- **Backup de configurações:** exporta e importa seus ajustes (configurações antigas são convertidas automaticamente).

---

## O que cada recurso faz de verdade

Para evitar nomes que prometem mais do que entregam:

| Recurso | O que realmente faz | Limite |
| :--- | :--- | :--- |
| **Frame Gen: Movimento compensado** | Estima o movimento de blocos 16×16 entre dois quadros reais e desenha o quadro intermediário na GPU (WebGL2). Cai na mistura simples onde a estimativa falha. | Adiciona 1 quadro da fonte de latência. Movimentos muito rápidos melhoram pouco; pode haver artefatos em bordas. Se a fonte já entrega ≥ 95% do alvo, não gera nada. |
| **Frame Gen: Mistura simples** | Sobrepõe dois quadros reais (fantasma em movimento). | Mais leve, qualidade menor. |
| **Nitidez** | Kernel de realce 3×3 real. | Desligado durante a live no modo de baixa latência. |
| **Suavizar bordas** | Desfoque gaussiano leve + realce. | **Não é FXAA**: suaviza de forma simples. |
| **Cores amplas (HDR)** | Coloca o preview no espaço de cor Display-P3 quando o monitor reporta HDR. | **Não captura nem transmite HDR**: live e gravação são SDR (H.264 8 bits). A tela avisa isso. |
| **Latência zero** | Pula o atraso de sincronia, o limitador e os filtros de voz do navegador na captura. | O app não exibe milissegundos estimados; o atraso real depende do driver da placa e do navegador e não é medido. |
| **CPU/RAM no overlay** | No app instalado, lê CPU e RAM reais do sistema por um comando nativo (no Windows, a CPU vem de `GetSystemTimes`). | Se a leitura nativa falhar, o overlay mostra "—" em vez de inventar um número, e a estimativa do navegador nunca dispara o alerta "Sobrecarregado". A CPU aparece só na segunda leitura (cerca de 2 s depois de abrir). |
| **FPS no overlay** | "fonte N fps" é a taxa de quadros novos que chega da placa; "tela N fps" é a taxa em que o app redesenha o preview (limitada pelo monitor). | Sem sinal o app mostra "sem sinal", e não um FPS. |
| **Encoder (NVENC/QSV/AMF/AV1)** | Vale no modo de compatibilidade (FFmpeg) ou ao escolher CPU x264. O AV1 só aparece se o teste de hardware passar. | No pipeline direto, o navegador escolhe o codificador de GPU; a tela explica isso abaixo da lista. |
| **Tradução de jogos** | OCR do Windows + tradução offline inglês→português, caixa sobreposta e glossário. | Beta, sem validação com a placa e jogos reais ainda. Depende da qualidade do OCR; só inglês. |

---

## Capturas de Tela

> As capturas abaixo são do app durante o desenvolvimento e podem mostrar detalhes que mudaram (por exemplo, a tela de áudio foi simplificada).

### Estúdio de Captura e painel Frame Gen
<p align="center">
  <img src="docs/images/studio-framegen.png" alt="Estúdio de captura USB e Frame Gen do CapiView" width="100%" />
</p>

### Modo Streamer e Galeria

<table>
  <tr>
    <td width="50%" align="center">
      <strong>Modo Streamer (Twitch, YouTube, Kick &amp; TikTok)</strong><br /><br />
      <img src="docs/images/streamer-mode.png" alt="Modo Streamer do CapiView" width="100%" />
    </td>
    <td width="50%" align="center">
      <strong>Galeria de clipes &amp; screenshots</strong><br /><br />
      <img src="docs/images/gallery-view.png" alt="Galeria do CapiView" width="100%" />
    </td>
  </tr>
</table>

---

## Atalhos de Teclado

Todos são personalizáveis no painel do Studio (com detecção de conflitos e botão de redefinição). `F1` ou `?` abre a lista completa. Padrões:

| Ação | Atalho |
| :--- | :---: |
| Iniciar / parar gravação | `F9` |
| Salvar clipe do replay | `F10` |
| Tela cheia | `F11` |
| Screenshot (PNG) | `Alt + S` |
| Conectar / desconectar placa | `Alt + V` |
| Forçar reconexão da placa | `Alt + Shift + R` |
| Iniciar / parar transmissão | `Alt + L` |
| Silenciar som do jogo | `Alt + M` |
| Silenciar microfone | `Alt + Shift + M` |
| Latência zero | `Alt + Z` |
| Frame Gen liga/desliga | `Alt + G` |
| Replay instantâneo liga/desliga | `Alt + Shift + C` |
| Ajustar / preencher a tela | `Alt + A` |
| Mostrar / ocultar sobreposições | `Alt + O` |
| Mostrar / ocultar painel lateral | `Alt + B` |
| Cena **Jogo** / **Só conversa** / **Volto já** | `Alt + 1` / `Alt + 2` / `Alt + 3` |

Há também os perfis de atalhos *NVIDIA ShadowPlay* e *Teclas F2–F11 (1 mão)*.

---

## Stack Tecnológica

| Camada | Tecnologias |
| :--- | :--- |
| **Interface** | React 19, TypeScript, Tailwind CSS v4, Lucide Icons |
| **Vídeo e áudio** | Canvas 2D, WebGL2 (interpolação de quadros), MediaDevices (UVC/UAC), Web Audio API, WebCodecs (H.264/AAC), MediaRecorder |
| **Backend nativo** | Tauri 2 (Rust): captura, ponte WebSocket → TCP → FFmpeg, comandos IPC |
| **Streaming** | FFmpeg (RTMP/RTMPS), muxer FLV próprio, bitrate adaptativo |
| **Servidor de desenvolvimento** | Node.js, Express, `ws` (apenas no modo `npm run dev`) |
| **Qualidade** | `tsc --noEmit`, Node Test Runner, `cargo test` e `clippy`, CI no GitHub Actions |

---

## Como Executar Localmente

### Pré-requisitos
- **Node.js** 20+
- **FFmpeg** no `PATH` (para transmitir em modo de desenvolvimento)
- *(Opcional, para o app desktop)* **Rust + Cargo**. No Linux, instale também `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libasound2-dev`, `libssl-dev`, `libxdo-dev` e `patchelf`.

### Instalar e rodar
```bash
git clone https://github.com/xGBr/gbstream.git
cd gbstream
npm install
npm run dev        # http://localhost:3000
```

### Scripts
```bash
npm run dev        # Servidor Express + Vite na porta 3000
npm run build      # Bundle de produção em /dist
npm run lint       # Checagem de tipos (tsc --noEmit)
npm test           # Testes unitários (node:test via tsx)
npm run preview    # Pré-visualiza o build
```

### App desktop (Tauri)
```bash
npx @tauri-apps/cli dev     # modo desenvolvimento nativo
npx @tauri-apps/cli build   # instalador da sua plataforma
(cd src-tauri && cargo test && cargo clippy -- -D warnings)
```

---

## Como os Releases são Gerados

- **CI** (`.github/workflows/ci.yml`): em PRs e branches, roda tipos, testes, build do front-end, `clippy` e `cargo test`.
- **Release** (`.github/workflows/release.yml`): em cada push na `main` (e em tags `v*`), compila as 4 plataformas em paralelo, **só se `tsc` e os testes passarem**, e publica tudo em uma Release com a tag `v<versão>-build.<número>`. Se um alvo secundário (Linux ou Windows x86) falhar, o Windows x64 ainda é publicado.
- **Versões:** cada build recebe a versão `0.1.<número do run>` (ex.: `0.1.41`), sempre crescente, e é isso que o atualizador compara.
- **Assinatura do auto-update:** exige os secrets `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` no repositório (*Settings → Secrets and variables → Actions*). Com eles, o workflow assina os instaladores e publica o `latest.json` na Release. Sem eles, o release sai normalmente, só que sem auto-update. A chave pública fica em `src-tauri/tauri.conf.json`; **guarde a chave privada e a senha**, porque sem elas não dá para publicar atualizações que os apps já instalados aceitem.
- Disparo manual (*Run workflow*) com a opção **publicar** desmarcada compila tudo sem criar Release, útil para testar.

---

## Estrutura do Projeto

```text
gbstream/
├── .github/workflows/        # ci.yml e release.yml (Windows x64/x86, Linux x64/ARM64)
├── docs/images/              # Capturas e arte do README
├── public/assets/            # Mascote e recursos estáticos
├── src/
│   ├── components/
│   │   ├── PreviewCanvas.tsx            # Palco: vídeo, áudio, facecam, replay, cenas e overlay de diagnóstico
│   │   ├── StudioInspectorSidebar.tsx   # Painel do Studio: qualidade, Frame Gen, cor, tela
│   │   ├── AudioSettingsView.tsx        # Tela de som simplificada (saída, console, microfone, avançado)
│   │   ├── StreamerModeView.tsx         # Central de live: encoder, upload, metas e alertas
│   │   ├── StreamBroadcastSection.tsx   # Plataformas, chaves e diagnóstico de servidores
│   │   ├── OverlaysView.tsx · RecordingView.tsx · MediaGalleryView.tsx · ...
│   ├── hooks/useSystemPerformance.ts    # FPS de render e CPU/RAM (ver tabela de limites)
│   ├── types/studio.ts                  # Tipos da aplicação
│   └── utils/
│       ├── frameInterpolator.ts         # Interpolação com compensação de movimento (WebGL2)
│       ├── frameGenRenderer.ts          # Decide quando gerar quadros e desenha o resultado
│       ├── liveEncoder.ts · flvMuxer.ts · adaptiveBitrate.ts · liveAudioMix.ts   # Pipeline direto H.264/AAC
│       ├── liveDiagnostics.ts           # Saúde da live, resumo da sessão e backoff de reconexão
│       ├── uploadTest.ts                # Teste de upload e recomendação de bitrate
│       ├── simpleAudio.ts               # Lista de saídas do Windows e qualidade de áudio simples
│       ├── updateCheck.ts               # Aviso de nova versão (GitHub Releases)
│       ├── studioLogic.ts · defaultState.ts · settingsBackup.ts · streamDiagnostics.ts
│       └── *.test.ts                    # Testes unitários
├── src-tauri/                # Rust: captura, stream/* (FFmpeg, ponte, diagnóstico) e comandos IPC
├── server.ts                 # Servidor Express do modo de desenvolvimento
└── package.json
```

---

<div align="center">
  Feito para quem captura, grava e faz live sem complicação. 🦫🎮
</div>
