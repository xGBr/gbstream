use anyhow::{bail, Result};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;
use tokio::task::JoinHandle;
use tokio::time::timeout;
use tokio_tungstenite::{accept_async, tungstenite::Message};

use crate::overlays::TextOverlay;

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

#[allow(dead_code)]
#[derive(Debug, Clone, Deserialize)]
pub struct PlatformTarget {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub rtmp_url: String,
    pub stream_key: String,
}

#[allow(dead_code)]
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

fn default_has_audio() -> bool {
    true
}

#[allow(dead_code)]
#[derive(Debug, Clone, Deserialize)]
pub struct BroadcastConfig {
    #[serde(default)]
    pub video_device_name: String,
    #[serde(default)]
    pub audio_device_name: String,
    #[serde(default)]
    pub mic_device_name: Option<String>,
    #[serde(default)]
    pub audio_delay_ms: i32,
    #[serde(default = "default_has_audio", alias = "hasAudio")]
    pub has_audio: bool,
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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ingest_ws_url: Option<String>,
}

pub struct StreamManager {
    child: Arc<Mutex<Option<Child>>>,
    ws_task: Option<JoinHandle<()>>,
    stop_flag: Arc<AtomicBool>,
    active_targets: usize,
    encoder: String,
}

/// Localiza automaticamente o binário do FFmpeg:
/// 1) Embutido ao lado do executável (`resources/ffmpeg.exe` ou `ffmpeg.exe`)
/// 2) Instalações comuns no Windows (WinGet, Chocolatey, Scoop, C:\ffmpeg)
/// 3) Fallback para `ffmpeg` no PATH do sistema
fn resolve_ffmpeg_binary() -> PathBuf {
    let mut candidates: Vec<PathBuf> = Vec::new();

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
            let local_base = PathBuf::from(&local_app_data);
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
            candidates.push(PathBuf::from(&user_profile).join("scoop\\shims\\ffmpeg.exe"));
        }
        candidates.push(PathBuf::from("C:\\ffmpeg\\bin\\ffmpeg.exe"));
        candidates.push(PathBuf::from("C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe"));
        candidates.push(PathBuf::from(
            "C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe",
        ));
    }

    #[cfg(not(target_os = "windows"))]
    {
        candidates.push(PathBuf::from("/opt/homebrew/bin/ffmpeg"));
        candidates.push(PathBuf::from("/usr/local/bin/ffmpeg"));
        candidates.push(PathBuf::from("/usr/bin/ffmpeg"));
    }

    for path in candidates {
        if path.is_file() {
            return path;
        }
    }

    PathBuf::from(bin_name)
}

/// Verifica rapidamente se o encoder de hardware selecionado (ex: NVENC, QSV, VideoToolbox)
/// está funcional nesta máquina. Se não estiver disponível, permite fallback automático para `libx264`.
async fn probe_encoder_available(ffmpeg_bin: &Path, encoder: &str) -> Result<bool> {
    let mut cmd = Command::new(ffmpeg_bin);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=64x64:d=0.1",
            "-frames:v",
            "1",
            "-c:v",
            encoder,
            "-f",
            "null",
            "-",
        ]);

    let mut probe_child = match cmd.spawn() {
        Ok(c) => c,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            bail!(
                "FFmpeg não encontrado no computador. Instale rapidamente executando 'winget install Gyan.FFmpeg' no PowerShell ou atualize para o instalador mais recente do CapiView (que já inclui o ffmpeg.exe)."
            );
        }
        Err(err) => {
            bail!("Não foi possível executar o FFmpeg: {}", err);
        }
    };

    match timeout(Duration::from_secs(4), probe_child.wait()).await {
        Ok(Ok(status)) => Ok(status.success()),
        _ => {
            let _ = probe_child.kill().await;
            Ok(false)
        }
    }
}

fn format_rtmp_target_url(rtmp_url: &str, stream_key: &str) -> String {
    let raw = rtmp_url.trim();
    let key = stream_key.trim();
    if let Some((path_part, query_part)) = raw.split_once('?') {
        format!("{}/{}?{}", path_part.trim_end_matches('/'), key, query_part)
    } else {
        format!("{}/{}", raw.trim_end_matches('/'), key)
    }
}

impl StreamManager {
    pub fn new() -> Self {
        Self {
            child: Arc::new(Mutex::new(None)),
            ws_task: None,
            stop_flag: Arc::new(AtomicBool::new(false)),
            active_targets: 0,
            encoder: "h264_nvenc".to_string(),
        }
    }

