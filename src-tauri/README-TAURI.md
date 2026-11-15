# PulseCast Studio — Guia de Compilação e Instalador (Rust + Tauri v2)

## Arquitetura Otimizada para Elgato HD60 S+

1. **Captura UVC + UAC Nativa (`capture.rs`)**:
   - A placa **Elgato HD60 S+** utiliza protocolo USB Video Class (UVC) padrão em USB 3.0, entregando vídeo em `NV12` / `YUY2` 1080p60 sem necessidade de drivers proprietários pesados no Windows 10/11, macOS ou Linux.
   - Áudio capturado em `48 kHz PCM` estéreo com parâmetro de atraso configurável (`audio_delay_ms`) para compensar latência de pass-through HDMI.

2. **Codificação Única + Multi-RTMP (`stream.rs`)**:
   - Ao transmitir para Twitch, YouTube Live e Kick simultaneamente, o backend codifica o vídeo **uma única vez** na GPU (`h264_nvenc`, `h264_videotoolbox` ou `h264_qsv`) e usa o muxer `tee` do FFmpeg para replicar o fluxo sem multiplicar o uso de CPU/GPU.

3. **Como Gerar os Instaladores (.exe / .msi / .dmg / .AppImage)**:
   ```bash
   # Instalar CLI do Tauri v2
   cargo install tauri-cli --version "^2.0"

   # Executar em modo de desenvolvimento
   cargo tauri dev

   # Compilar binário final + instaladores nativos (NSIS .exe e WiX .msi no Windows)
   cargo tauri build
   ```

4. **Saída dos Instaladores**:
   - Windows: `src-tauri/target/release/bundle/nsis/PulseCast Studio_0.1.0_x64-setup.exe` e `.msi`
   - macOS: `src-tauri/target/release/bundle/dmg/PulseCast Studio_0.1.0_aarch64.dmg`
   - Linux: `src-tauri/target/release/bundle/appimage/pulsecast-studio_0.1.0_amd64.AppImage`
