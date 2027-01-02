<div align="center">

<img src="docs/images/capiview-hero.png" alt="CapiView — Capture · Record" width="420" />

# CapiView

**Estúdio para placa de captura USB/HDMI: preview de baixa latência, gravação local, galeria e tradução de jogos.**

*Capture · Record — feito com identidade brasileira.*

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

O **CapiView** é um estúdio para placas de captura USB/HDMI (Elgato, AverMedia, placas UVC e câmeras USB). Serve para quem quer **ver o console com baixa latência**, **gravar e salvar clipes** e rever tudo numa galeria, sem manter vários programas abertos. Quando a placa é identificada, o app **conecta sozinho** e mostra o vídeo.

O app desktop é feito com **Tauri 2** (Rust + WebView). O vídeo é capturado e composto no front-end (React + Canvas) e gravado pelo próprio navegador embutido (MediaRecorder). Não há transmissão ao vivo nem FFmpeg: o app ficou menor e mais leve. As fontes vão dentro do app (abre offline), a janela só aparece depois da primeira imagem pronta (sem flash branco na abertura) e o preview só redesenha quando a placa entrega um quadro novo.

---

## Download

Cada push na `main` gera um release em **[Releases](https://github.com/xGBr/gbstream/releases)** com os instaladores:

| Sistema | Arquivos |
| :--- | :--- |
| **Windows x64** (recomendado) | `.exe` (NSIS) e `.msi` |
| **Windows x86** (32 bits) | `.exe` e `.msi` |
| **Linux x64** | `.deb`, `.rpm` e `.AppImage` |
| **Linux ARM64** | `.deb`, `.rpm` e `.AppImage` |

- **Atualização automática:** o app instalado pelo `.exe` (Windows) ou pelo `.AppImage` (Linux) verifica sozinho se há versão nova, confere a assinatura e instala com o botão **Atualizar agora**. Ele não atualiza durante uma gravação e nunca reinicia sem você clicar. A versão instalada aparece discretamente ao lado do logo (ex.: `v0.1.42`); clicar nela mostra se está atualizado, o horário da última verificação e, se a verificação falhar, o motivo provável, com o botão **Verificar agora**. O app verifica ao abrir e a cada 6 horas, e avisa uma vez "atualizado: v antiga → v nova" depois de uma atualização. Se a instalação falhar, o aviso mostra o motivo provável (sem internet, assinatura inválida…) e o botão **Tentar de novo**. Os pacotes `.msi`, `.deb` e `.rpm` não se atualizam sozinhos: o app só avisa e abre a página de download. A primeira versão com esse recurso precisa ser instalada à mão; as seguintes se atualizam.

---

## Principais Recursos

### Vídeo e captura
- **Captura plug-and-play:** detecção do nome real da placa, formato UVC (`NV12`, `YUY2`, `MJPEG`) e botão **Forçar Reconexão**. Na opção **Automática**, o tamanho e a taxa de quadros são os do próprio sinal da placa (lidos dela e mostrados na barra do topo); o seletor de resolução (`4K`, `1440p`, `1080p`, `720p`) define o tamanho de saída do preview, dos prints e da gravação. O áudio da placa entra sempre sem processamento do navegador (sem eco, ruído ou ganho automático).
- **Avisos na tela:** ao tirar um print a imagem pisca com uma borda iluminada e toca um som de câmera (dá para desligar em *Configurações → Tela*); se a placa parar de enviar imagem (6 s) ou a tela ficar totalmente preta por 45 s, aparece um aviso no topo do vídeo (telas de carregamento e cenas escuras não disparam). Em tela cheia o ponteiro do mouse some depois de 2,5 s parado e volta ao mexer.
- **Diagnóstico:** o botão de prancheta na barra do topo copia versão, placa, sinal, FPS medido e tamanho de saída para você colar num pedido de ajuda.
- **Cor fiel à captura:** o preset *Original* não altera a imagem. Há também *Expansão RGB 16–235 → 0–255*, *Preto Profundo*, *Alto Contraste* e *Vívido*, além de brilho, contraste e saturação manuais.
- **Nitidez e Clareza:** realce 3×3 ajustável (*Nitidez*) e um ajuste de contraste/saturação (*Clareza*).
- **Geração de quadros (Frame Gen):** cria quadros intermediários quando a fonte entrega menos FPS que o alvo (por exemplo 30 → 60). Veja os detalhes e limites [abaixo](#o-que-cada-recurso-faz-de-verdade).
- **Perfis por console/jogo:** troque em 1 clique entre perfis prontos (*Console 4K*, *Portátil 1080p60*, *Retrô 4:3*) ou salve os seus. `Alt+Shift+P` passa para o próximo perfil, e cada perfil pode ser marcado com **Auto** para uma resolução (4K, 1440p, 1080p, 720p ou 480p): quando o sinal da placa muda para ela, o perfil entra sozinho com um aviso discreto na tela.
- **Comparador antes/depois:** no menu *Filtros*, segure o botão (ou a tecla `Alt+O`) para ver o sinal original da placa, ou use a tela dividida (`Alt+D`, original à esquerda e imagem ajustada à direita) para calibrar brilho, contraste e nitidez. Nunca entra nas gravações.
- **Modo retrô** (Configurações → Tela): *escala inteira* amplia o preview só por 2×, 3×, 4×… com pixels nítidos (faixas pretas nas sobras) e *linhas de varredura* sutis, que só aparecem quando cada linha do jogo ganha 2 ou mais pixels na tela (sinais de 480p ou menos). As linhas ficam só no preview, não nas gravações.
- **Facecam (PiP) e recorte:** webcam em qualquer canto, com tamanho, bordas e espelhamento, e corte fino nas 4 bordas para remover tarjas pretas e overscan.
- **Onde ficam os arquivos:** no app instalado, prints e gravações vão para **uma única pasta**, `Vídeos\CapiView` do usuário logado (por exemplo `C:\Users\<seu usuário>\Videos\CapiView` no Windows, `~/Videos/CapiView` no Linux). A pasta é criada sozinha e um arquivo nunca sobrescreve outro (se o nome já existir, vira `nome (1).ext`). Dá para trocar a pasta na aba *Gravação* digitando um caminho completo, e o botão **Abrir pasta** abre ela no explorador. Rodando só no navegador (desenvolvimento), continua valendo o download normal.

### Áudio (simplificado)
- **Onde você escuta:** lista de saídas como o próprio Windows as reporta (*Padrão do Windows*, caixas, fones, TV/HDMI, cabos virtuais), com botão **Testar som**. Só muda o que você ouve; a live e a gravação não são afetadas.
- **Som para ouvir (Modo Noite e equalizador):** em *Configurações → Áudio*. O **Modo Noite** segura explosões e gritos e mantém as vozes audíveis (níveis *Suave*, *Normal* e *Forte*). O **equalizador de 3 bandas** (graves, médios e agudos, ±12 dB) tem predefinições como *Vozes* e *Graves*. Os dois valem **só para o que você ouve**: a gravação sai com o som original da placa. No modo **Latência Zero** o Modo Noite fica desligado (ele atrasa alguns milissegundos); o equalizador continua. As escolhas ficam salvas e entram no backup de configurações.
- **Som do console:** entrada da placa, volume, mudo, retorno no PC e medidor de nível.
- **Microfone:** dispositivo, volume, mudo, redução de ruído/eco e medidor.
- **Avançado (recolhido por padrão):** sincronia som/imagem (0–250 ms), **Latência zero** e qualidade da gravação em 3 opções (*Compatível* AAC 192, *Padrão* Opus 320, *Sem perdas* FLAC, que exige MKV).

### Tradução de jogos em tempo real (beta)
- Lê o texto em inglês da tela do jogo com o **OCR nativo do Windows**, traduz para português **offline** (modelo do Mozilla Firefox Translations, via Bergamot/WebAssembly) e desenha a tradução numa caixa por cima do texto original.
- Aba **Tradução** no painel do Studio: ligar/desligar (atalho `Alt+T`, editável), região lida (parte de baixo, de cima ou tela toda), frequência, **glossário padrão** com ~1.300 regras (menus, itens e nomes de jogos da Nintendo e de outros), instalado junto com o app em `resources/glossario-padrao.csv` (o ícone ⓘ ao lado de "Glossário do jogo" mostra onde ele está; as regras dele não aparecem na caixa e somam-se às suas, que vencem se repetirem um termo), **glossário por jogo** (`original = tradução`, uma regra por linha ou várias separadas por `;`, com botões para **importar** e **exportar** em `.txt` ou `.csv`) **aparência da legenda** (cor do texto, cor e transparência do fundo, tamanho do texto de 70% a 200% e contorno), e opção de mostrar a tradução **também na live** (desligada por padrão: só você vê).
- Também na aba Tradução: **Traduzir a tela agora** (`Alt+Shift+T`, editável) lê a tela inteira uma única vez e deixa a tradução na tela por 20 segundos (aperte de novo para limpar), ideal para menus, inventário e tutoriais, mesmo com a tradução contínua desligada; **áreas fixas** (você desenha até 4 retângulos sobre o preview e só eles são lidos); **glossários por jogo**, que podem ser ligados a um perfil de console/jogo para trocar junto com ele; e o **histórico de traduções**, onde dá para corrigir uma frase e salvá-la no glossário com um clique.
- Só trabalha quando a imagem muda e guarda as frases já traduzidas, para pesar pouco no desempenho. Tudo roda no seu computador.
- Requisitos: app instalado no **Windows** com o idioma de OCR de inglês (se faltar, a aba mostra o comando `Add-WindowsCapability -Online -Name "Language.OCR~~~en-US~0.0.1.0"`).
- Limites: a qualidade depende da fonte do jogo (letras claras em menus e legendas funcionam bem; texto estilizado, pequeno ou sobre cenário falha); a tradução automática pode errar nomes e às vezes usa português de Portugal; só inglês → português por enquanto.

### Gravação e galeria
- **Gravação local** em MKV ou MP4 e **screenshots PNG**.
- **Pausar e marcar:** durante a gravação, **Pausar/Retomar** (`Alt+R`) fecha o intervalo sem criar outro arquivo: o trecho pausado não entra no vídeo nem na duração. **Marcar** (`Alt+K`) anota o segundo exato, mesmo com outro programa na frente (são atalhos globais). Os marcadores ficam salvos ao lado do vídeo (`nome.mkv.marks.json`) e, na Galeria, cada um leva direto àquele ponto, com atalhos para usá-lo como início ou fim do corte.
- **Galeria integrada:** revise, renomeie, apare e exporte gravações, clipes e capturas. No app instalado, ela carrega ao abrir tudo o que já está salvo em `Vídeos\CapiView` (fotos `.png`/`.jpg`/`.webp` e vídeos `.mp4`/`.mkv`/`.webm`/`.mov`). **Remover** só tira o item da Galeria e o arquivo continua na pasta. **Renomear** muda o nome do arquivo de verdade.
- **Organizar a pasta pela Galeria:** *Selecionar* marca vários itens para **Tirar da Galeria** ou **Apagar do disco** (sempre com confirmação na tela; o arquivo **não vai para a lixeira**). O filtro de tamanho (mais de 50 MB, 200 MB, 1 GB) ajuda a achar o que mais ocupa espaço. Em prints PNG, **Salvar como JPG/WebP** cria uma cópia menor e mantém o original.
- **Backup de configurações:** exporta e importa seus ajustes (configurações antigas são convertidas automaticamente).

---

## O que cada recurso faz de verdade

Para evitar nomes que prometem mais do que entregam:

| Recurso | O que realmente faz | Limite |
| :--- | :--- | :--- |
| **Frame Gen: Movimento compensado** | Estima o movimento de blocos 16×16 entre dois quadros reais e desenha o quadro intermediário na GPU (WebGL2). Cai na mistura simples onde a estimativa falha. | Adiciona 1 quadro da fonte de latência. Movimentos muito rápidos melhoram pouco; pode haver artefatos em bordas. Se a fonte já entrega ≥ 95% do alvo, não gera nada. |
| **Frame Gen: Mistura simples** | Sobrepõe dois quadros reais (fantasma em movimento). | Mais leve, qualidade menor. |
| **Nitidez** | Kernel de realce 3×3 real. | Usa o filtro do navegador; em 4K a GPU pode pesar. |
| **Suavizar bordas** | Desfoque gaussiano leve + realce. | **Não é FXAA**: suaviza de forma simples. |
| **Cores amplas (HDR)** | Coloca o preview no espaço de cor Display-P3 quando o monitor reporta HDR. | **Não grava HDR**: a gravação é SDR (H.264 8 bits). A tela avisa isso. |
| **Latência zero** | Pula o atraso de sincronia, o limitador e os filtros de voz do navegador na captura. | O app não exibe milissegundos estimados; o atraso real depende do driver da placa e do navegador e não é medido. |
| **CPU/RAM no overlay** | No app instalado, lê CPU e RAM reais do sistema por um comando nativo (no Windows, a CPU vem de `GetSystemTimes`). | Se a leitura nativa falhar, o overlay mostra "—" em vez de inventar um número, e a estimativa do navegador nunca dispara o alerta "Sobrecarregado". A CPU aparece só na segunda leitura (cerca de 2 s depois de abrir). |
| **FPS no overlay** | "fonte N fps" é a taxa de quadros novos que chega da placa (contada com `requestVideoFrameCallback`, não pelo relógio do vídeo, que no WebView2 acompanha o monitor); "tela N fps" é a taxa em que o app redesenha o preview (limitada pelo monitor). | Sem sinal o app mostra "sem sinal", e não um FPS. |
| **Tradução de jogos** | OCR do Windows + tradução offline inglês→português, caixa sobreposta e glossário. | Beta, validada em jogos de Switch com a HD60 S+. Depende da qualidade do OCR; só inglês. |

---

## Capturas de Tela

> As imagens do Estúdio usam uma câmera de teste (barras de cor) em um computador sem GPU, por isso o rodapé mostra "FPS Limitado". As capturas da Galeria são exemplos gerados para a documentação.

### Captura USB
<p align="center">
  <img src="docs/images/studio-captura.png" alt="Tela de Captura USB do CapiView: placa, volume, gravar, screenshot, Galeria e Filtros" width="100%" />
</p>

### Configurações (Frame Gen, cor, áudio, tela e tradução)
<p align="center">
  <img src="docs/images/configuracoes-traducao.png" alt="Configurações do CapiView com a seção de tradução de jogos" width="100%" />
</p>

### Galeria
<p align="center">
  <img src="docs/images/gallery-view.png" alt="Galeria do CapiView" width="100%" />
</p>

---

## Testando com a sua placa de captura

Os testes automáticos usam uma câmera simulada. Para conferir com a placa de verdade (por exemplo, a Elgato HD60 S+), siga este roteiro de uns 10 minutos:

1. **Conexão:** com o console ligado e o HDMI na placa, abra o CapiView. A placa deve conectar sozinha e o vídeo aparecer.
2. **Sinal:** na barra do topo, confira o tamanho e o FPS. Um console em 1080p60 deve mostrar `1920×1080` e uns `60fps`. Se aparecer o FPS do monitor (por exemplo, 165), é um erro.
3. **Reconexão:** clique em Desconectar, depois em Conectar. Em seguida tire e recoloque o cabo USB: a placa deve voltar sozinha.
4. **Aviso de sem imagem:** puxe o cabo USB da placa ou desligue o console. Se a placa parar de enviar imagem, o aviso aparece em uns 6 segundos. Se a imagem ficar totalmente preta, só avisa depois de 45 segundos, para não confundir com telas de carregamento. Uma tela de carregamento comum ou uma cena escura não deve avisar.
5. **Tela cheia:** entre em tela cheia (botão Tela Cheia ou duplo clique no vídeo) e deixe o mouse parado: depois de uns 2,5 segundos o ponteiro some, e volta assim que você mexer o mouse. Em janela ele nunca some.
6. **Capturas:** tire um print (a imagem deve piscar com uma borda iluminada e tocar um som de câmera, que dá para desligar em Configurações → Tela) e grave 10 segundos. Os arquivos devem aparecer na Galeria e na pasta `Vídeos\CapiView`. Feche e abra o app: a Galeria deve continuar com eles.
7. **Som:** escolha a saída de áudio e confira se o jogo toca sem eco ou corte.
8. **Tradução:** em um jogo com texto em inglês, ligue a tradução e veja se a caixa fica parada com a tela parada.
9. **Se algo falhar:** clique em **Copiar diagnóstico** (ícone de prancheta na barra do topo) e cole o texto na conversa de suporte, junto com o que você viu.

---

## Atalhos de Teclado

Todos são personalizáveis em *Configurações → Atalhos de teclado* (com detecção de conflitos e botão de redefinição). `F1` ou `?` abre a lista completa. Padrões:

| Ação | Atalho |
| :--- | :---: |
| Iniciar / parar gravação | `F9` |
| Tela cheia | `F11` |
| Pausar / retomar gravação | `Alt + R` |
| Marcar momento na gravação | `Alt + K` |
| Screenshot (PNG) | `Alt + S` |
| Conectar / desconectar placa | `Alt + V` |
| Forçar reconexão da placa | `Alt + Shift + R` |
| Silenciar som do jogo | `Alt + M` |
| Silenciar microfone | `Alt + Shift + M` |
| Latência zero | `Alt + Z` |
| Frame Gen liga/desliga | `Alt + G` |
| Ajustar / preencher a tela | `Alt + A` |
| Abrir / fechar Configurações | `Alt + B` |

Há também os perfis de atalhos *NVIDIA ShadowPlay* e *Teclas F2–F11 (1 mão)*.

---

## Stack Tecnológica

| Camada | Tecnologias |
| :--- | :--- |
| **Interface** | React 19, TypeScript, Tailwind CSS v4, Lucide Icons |
| **Vídeo e áudio** | Canvas 2D, WebGL2 (interpolação de quadros), MediaDevices (UVC/UAC), Web Audio API, MediaRecorder |
| **Backend nativo** | Tauri 2 (Rust): captura, mídia no disco, OCR do Windows, métricas e comandos IPC |
| **Servidor de desenvolvimento** | Node.js, Express (apenas no modo `npm run dev`) |
| **Qualidade** | `tsc --noEmit`, Node Test Runner, `cargo test` e `clippy`, CI no GitHub Actions |

---

## Como Executar Localmente

### Pré-requisitos
- **Node.js** 20+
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
npm run test:e2e    # Testes de navegador com câmera simulada (rode `npm run build` antes; `npx playwright install chromium` na primeira vez)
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
├── e2e/                      # Testes de navegador com câmera simulada (Playwright)
├── public/assets/            # Mascote e recursos estáticos
├── src/
│   ├── components/
│   │   ├── PreviewCanvas.tsx            # Palco: vídeo, áudio, conexão automática e avisos de sinal
│   │   ├── TopBar.tsx · StudioToolbar.tsx · StatusBar.tsx   # Abas, barra de ferramentas da captura e rodapé
│   │   ├── StudioPerfOverlay.tsx        # Overlay de desempenho
│   │   ├── SettingsView.tsx · StudioInspectorSidebar.tsx   # Configurações (seções em components/inspector/)
│   │   ├── TranslationPanel.tsx         # Aba de tradução e glossário
│   │   ├── AudioSettingsView.tsx        # Tela de som simplificada (saída, console, microfone, avançado)
│   │   ├── RecordingView.tsx · MediaGalleryView.tsx · ...
│   ├── hooks/                           # Atualizador, tradução, glossário padrão e CPU/RAM
│   ├── types/studio.ts                  # Tipos da aplicação
│   └── utils/
│       ├── frameInterpolator.ts         # Interpolação com compensação de movimento (WebGL2)
│       ├── frameGenRenderer.ts          # Decide quando gerar quadros e desenha o resultado
│       ├── signalHealth.ts · sourceFrames.ts   # Aviso de sem imagem e contagem real de quadros da fonte
│       ├── gameTranslation.ts · bergamotClient.ts   # OCR + tradução offline
│       ├── simpleAudio.ts               # Lista de saídas do Windows e qualidade de áudio simples
│       ├── updateCheck.ts · appUpdate.ts       # Atualização automática e avisos de versão
│       ├── studioLogic.ts · defaultState.ts · settingsBackup.ts
│       └── *.test.ts                    # Testes unitários
├── src-tauri/                # Rust: captura, mídia, OCR, métricas, comandos IPC e glossário padrão (resources/)
├── server.ts                 # Servidor Express do modo de desenvolvimento (métricas)
└── package.json
```

---

<div align="center">
  Feito para quem captura e grava sem complicação. 🦫🎮
</div>
