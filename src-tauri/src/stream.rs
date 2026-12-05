use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use std::process::Stdio;
use std::time::{Duration, Instant};
use tokio::io::AsyncReadExt;
use tokio::net::TcpStream;
use tokio::process::{Child, Command};
use tokio::time::timeout;

use crate::overlays::{build_ffmpeg_drawtext_chain, TextOverlay};

#[derive(Debug, Clone, Deserialize)]
pub struct VerifyTargetInput {
    pub id: String,
    #[serde(alias = "rtmpUrl")]
    pub rtmp_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TargetDiagnostic {
    pub id: String,
    pub reachable: bool,
    pub protocol: String,
    pub host: String,
    pub port: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub latency_ms: Option<u64>,
    pub detail: String,
}

fn parse_rtmp_endpoint(raw_url: &str) -> Option<(String, String, u16)> {
    let trimmed = raw_url.trim();
    let lower = trimmed.to_ascii_lowercase();
    let (protocol, rest) = if lower.starts_with("rtmps://") {
        ("rtmps".to_string(), &trimmed[8..])
    } else if lower.starts_with("rtmp://") {
        ("rtmp".to_string(), &trimmed[7..])
    } else {
        return None;
    };

    let authority = rest.split(&['/', '?', '#'][..]).next().unwrap_or("").trim();
    if authority.is_empty() {
        return None;
    }

    let default_port = if protocol == "rtmps" { 443 } else { 1935 };
    let (host, port) = if let Some((h, p_str)) = authority.rsplit_once(':') {
        if let Ok(parsed_port) = p_str.parse::<u16>() {
            (h.trim().to_string(), parsed_port)
        } else {
            return None;
        }
    } else {
        (authority.to_string(), default_port)
    };

    if host.is_empty() || host.contains(char::is_whitespace) {
        return None;
    }

    Some((protocol, host, port))
}

/// Testa conectividade TCP real para cada servidor RTMP/RTMPS diretamente pelo app Desktop.
pub async fn verify_targets(targets: Vec<VerifyTargetInput>) -> Vec<TargetDiagnostic> {
    let mut results = Vec::with_capacity(targets.len());

    for item in targets {
        let Some((protocol, host, port)) = parse_rtmp_endpoint(&item.rtmp_url) else {
            results.push(TargetDiagnostic {
                id: item.id,
                reachable: false,
                protocol: "invalid".to_string(),
                host: String::new(),
                port: 0,
                latency_ms: None,
                detail: "URL RTMP/RTMPS inválida ou vazia.".to_string(),
            });
            continue;
        };

        let started = Instant::now();
        let addr = format!("{}:{}", host, port);
        match timeout(Duration::from_millis(4500), TcpStream::connect(&addr)).await {
            Ok(Ok(_stream)) => {
                let latency_ms = started.elapsed().as_millis() as u64;
                results.push(TargetDiagnostic {
                    id: item.id,
                    reachable: true,
                    protocol,
                    host: host.clone(),
                    port,
                    latency_ms: Some(latency_ms),
                    detail: format!("Servidor {}:{} acessível ({} ms).", host, port, latency_ms),
                });
            }
            Ok(Err(err)) => {
                results.push(TargetDiagnostic {
                    id: item.id,
                    reachable: false,
                    protocol,
                    host: host.clone(),
                    port,
                    latency_ms: None,
                    detail: format!("Falha ao conectar em {}:{} ({}).", host, port, err),
                });
            }
            Err(_) => {
                results.push(TargetDiagnostic {
                    id: item.id,
                    reachable: false,
                    protocol,
                    host: host.clone(),
                    port,
                    latency_ms: None,
                    detail: format!(
                        "Tempo limite esgotado ao testar {}:{}. Verifique firewall ou servidor.",
                        host, port
                    ),
                });
            }
        }
    }

    results
}

#[derive(Debug, Clone, Deserialize)]
pub struct PlatformTarget {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub rtmp_url: String,
    pub stream_key: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LocalRecordingConfig {
    pub enabled: bool,
    pub output_dir: String,
    pub format: String, // "mp4" | "mkv"
    pub filename: String,
    pub split_audio_tracks: bool,
}

fn default_audio_channels() -> u16 {
    2
}

fn default_audio_sample_rate() -> u32 {
    48_000
}

fn default_audio_codec() -> String {
    "aac".to_string()
}

fn default_audio_bitrate() -> u32 {
    192
}

#[derive(Debug, Clone, Deserialize)]
pub struct BroadcastConfig {
    pub video_device_name: String,
    pub audio_device_name: String,
    pub mic_device_name: Option<String>,
    pub audio_delay_ms: i32,
    #[serde(default = "default_audio_channels")]
    pub audio_channels: u16,
    #[serde(default = "default_audio_sample_rate")]
    pub audio_sample_rate_hz: u32,
    #[serde(default = "default_audio_codec")]
    pub audio_codec: String,
    #[serde(default = "default_audio_bitrate")]
    pub audio_bitrate_kbps: u32,
    pub encoder: String, // "h264_nvenc" | "h264_videotoolbox" | "h264_qsv" | "libx264"
    pub bitrate_kbps: u32,
    pub fps: u32,
    pub width: u32,
    pub height: u32,
    pub targets: Vec<PlatformTarget>,
    pub recording: Option<LocalRecordingConfig>,
}

#[derive(Debug, Clone, Serialize)]
pub struct StreamStatus {
    pub active: bool,
    pub active_targets: usize,
    pub encoder: String,
}

pub struct StreamManager {
    child: Option<Child>,
    active_targets: usize,
    encoder: String,
}

fn is_placeholder_device_name(name: &str) -> bool {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    lower.contains("placa de captura usb/hdmi")
        || lower.contains("interface de áudio digital")
        || lower.contains("interface de audio digital")
        || lower == "padrão do sistema"
        || lower == "default"
}

fn resolve_native_device_names(video_req: &str, audio_req: &str) -> (String, Option<String>) {
    let mut video = video_req.trim().to_string();
    let mut audio = if is_placeholder_device_name(audio_req) {
        None
    } else {
        Some(audio_req.trim().to_string())
    };

    if is_placeholder_device_name(&video) || audio.is_none() {
        if let Ok(inv) = crate::capture::enumerate_devices() {
            if is_placeholder_device_name(&video) {
                if let Some(dev) = inv
                    .video_devices
                    .iter()
                    .find(|d| d.is_elgato_hd60_s_plus)
                    .or_else(|| inv.video_devices.first())
                {
                    video = dev.name.clone();
                }
            }
            if audio.is_none() {
                if let Some(adev) = inv
                    .audio_devices
                    .iter()
                    .find(|d| d.is_elgato_uac)
                    .or_else(|| {
                        inv.audio_devices.iter().find(|d| {
                            let l = d.name.to_ascii_lowercase();
                            l.contains("hdmi")
                                || l.contains("capture")
                                || l.contains("captura")
                                || l.contains("avermedia")
                                || l.contains("usb")
                        })
                    })
                {
                    audio = Some(adev.name.clone());
                }
            }
        }
    }

    (video, audio)
}

/// Localiza automaticamente o binário do FFmpeg:
/// 1) Embutido ao lado do executável (`resources/ffmpeg.exe` ou `ffmpeg.exe`)
/// 2) Instalações comuns no Windows (WinGet, Chocolatey, Scoop, C:\ffmpeg)
/// 3) Fallback para `ffmpeg` no PATH do sistema
fn resolve_ffmpeg_binary() -> std::path::PathBuf {
    let mut candidates: Vec<std::path::PathBuf> = Vec::new();

    #[cfg(target_os = "windows")]
    let bin_name = "ffmpeg.exe";
    #[cfg(not(target_os = "windows"))]
    let bin_name = "ffmpeg";

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidates.push(exe_dir.join("resources").join(bin_name));
            candidates.push(exe_dir.join(bin_name));
            candidates.push(exe_dir.join("bin").join(bin_name));
            #[cfg(target_os = "macos")]
            {
                candidates.push(exe_dir.join("../Resources/resources").join(bin_name));
                candidates.push(exe_dir.join("../Resources").join(bin_name));
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            let local_base = std::path::PathBuf::from(&local_app_data);
            candidates.push(local_base.join("Microsoft\\WinGet\\Links\\ffmpeg.exe"));

            let winget_pkgs = local_base.join("Microsoft\\WinGet\\Packages");
            if let Ok(pkg_entries) = std::fs::read_dir(&winget_pkgs) {
                for pkg in pkg_entries.flatten() {
                    let pkg_name = pkg.file_name().to_string_lossy().to_ascii_lowercase();
                    if pkg_name.contains("ffmpeg") {
                        let p = pkg.path();
                        candidates.push(p.join("bin\\ffmpeg.exe"));
                        if let Ok(sub_entries) = std::fs::read_dir(&p) {
                            for sub in sub_entries.flatten() {
                                candidates.push(sub.path().join("bin\\ffmpeg.exe"));
                            }
                        }
                    }
                }
            }
        }
        if let Ok(user_profile) = std::env::var("USERPROFILE") {
            candidates.push(
                std::path::PathBuf::from(&user_profile).join("scoop\\shims\\ffmpeg.exe"),
            );
        }
        candidates.push(std::path::PathBuf::from("C:\\ffmpeg\\bin\\ffmpeg.exe"));
        candidates.push(std::path::PathBuf::from("C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe"));
        candidates.push(std::path::PathBuf::from("C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe"));
    }