    /// Inicia o pipeline nativo FFmpeg recebendo a cena composta do CapiView
    /// (placa de captura, compartilhamento de tela, webcam nos 4 cantos, filtros DLSS/cor,
    /// overlays e áudio mixado) via WebSocket loopback (`127.0.0.1`) -> `pipe:0`.
    /// Isso elimina conflitos de acesso exclusivo do DirectShow no Windows e mantém
    /// multistream simultâneo para Twitch, YouTube Live, Kick e TikTok LIVE.
    pub async fn start(
        &mut self,
        config: BroadcastConfig,
        _overlays: Vec<TextOverlay>,
    ) -> Result<StreamStatus> {
        // Limpa processo anterior caso já tenha encerrado inesperadamente
        {
            let mut guard = self.child.lock().await;
            if let Some(existing) = guard.as_mut() {
                match existing.try_wait() {
                    Ok(Some(_)) => {
                        *guard = None;
                        self.active_targets = 0;
                    }
                    Ok(None) => {
                        bail!("Já existe uma transmissão ativa em andamento.");
                    }
                    Err(_) => {
                        *guard = None;
                        self.active_targets = 0;
                    }
                }
            }
        }
        if let Some(old_task) = self.ws_task.take() {
            old_task.abort();
        }

        let enabled_targets: Vec<&PlatformTarget> = config
            .targets
            .iter()
            .filter(|t| t.enabled && !t.stream_key.trim().is_empty())
            .collect();

        if enabled_targets.is_empty() {
            bail!("Ative pelo menos uma plataforma com chave de transmissão válida.");
        }

        let ffmpeg_bin = resolve_ffmpeg_binary();

        let requested_encoder = match config.encoder.trim() {
            "h264_nvenc" | "h264_qsv" | "h264_videotoolbox" | "libx264" => {
                config.encoder.trim().to_string()
            }
            _ => "libx264".to_string(),
        };

        let effective_encoder = if requested_encoder == "libx264" {
            "libx264".to_string()
        } else if probe_encoder_available(&ffmpeg_bin, &requested_encoder).await? {
            requested_encoder
        } else {
            "libx264".to_string()
        };

        let target_urls: Vec<String> = enabled_targets
            .iter()
            .map(|t| format_rtmp_target_url(&t.rtmp_url, &t.stream_key))
            .collect();

        let mut tee_entries: Vec<(bool, String, String)> = target_urls
            .iter()
            .map(|url| {
                (
                    true,
                    "f=flv:flvflags=no_duration_filesize".to_string(),
                    url.clone(),
                )
            })
            .collect();

        let mut has_local_recording = false;
        if let Some(rec) = &config.recording {
            if rec.enabled && !rec.output_dir.trim().is_empty() {
                let full_path = Path::new(rec.output_dir.trim()).join(&rec.filename);
                let path_str = full_path.to_string_lossy().replace('\\', "/");
                let muxer_opts = if rec.format == "mp4" {
                    "f=mp4:movflags=+frag_keyframe+empty_moov"
                } else {
                    "f=matroska"
                };
                tee_entries.push((false, muxer_opts.to_string(), path_str));
                has_local_recording = true;
            }
        }

        // Abre duas portas loopback efêmeras:
        // 1) WebSocket para o WebView2 enviar os blocos WebM compostos
        // 2) TCP puro para o FFmpeg ler via `-f matroska -i tcp://127.0.0.1:<porta>`
        // Isso evita totalmente problemas do pipe:0/stdin no subsistema GUI do Windows.
        let ws_listener = TcpListener::bind("127.0.0.1:0").await?;
        let ws_port = ws_listener.local_addr()?.port();
        let ingest_ws_url = format!("ws://127.0.0.1:{}", ws_port);

        let ingest_listener = TcpListener::bind("127.0.0.1:0").await?;
        let ingest_port = ingest_listener.local_addr()?.port();
        let ingest_tcp_url = format!("tcp://127.0.0.1:{}", ingest_port);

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
            "-fflags",
            "+genpts",
            "-thread_queue_size",
            "1024",
            "-f",
            "matroska",
            "-i",
            &ingest_tcp_url,
        ]);

        // Plataformas como YouTube Live exigem faixa de áudio AAC 48kHz; gera silêncio limpo se o canvas estiver mudo
        let has_audio = config.has_audio;
        let audio_map = if has_audio {
            "0:a:0"
        } else {
            cmd.args(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]);
            "1:a:0"
        };

        let out_w = (config.width.clamp(320, 3840) / 2) * 2;
        let out_h = (config.height.clamp(240, 2160) / 2) * 2;
        let scale_filter = format!(
            "scale={}:{}:force_original_aspect_ratio=decrease,pad={}:{}:(ow-iw)/2:(oh-ih)/2",
            out_w, out_h, out_w, out_h
        );
        cmd.args(["-vf", &scale_filter]);

        if has_audio && config.audio_delay_ms > 0 {
            let delay_ms = config.audio_delay_ms.min(2000);
            cmd.args(["-af", &format!("adelay={}|{}", delay_ms, delay_ms)]);
        }

        let fps = config.fps.clamp(15, 120);
        let bitrate_kbps = config.bitrate_kbps.clamp(1000, 50_000);
        let bitrate = format!("{}k", bitrate_kbps);
        let bufsize = format!("{}k", bitrate_kbps * 2);
        let gop = (fps * 2).to_string();
        let fps_str = fps.to_string();
        let audio_bitrate = format!("{}k", config.audio_bitrate_kbps.clamp(96, 320));

        cmd.args(["-c:v", &effective_encoder]);
        if effective_encoder == "libx264" {
            cmd.args(["-preset", "veryfast", "-tune", "zerolatency"]);
        } else if effective_encoder == "h264_nvenc" {
            cmd.args(["-preset", "p4", "-tune", "ll"]);
        }

        cmd.args([
            "-r",
            &fps_str,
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
            "aac",
            "-b:a",
            &audio_bitrate,
            "-ac",
            "2",
            "-ar",
            "48000",
            "-map",
            "0:v:0",
            "-map",
            audio_map,
        ]);

        if !has_audio {
            cmd.arg("-shortest");
        }

        let single_rtmp_only = enabled_targets.len() == 1 && !has_local_recording;
        if single_rtmp_only {
            cmd.args([
                "-f",
                "flv",
                "-flvflags",
                "no_duration_filesize",
                &target_urls[0],
            ]);
        } else {
            let use_onfail = tee_entries.len() > 1;
            let tee_arg = tee_entries
                .iter()
                .map(|(is_rtmp, opts, dest)| {
                    if *is_rtmp && use_onfail {
                        format!("[{}:onfail=ignore]{}", opts, dest)
                    } else {
                        format!("[{}]{}", opts, dest)
                    }
                })
                .collect::<Vec<_>>()
                .join("|");
            cmd.args(["-flags", "+global_header", "-f", "tee", &tee_arg]);
        }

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

        let last_stderr_lines: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
        if let Some(stderr) = child.stderr.take() {
            let err_store = Arc::clone(&last_stderr_lines);
            tokio::spawn(async move {
                let mut reader = BufReader::new(stderr).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let trimmed = line.trim().to_string();
                    if !trimmed.is_empty() {
                        let mut guard = err_store.lock().await;
                        guard.push(trimmed);
                        if guard.len() > 24 {
                            guard.remove(0);
                        }
                    }
                }
            });
        }

        let stop_flag = Arc::new(AtomicBool::new(false));
        self.stop_flag = Arc::clone(&stop_flag);
        {
            let mut guard = self.child.lock().await;
            *guard = Some(child);
        }

        let child_ref = Arc::clone(&self.child);
        let err_ref = Arc::clone(&last_stderr_lines);

        let ws_task = tokio::spawn(async move {
            let ws_accepted = match timeout(Duration::from_secs(15), ws_listener.accept()).await {
                Ok(Ok((tcp_stream, _addr))) => tcp_stream,
                _ => {
                    let mut guard = child_ref.lock().await;
                    if let Some(mut c) = guard.take() {
                        let _ = c.kill().await;
                    }
                    return;
                }
            };

            let ws_stream = match accept_async(ws_accepted).await {
                Ok(ws) => ws,
                Err(_) => {
                    let mut guard = child_ref.lock().await;
                    if let Some(mut c) = guard.take() {
                        let _ = c.kill().await;
                    }
                    return;
                }
            };

            let (mut ws_tx, mut ws_rx) = ws_stream.split();

            // Aguarda o FFmpeg conectar na porta TCP local de entrada
            let mut ffmpeg_tcp = match timeout(Duration::from_secs(8), ingest_listener.accept()).await
            {
                Ok(Ok((stream, _addr))) => stream,
                _ => {
                    let exit_status = {
                        let mut guard = child_ref.lock().await;
                        if let Some(mut c) = guard.take() {
                            match timeout(Duration::from_secs(1), c.wait()).await {
                                Ok(Ok(status)) => Some(status),
                                _ => {
                                    let _ = c.kill().await;
                                    None
                                }
                            }
                        } else {
                            None
                        }
                    };
                    tokio::time::sleep(Duration::from_millis(120)).await;
                    let detail = {
                        let guard = err_ref.lock().await;
                        let start = guard.len().saturating_sub(5);
                        guard[start..].join(" | ")
                    };
                    let code_str = exit_status
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| "sem conexão TCP local".to_string());
                    let msg = if detail.is_empty() {
                        format!(
                            "FFmpeg encerrou antes de abrir o canal de vídeo ({}).",
                            code_str
                        )
                    } else {
                        format!("FFmpeg encerrou ({}): {}", code_str, detail)
                    };
                    let _ = ws_tx
                        .send(Message::Text(
                            serde_json::json!({ "type": "error", "message": msg })
                                .to_string()
                                .into(),
                        ))
                        .await;
                    let _ = ws_tx.close().await;
                    return;
                }
            };
            let _ = ffmpeg_tcp.set_nodelay(true);

            let _ = ws_tx
                .send(Message::Text(
                    serde_json::json!({ "type": "ready" }).to_string().into(),
                ))
                .await;

            let mut write_failed = false;
            while let Some(msg_result) = ws_rx.next().await {
                if stop_flag.load(Ordering::Relaxed) {
                    break;
                }
                match msg_result {
                    Ok(Message::Binary(data)) => {
                        if !data.is_empty() && ffmpeg_tcp.write_all(data.as_ref()).await.is_err() {
                            write_failed = true;
                            break;
                        }
                    }
                    Ok(Message::Text(text)) => {
                        if text.contains("\"stop\"") {
                            stop_flag.store(true, Ordering::Relaxed);
                            break;
                        }
                    }
                    Ok(Message::Close(_)) => {
                        break;
                    }
                    Ok(_) => {}
                    Err(_) => {
                        break;
                    }
                }
            }

            let _ = ffmpeg_tcp.shutdown().await;
            drop(ffmpeg_tcp);

            let intentional_stop = stop_flag.load(Ordering::Relaxed);
            let exit_status = {
                let mut guard = child_ref.lock().await;
                if let Some(mut c) = guard.take() {
                    if intentional_stop {
                        let _ = timeout(Duration::from_secs(2), c.wait()).await;
                        let _ = c.kill().await;
                        None
                    } else {
                        match timeout(Duration::from_secs(3), c.wait()).await {
                            Ok(Ok(status)) => Some(status),
                            _ => {
                                let _ = c.kill().await;
                                None
                            }
                        }
                    }
                } else {
                    None
                }
            };

            if !intentional_stop {
                tokio::time::sleep(Duration::from_millis(120)).await;
                let detail = {
                    let guard = err_ref.lock().await;
                    let start = guard.len().saturating_sub(5);
                    guard[start..].join(" | ")
                };
                if write_failed || exit_status.map(|s| !s.success()).unwrap_or(false) {
                    let code_str = exit_status
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| "encerrado inesperadamente".to_string());
                    let msg = if detail.is_empty() {
                        format!(
                            "FFmpeg encerrou durante a transmissão ({}). Verifique a chave de transmissão (Stream Key) e a conexão com o servidor RTMP.",
                            code_str
                        )
                    } else {
                        format!("FFmpeg encerrou ({}): {}", code_str, detail)
                    };
                    let _ = ws_tx
                        .send(Message::Text(
                            serde_json::json!({ "type": "error", "message": msg })
                                .to_string()
                                .into(),
                        ))
                        .await;
                } else {
                    let _ = ws_tx
                        .send(Message::Text(
                            serde_json::json!({ "type": "ended" }).to_string().into(),
                        ))
                        .await;
                }
            }

            let _ = ws_tx.close().await;
        });

        self.ws_task = Some(ws_task);
        self.active_targets = enabled_targets.len();
        self.encoder = effective_encoder.clone();

        Ok(StreamStatus {
            active: true,
            active_targets: self.active_targets,
            encoder: effective_encoder,
            ingest_ws_url: Some(ingest_ws_url),
        })
    }

    pub async fn stop(&mut self) -> Result<StreamStatus> {
        self.stop_flag.store(true, Ordering::Relaxed);
        if let Some(handle) = self.ws_task.take() {
            handle.abort();
        }
        {
            let mut guard = self.child.lock().await;
            if let Some(mut child) = guard.take() {
                let _ = child.kill().await;
            }
        }
        self.active_targets = 0;
        Ok(StreamStatus {
            active: false,
            active_targets: 0,
            encoder: self.encoder.clone(),
            ingest_ws_url: None,
        })
    }
}