    #[cfg(not(target_os = "windows"))]
    {
        candidates.push(std::path::PathBuf::from("/opt/homebrew/bin/ffmpeg"));
        candidates.push(std::path::PathBuf::from("/usr/local/bin/ffmpeg"));
        candidates.push(std::path::PathBuf::from("/usr/bin/ffmpeg"));
    }

    for path in candidates {
        if path.is_file() {
            return path;
        }
    }

    std::path::PathBuf::from(bin_name)
}

impl StreamManager {
    pub fn new() -> Self {
        Self {
            child: None,
            active_targets: 0,
            encoder: "h264_nvenc".to_string(),
        }
    }

    /// Inicia um único pipeline de codificação por hardware e distribui o fluxo
    /// simultaneamente para múltiplas plataformas via FFmpeg `tee` muxer (zero recodificação extra).
    pub async fn start(
        &mut self,
        config: BroadcastConfig,
        overlays: Vec<TextOverlay>,
    ) -> Result<StreamStatus> {
        // Limpa processo anterior caso já tenha encerrado inesperadamente
        if let Some(existing) = self.child.as_mut() {
            match existing.try_wait() {
                Ok(Some(_)) => {
                    self.child = None;
                    self.active_targets = 0;
                }
                Ok(None) => {
                    bail!("Já existe uma transmissão ativa em andamento.");
                }
                Err(_) => {
                    self.child = None;
                    self.active_targets = 0;
                }
            }
        }

        let enabled_targets: Vec<&PlatformTarget> = config
            .targets
            .iter()
            .filter(|t| t.enabled && !t.stream_key.trim().is_empty())
            .collect();

        if enabled_targets.is_empty() {
            bail!("Ative pelo menos uma plataforma com chave de transmissão válida.");
        }

        let (resolved_video, resolved_audio) =
            resolve_native_device_names(&config.video_device_name, &config.audio_device_name);

        if is_placeholder_device_name(&resolved_video) {
            bail!(
                "Nenhuma placa de captura ou webcam foi detectada pelo sistema. Conecte a placa USB/HDMI na aba Captura USB antes de iniciar a live."
            );
        }

        let mut tee_outputs: Vec<String> = enabled_targets
            .iter()
            .map(|t| {
                let raw = t.rtmp_url.trim();
                let key = t.stream_key.trim();
                let full_url = if let Some((path_part, query_part)) = raw.split_once('?') {
                    format!("{}/{}?{}", path_part.trim_end_matches('/'), key, query_part)
                } else {
                    format!("{}/{}", raw.trim_end_matches('/'), key)
                };
                format!(
                    "[f=flv:flvflags=no_duration_filesize:onfail=ignore]{}",
                    full_url
                )
            })
            .collect();

        // Gravação local simultânea em MP4 fragmentado ou MKV no diretório escolhido
        if let Some(rec) = &config.recording {
            if rec.enabled && !rec.output_dir.trim().is_empty() {
                let full_path = std::path::Path::new(rec.output_dir.trim()).join(&rec.filename);
                let path_str = full_path.to_string_lossy().replace('\\', "/");
                let muxer_opts = if rec.format == "mp4" {
                    "f=mp4:movflags=+frag_keyframe+empty_moov"
                } else {
                    "f=matroska"
                };
                tee_outputs.push(format!("[{}]{}", muxer_opts, path_str));
            }
        }

        let tee_arg = tee_outputs.join("|");
        let vf_filter = build_ffmpeg_drawtext_chain(&overlays, config.width, config.height);
        let ffmpeg_bin = resolve_ffmpeg_binary();

        let mut cmd = Command::new(&ffmpeg_bin);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

        cmd.stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());

        cmd.args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-rtbufsize",
            "128M",
        ]);

        let mut audio_map = "0:a";

        // Captura UVC/DirectShow no Windows (ou AVFoundation/V4L2 em macOS/Linux)
        #[cfg(target_os = "windows")]
        {
            if let Some(audio_name) = &resolved_audio {
                cmd.args([
                    "-f",
                    "dshow",
                    "-video_size",
                    &format!("{}x{}", config.width, config.height),
                    "-framerate",
                    &config.fps.to_string(),
                    "-i",
                    &format!("video={}:audio={}", resolved_video, audio_name),
                ]);
            } else {
                cmd.args([
                    "-f",
                    "dshow",
                    "-video_size",
                    &format!("{}x{}", config.width, config.height),
                    "-framerate",
                    &config.fps.to_string(),
                    "-i",
                    &format!("video={}", resolved_video),
                    "-f",
                    "lavfi",
                    "-i",
                    "anullsrc=channel_layout=stereo:sample_rate=48000",
                ]);
                audio_map = "1:a";
            }
        }

        #[cfg(target_os = "macos")]
        {
            if let Some(audio_name) = &resolved_audio {
                cmd.args([
                    "-f",
                    "avfoundation",
                    "-framerate",
                    &config.fps.to_string(),
                    "-i",
                    &format!("{}:{}", resolved_video, audio_name),
                ]);
            } else {
                cmd.args([
                    "-f",
                    "avfoundation",
                    "-framerate",
                    &config.fps.to_string(),
                    "-i",
                    &format!("{}:none", resolved_video),
                    "-f",
                    "lavfi",
                    "-i",
                    "anullsrc=channel_layout=stereo:sample_rate=48000",
                ]);
                audio_map = "1:a";
            }
        }

        #[cfg(target_os = "linux")]
        {
            let _ = &resolved_audio;
            cmd.args([
                "-f",
                "v4l2",
                "-framerate",
                &config.fps.to_string(),
                "-video_size",
                &format!("{}x{}", config.width, config.height),
                "-i",
                &resolved_video,
                "-f",
                "lavfi",
                "-i",
                "anullsrc=channel_layout=stereo:sample_rate=48000",
            ]);
            audio_map = "1:a";
        }

        if !vf_filter.is_empty() {
            cmd.args(["-vf", &vf_filter]);
        }

        // Compensação de sincronia áudio/vídeo aplicada de forma portátil via filtro adelay
        if config.audio_delay_ms > 0 {
            let delay_ms = config.audio_delay_ms.min(2000);
            cmd.args(["-af", &format!("adelay={}|{}", delay_ms, delay_ms)]);
        }

        let bitrate = format!("{}k", config.bitrate_kbps);
        let bufsize = format!("{}k", config.bitrate_kbps * 2);
        let gop = (config.fps * 2).to_string();
        let has_rtmp_targets = !enabled_targets.is_empty();
        // RTMP/FLV requer AAC estéreo até 48 kHz; gravação local pura libera FLAC/PCM 24-bit/Opus e Surround
        let audio_codec = if has_rtmp_targets {
            "aac"
        } else {
            match config.audio_codec.as_str() {
                "flac" => "flac",
                "pcm_24" => "pcm_s24le",
                "opus" => "libopus",
                _ => "aac",
            }
        };
        let audio_channels = if has_rtmp_targets {
            "2".to_string()
        } else {
            config.audio_channels.clamp(2, 8).to_string()
        };
        let audio_sr = if has_rtmp_targets {
            "48000".to_string()
        } else {
            config.audio_sample_rate_hz.clamp(48_000, 192_000).to_string()
        };
        let audio_bitrate = format!("{}k", config.audio_bitrate_kbps.clamp(128, 320));

        cmd.args(["-c:v", &config.encoder]);

        if config.encoder == "libx264" {
            cmd.args(["-preset", "veryfast", "-tune", "zerolatency"]);
        } else if config.encoder == "h264_nvenc" {
            cmd.args(["-preset", "p4", "-tune", "ll"]);
        }

        cmd.args([
            "-b:v",
            &bitrate,
            "-maxrate",
            &bitrate,
            "-bufsize",
            &bufsize,
            "-g",
            &gop,
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            audio_codec,
            "-ac",
            &audio_channels,
            "-ar",
            &audio_sr,
        ]);

        if audio_codec == "aac" || audio_codec == "libopus" {
            cmd.args(["-b:a", &audio_bitrate]);
        }

        cmd.args([
            "-flags",
            "+global_header",
            "-f",
            "tee",
            "-map",
            "0:v",
            "-map",
            audio_map,
            &tee_arg,
        ]);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
                bail!(
                    "FFmpeg não encontrado no computador. Instale rapidamente executando 'winget install Gyan.FFmpeg' no PowerShell ou atualize para o instalador mais recente do CapiView (que já inclui o ffmpeg.exe)."
                );
            }
            Err(err) => {
                bail!("Não foi possível iniciar o processo FFmpeg: {}", err);
            }
        };

        // Verifica rapidamente se o FFmpeg encerrou imediatamente (ex: encoder indisponível, dispositivo ocupado ou chave recusada)
        tokio::time::sleep(Duration::from_millis(450)).await;
        if let Ok(Some(status)) = child.try_wait() {
            let mut err_buf = String::new();
            if let Some(mut stderr) = child.stderr.take() {
                let _ = timeout(Duration::from_millis(400), stderr.read_to_string(&mut err_buf)).await;
            }
            let detail = err_buf
                .lines()
                .rev()
                .find(|line| !line.trim().is_empty())
                .unwrap_or("verifique se o FFmpeg, o encoder de vídeo e a placa de captura estão disponíveis")
                .trim();
            bail!("FFmpeg encerrou ao iniciar ({}): {}", status, detail);
        }

        // Drena stderr em background para evitar travamento do pipe em lives longas
        if let Some(mut stderr) = child.stderr.take() {
            tokio::spawn(async move {
                let mut sink = [0u8; 1024];
                while let Ok(n) = stderr.read(&mut sink).await {
                    if n == 0 {
                        break;
                    }
                }
            });
        }

        self.child = Some(child);
        self.active_targets = enabled_targets.len();
        self.encoder = config.encoder;

        Ok(StreamStatus {
            active: true,
            active_targets: self.active_targets,
            encoder: self.encoder.clone(),
        })
    }

    pub async fn stop(&mut self) -> Result<StreamStatus> {
        if let Some(mut child) = self.child.take() {
            let _ = child.kill().await;
        }
        self.active_targets = 0;
        Ok(StreamStatus {
            active: false,
            active_targets: 0,
            encoder: self.encoder.clone(),
        })
    }
}
