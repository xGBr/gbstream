use anyhow::{bail, Result};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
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
    /// "flv": a interface já envia H.264 + AAC (GPU via WebCodecs) e o FFmpeg só repassa.
    /// Qualquer outro valor: WebM composto que o FFmpeg precisa recodificar.
    #[serde(default)]
    pub ingest_format: String,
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
    diag_log: Arc<Mutex<Vec<String>>>,
    total_chunks: Arc<AtomicU64>,
    total_bytes: Arc<AtomicU64>,
}

fn tail_chars(s: &str, count: usize) -> String {
    let chars: Vec<char> = s.chars().collect();
    let start = chars.len().saturating_sub(count);
    chars[start..].iter().collect()
}

fn sanitize_rtmp_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some((base, _query)) = trimmed.split_once('?') {
        if let Some((prefix, last)) = base.rsplit_once('/') {
            let suffix = tail_chars(last, 4);
            return format!("{}/****{}?[REDACTED]", prefix, suffix);
        }
    }
    if let Some((prefix, last)) = trimmed.rsplit_once('/') {
        let suffix = tail_chars(last, 4);
        return format!("{}/****{}", prefix, suffix);
    }
    "***REDACTED***".to_string()
}

fn sanitize_for_log(text: &str, secrets: &[String]) -> String {
    let mut out = text.to_string();
    for secret in secrets {
        let s = secret.trim();
        if s.chars().count() >= 4 {
            let tail = tail_chars(s, 4);
            out = out.replace(s, &format!("****{}", tail));
        }
    }
    out
}

async fn append_diag(log_ref: &Arc<Mutex<Vec<String>>>, line: String) {
    let mut guard = log_ref.lock().await;
    guard.push(line);
    if guard.len() > 300 {
        let excess = guard.len() - 300;
        guard.drain(0..excess);
    }
}

async fn probe_ffmpeg_version(ffmpeg_bin: &Path) -> String {
    let mut cmd = Command::new(ffmpeg_bin);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000);

    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .arg("-version");

    let Ok(output) = timeout(Duration::from_secs(2), cmd.output()).await else {
        return "desconhecida (timeout)".to_string();
    };
    match output {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            stdout
                .lines()
                .next()
                .map(|l| l.trim().to_string())
                .filter(|l| !l.is_empty())
                .unwrap_or_else(|| "desconhecida".to_string())
        }
        Err(err) => format!("erro ao consultar versão: {}", err),
    }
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

/// Verifica rapidamente se o encoder de hardware selecionado (ex: NVENC, QSV, AMF, VideoToolbox)
/// está funcional nesta máquina. Usa 320x240 (acima do mínimo de hardware da NVIDIA NVENC: 145x49 / 256x256)
/// e testa exatamente as flags escolhidas para evitar falhas silenciosas.
async fn probe_encoder_available(
    ffmpeg_bin: &Path,
    encoder: &str,
    extra_args: &[&str],
) -> Result<(bool, String)> {
    let mut cmd = Command::new(ffmpeg_bin);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

    let mut args: Vec<&str> = vec![
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=320x240:d=0.1",
        "-frames:v",
        "1",
        "-pix_fmt",
        "yuv420p",
        "-c:v",
        encoder,
    ];
    args.extend_from_slice(extra_args);
    args.extend_from_slice(&["-f", "null", "-"]);

    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .args(&args);

    let output_fut = cmd.output();
    match timeout(Duration::from_secs(5), output_fut).await {
        Ok(Ok(out)) => {
            let err_txt = String::from_utf8_lossy(&out.stderr).trim().to_string();
            Ok((out.status.success(), err_txt))
        }
        Ok(Err(err)) if err.kind() == std::io::ErrorKind::NotFound => {
            bail!(
                "FFmpeg não encontrado no computador. Instale rapidamente executando 'winget install Gyan.FFmpeg' no PowerShell ou atualize para o instalador mais recente do CapiView (que já inclui o ffmpeg.exe)."
            );
        }
        Ok(Err(err)) => {
            bail!("Não foi possível executar o FFmpeg: {}", err);
        }
        Err(_) => Ok((false, "timeout ao testar encoder de hardware".to_string())),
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
            diag_log: Arc::new(Mutex::new(Vec::new())),
            total_chunks: Arc::new(AtomicU64::new(0)),
            total_bytes: Arc::new(AtomicU64::new(0)),
        }
    }

    pub async fn get_diagnostics_log(&self) -> String {
        let guard = self.diag_log.lock().await;
        if guard.is_empty() {
            "Nenhum log nativo registrado nesta sessão ainda.".to_string()
        } else {
            guard.join("\n")
        }
    }

    /// Inicia o pipeline nativo FFmpeg recebendo a cena composta do CapiView
    /// (placa de captura, compartilhamento de tela, webcam nos 4 cantos, filtros DLSS/cor,
    /// overlays e áudio mixado) via WebSocket loopback (`127.0.0.1`) -> TCP local (`matroska`).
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

        let secrets: Vec<String> = enabled_targets
            .iter()
            .map(|t| t.stream_key.trim().to_string())
            .collect();

        {
            let mut guard = self.diag_log.lock().await;
            guard.clear();
        }

        let ffmpeg_bin = resolve_ffmpeg_binary();
        let ffmpeg_ver = probe_ffmpeg_version(&ffmpeg_bin).await;
        append_diag(
            &self.diag_log,
            format!("[init] FFmpeg binário: {}", ffmpeg_bin.display()),
        )
        .await;
        append_diag(&self.diag_log, format!("[init] Versão: {}", ffmpeg_ver)).await;

        let passthrough = config.ingest_format == "flv";
        let requested_encoder = match config.encoder.trim() {
            // No repasse direto não há recodificação, então não há encoder para testar
            _ if passthrough => "copy".to_string(),
            "h264_nvenc" | "h264_qsv" | "h264_amf" | "h264_videotoolbox" | "libx264" => {
                config.encoder.trim().to_string()
            }
            _ => "libx264".to_string(),
        };

        let mut effective_encoder = "libx264".to_string();
        let mut encoder_extra_args: Vec<&'static str> = vec![
            "-preset",
            "veryfast",
            "-tune",
            "zerolatency",
            "-profile:v",
            "high",
            "-x264-params",
            "nal-hrd=cbr:force-cfr=1",
        ];

        if requested_encoder == "h264_nvenc" {
            let nvenc_ll: &[&'static str] = &[
                "-preset",
                "p4",
                "-tune",
                "ll",
                "-rc",
                "cbr",
                "-zerolatency",
                "1",
                "-bf",
                "0",
                "-profile:v",
                "high",
            ];
            let (ok_ll, err_ll) =
                probe_encoder_available(&ffmpeg_bin, "h264_nvenc", nvenc_ll).await?;
            if ok_ll {
                effective_encoder = "h264_nvenc".to_string();
                encoder_extra_args = nvenc_ll.to_vec();
                append_diag(
                    &self.diag_log,
                    "[init] NVIDIA NVENC (p4 · low-latency CBR) validado com sucesso.".to_string(),
                )
                .await;
            } else {
                let nvenc_compat: &[&'static str] =
                    &["-preset", "fast", "-rc", "cbr", "-profile:v", "high"];
                let (ok_compat, err_compat) =
                    probe_encoder_available(&ffmpeg_bin, "h264_nvenc", nvenc_compat).await?;
                if ok_compat {
                    effective_encoder = "h264_nvenc".to_string();
                    encoder_extra_args = nvenc_compat.to_vec();
                    append_diag(
                        &self.diag_log,
                        "[init] NVIDIA NVENC (modo compatibilidade CBR) validado.".to_string(),
                    )
                    .await;
                } else {
                    append_diag(
                        &self.diag_log,
                        format!(
                            "[init] NVIDIA NVENC indisponível (ll='{}', compat='{}'); usando fallback CPU 'libx264'.",
                            err_ll, err_compat
                        ),
                    )
                    .await;
                }
            }
        } else if requested_encoder == "h264_qsv" {
            let qsv_args: &[&'static str] =
                &["-preset", "veryfast", "-look_ahead", "0", "-profile:v", "high"];
            let (ok, err_qsv) = probe_encoder_available(&ffmpeg_bin, "h264_qsv", qsv_args).await?;
            if ok {
                effective_encoder = "h264_qsv".to_string();
                encoder_extra_args = qsv_args.to_vec();
                append_diag(&self.diag_log, "[init] Intel QuickSync (QSV) validado.".to_string())
                    .await;
            } else {
                append_diag(
                    &self.diag_log,
                    format!(
                        "[init] Intel QSV indisponível ('{}'); usando fallback CPU 'libx264'.",
                        err_qsv
                    ),
                )
                .await;
            }
        } else if requested_encoder == "h264_amf" {
            let amf_args: &[&'static str] =
                &["-usage", "ultralowlatency", "-rc", "cbr", "-profile:v", "high"];
            let (ok, err_amf) = probe_encoder_available(&ffmpeg_bin, "h264_amf", amf_args).await?;
            if ok {
                effective_encoder = "h264_amf".to_string();
                encoder_extra_args = amf_args.to_vec();
                append_diag(&self.diag_log, "[init] AMD Radeon AMF validado.".to_string()).await;
            } else {
                append_diag(
                    &self.diag_log,
                    format!(
                        "[init] AMD AMF indisponível ('{}'); usando fallback CPU 'libx264'.",
                        err_amf
                    ),
                )
                .await;
            }
        } else if requested_encoder == "h264_videotoolbox" {
            let vt_args: &[&'static str] = &["-realtime", "true", "-profile:v", "high"];
            let (ok, err_vt) =
                probe_encoder_available(&ffmpeg_bin, "h264_videotoolbox", vt_args).await?;
            if ok {
                effective_encoder = "h264_videotoolbox".to_string();
                encoder_extra_args = vt_args.to_vec();
                append_diag(
                    &self.diag_log,
                    "[init] Apple VideoToolbox validado.".to_string(),
                )
                .await;
            } else {
                append_diag(
                    &self.diag_log,
                    format!(
                        "[init] VideoToolbox indisponível ('{}'); usando fallback CPU 'libx264'.",
                        err_vt
                    ),
                )
                .await;
            }
        }

        if passthrough {
            effective_encoder = "webcodecs-gpu".to_string();
            append_diag(
                &self.diag_log,
                "[init] Repasse direto: H.264/AAC codificados no WebView2, FFmpeg sem recodificar.".to_string(),
            )
            .await;
        }

        let target_urls: Vec<String> = enabled_targets
            .iter()
            .map(|t| format_rtmp_target_url(&t.rtmp_url, &t.stream_key))
            .collect();

        let sanitized_targets: Vec<String> = enabled_targets
            .iter()
            .zip(target_urls.iter())
            .map(|(t, url)| format!("{} ({})", t.name, sanitize_rtmp_url(url)))
            .collect();
        append_diag(
            &self.diag_log,
            format!(
                "[init] Destinos ({}): {}",
                enabled_targets.len(),
                sanitized_targets.join(", ")
            ),
        )
        .await;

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

        let mut ffmpeg_args: Vec<String> = vec![
            "-hide_banner".to_string(),
            "-loglevel".to_string(),
            "warning".to_string(),
            "-progress".to_string(),
            "pipe:1".to_string(),
        ];
        if passthrough {
            ffmpeg_args.extend(
                ["-analyzeduration", "1000000", "-probesize", "2000000", "-f", "flv", "-i"]
                    .map(String::from),
            );
        } else {
            ffmpeg_args.extend(["-fflags", "+discardcorrupt", "-f", "matroska", "-i"].map(String::from));
        }
        ffmpeg_args.push(ingest_tcp_url.clone());

        let out_w = (config.width.clamp(320, 3840) / 2) * 2;
        let out_h = (config.height.clamp(240, 2160) / 2) * 2;
        let fps = config.fps.clamp(15, 120);
        let bitrate_kbps = config.bitrate_kbps.clamp(1000, 50_000);
        let has_audio = passthrough || config.has_audio;

        if passthrough {
            ffmpeg_args.extend(
                ["-map", "0:v:0", "-map", "0:a:0", "-c", "copy", "-max_muxing_queue_size", "1024"]
                    .map(String::from),
            );
        } else {
            // Plataformas como YouTube Live exigem faixa de áudio AAC 48kHz; gera silêncio em tempo real (-re) se o canvas estiver mudo
            let audio_map = if has_audio {
                "0:a:0"
            } else {
                ffmpeg_args.extend([
                    "-re".to_string(),
                    "-f".to_string(),
                    "lavfi".to_string(),
                    "-i".to_string(),
                    "anullsrc=r=48000:cl=stereo".to_string(),
                ]);
                "1:a:0"
            };

            let scale_filter = format!(
                "scale={}:{}:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad={}:{}:(ow-iw)/2:(oh-ih)/2,format=yuv420p",
                out_w, out_h, out_w, out_h
            );
            ffmpeg_args.extend(["-vf".to_string(), scale_filter]);

            if has_audio && config.audio_delay_ms > 0 {
                let delay_ms = config.audio_delay_ms.min(2000);
                ffmpeg_args.extend([
                    "-af".to_string(),
                    format!("adelay={}|{}", delay_ms, delay_ms),
                ]);
            }

            let bitrate = format!("{}k", bitrate_kbps);
            // Buffer 1x bitrate mantém CBR rígido sem picos de banda (recomendado pela Twitch)
            let bufsize = format!("{}k", bitrate_kbps);
            let gop = (fps * 2).to_string();
            let fps_str = fps.to_string();
            let audio_bitrate = format!("{}k", config.audio_bitrate_kbps.clamp(96, 320));

            ffmpeg_args.extend(["-c:v".to_string(), effective_encoder.clone()]);
            for extra in encoder_extra_args {
                ffmpeg_args.push(extra.to_string());
            }

            ffmpeg_args.extend([
                "-r".to_string(),
                fps_str,
                "-b:v".to_string(),
                bitrate.clone(),
                "-maxrate".to_string(),
                bitrate,
                "-bufsize".to_string(),
                bufsize,
                "-g".to_string(),
                gop,
                "-pix_fmt".to_string(),
                "yuv420p".to_string(),
                "-c:a".to_string(),
                "aac".to_string(),
                "-b:a".to_string(),
                audio_bitrate,
                "-ac".to_string(),
                "2".to_string(),
                "-ar".to_string(),
                "48000".to_string(),
                "-map".to_string(),
                "0:v:0".to_string(),
                "-map".to_string(),
                audio_map.to_string(),
                "-max_muxing_queue_size".to_string(),
                "1024".to_string(),
            ]);

            if !has_audio {
                ffmpeg_args.push("-shortest".to_string());
            }
        }

        let single_rtmp_only = enabled_targets.len() == 1 && !has_local_recording;
        if single_rtmp_only {
            ffmpeg_args.extend([
                "-f".to_string(),
                "flv".to_string(),
                "-flvflags".to_string(),
                "no_duration_filesize".to_string(),
                target_urls[0].clone(),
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
            if !passthrough {
                ffmpeg_args.extend(["-flags", "+global_header"].map(String::from));
            }
            ffmpeg_args.extend([
                "-f".to_string(),
                "tee".to_string(),
                tee_arg,
            ]);
        }

        let sanitized_cmd_preview = sanitize_for_log(&ffmpeg_args.join(" "), &secrets);
        append_diag(
            &self.diag_log,
            format!(
                "[init] Parâmetros: {}x{} @ {}fps | {}kbps | encoder={} | has_audio={}",
                out_w, out_h, fps, bitrate_kbps, effective_encoder, has_audio
            ),
        )
        .await;
        append_diag(
            &self.diag_log,
            format!("[cmd] ffmpeg {}", sanitized_cmd_preview),
        )
        .await;

        let mut cmd = Command::new(&ffmpeg_bin);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

        cmd.stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .args(&ffmpeg_args);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
                let msg = "FFmpeg não encontrado no computador. Instale rapidamente executando 'winget install Gyan.FFmpeg' no PowerShell ou atualize para o instalador mais recente do CapiView (que já inclui o ffmpeg.exe).";
                append_diag(&self.diag_log, format!("[erro] {}", msg)).await;
                bail!("{}", msg);
            }
            Err(err) => {
                let msg = format!("Não foi possível iniciar o processo FFmpeg: {}", err);
                append_diag(&self.diag_log, format!("[erro] {}", msg)).await;
                bail!("{}", msg);
            }
        };

        // Lê métricas em tempo real via `-progress pipe:1` e registra resumo a cada 5s no log
        if let Some(stdout) = child.stdout.take() {
            let diag_for_progress = Arc::clone(&self.diag_log);
            tokio::spawn(async move {
                let mut reader = BufReader::new(stdout).lines();
                let mut frame = String::from("0");
                let mut fps_val = String::from("0");
                let mut bitrate_val = String::from("N/A");
                let mut speed_val = String::from("N/A");
                let mut dup_val = String::from("0");
                let mut drop_val = String::from("0");
                let mut last_logged: Option<Instant> = None;

                while let Ok(Some(line)) = reader.next_line().await {
                    if let Some((key, val)) = line.trim().split_once('=') {
                        match key {
                            "frame" => frame = val.trim().to_string(),
                            "fps" => fps_val = val.trim().to_string(),
                            "bitrate" => bitrate_val = val.trim().to_string(),
                            "speed" => speed_val = val.trim().to_string(),
                            "dup_frames" => dup_val = val.trim().to_string(),
                            "drop_frames" => drop_val = val.trim().to_string(),
                            "progress" => {
                                let should_log = val.trim() == "end"
                                    || last_logged
                                        .map(|t| t.elapsed() >= Duration::from_secs(5))
                                        .unwrap_or(true);
                                if should_log {
                                    last_logged = Some(Instant::now());
                                    append_diag(
                                        &diag_for_progress,
                                        format!(
                                            "[stats] frame={} fps={} speed={} bitrate={} dup={} drop={}",
                                            frame, fps_val, speed_val, bitrate_val, dup_val, drop_val
                                        ),
                                    )
                                    .await;
                                }
                            }
                            _ => {}
                        }
                    }
                }
            });
        }

        let last_stderr_lines: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
        let diag_for_stderr = Arc::clone(&self.diag_log);
        let secrets_for_stderr = secrets.clone();
        if let Some(stderr) = child.stderr.take() {
            let err_store = Arc::clone(&last_stderr_lines);
            tokio::spawn(async move {
                let mut reader = BufReader::new(stderr).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let trimmed = sanitize_for_log(line.trim(), &secrets_for_stderr);
                    if !trimmed.is_empty() {
                        append_diag(&diag_for_stderr, format!("[ffmpeg] {}", trimmed)).await;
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
        self.total_chunks.store(0, Ordering::Relaxed);
        self.total_bytes.store(0, Ordering::Relaxed);
        {
            let mut guard = self.child.lock().await;
            *guard = Some(child);
        }

        let child_ref = Arc::clone(&self.child);
        let err_ref = Arc::clone(&last_stderr_lines);
        let diag_ref = Arc::clone(&self.diag_log);
        let chunks_ref = Arc::clone(&self.total_chunks);
        let bytes_ref = Arc::clone(&self.total_bytes);

        let ws_task = tokio::spawn(async move {
            let ws_accepted = match timeout(Duration::from_secs(15), ws_listener.accept()).await {
                Ok(Ok((tcp_stream, _addr))) => tcp_stream,
                _ => {
                    append_diag(
                        &diag_ref,
                        "[ws] Timeout aguardando conexão do WebView2.".to_string(),
                    )
                    .await;
                    let mut guard = child_ref.lock().await;
                    if let Some(mut c) = guard.take() {
                        let _ = c.kill().await;
                    }
                    return;
                }
            };

            let ws_stream = match accept_async(ws_accepted).await {
                Ok(ws) => ws,
                Err(err) => {
                    append_diag(
                        &diag_ref,
                        format!("[ws] Falha no handshake WebSocket: {}", err),
                    )
                    .await;
                    let mut guard = child_ref.lock().await;
                    if let Some(mut c) = guard.take() {
                        let _ = c.kill().await;
                    }
                    return;
                }
            };

            append_diag(&diag_ref, "[ws] WebView2 conectado ao canal local.".to_string()).await;
            let (mut ws_tx, mut ws_rx) = ws_stream.split();

            // Aguarda o FFmpeg conectar na porta TCP local, verificando rapidamente se o processo já encerrou
            let accept_deadline = Instant::now() + Duration::from_secs(8);
            let mut accepted_ffmpeg: Option<TcpStream> = None;
            let mut early_exit_status = None;

            while Instant::now() < accept_deadline {
                if let Ok(Ok((stream, _addr))) =
                    timeout(Duration::from_millis(150), ingest_listener.accept()).await
                {
                    accepted_ffmpeg = Some(stream);
                    break;
                }
                let mut guard = child_ref.lock().await;
                if let Some(c) = guard.as_mut() {
                    if let Ok(Some(status)) = c.try_wait() {
                        early_exit_status = Some(status);
                        *guard = None;
                        break;
                    }
                } else {
                    break;
                }
            }

            let Some(mut ffmpeg_tcp) = accepted_ffmpeg else {
                let exit_status = if early_exit_status.is_some() {
                    early_exit_status
                } else {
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
                tokio::time::sleep(Duration::from_millis(150)).await;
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
                append_diag(&diag_ref, format!("[erro] {}", msg)).await;
                let _ = ws_tx
                    .send(Message::Text(
                        serde_json::json!({ "type": "error", "message": msg })
                            .to_string()
                            .into(),
                    ))
                    .await;
                let _ = ws_tx.close().await;
                return;
            };
            let _ = ffmpeg_tcp.set_nodelay(true);
            append_diag(
                &diag_ref,
                format!("[tcp] FFmpeg conectado na porta local {}", ingest_port),
            )
            .await;

            let _ = ws_tx
                .send(Message::Text(
                    serde_json::json!({ "type": "ready" }).to_string().into(),
                ))
                .await;

            let mut write_failed = false;
            let mut total_chunks: u64 = 0;
            let mut total_bytes: u64 = 0;
            while let Some(msg_result) = ws_rx.next().await {
                if stop_flag.load(Ordering::Relaxed) {
                    break;
                }
                match msg_result {
                    Ok(Message::Binary(data)) => {
                        if !data.is_empty() {
                            if ffmpeg_tcp.write_all(data.as_ref()).await.is_err() {
                                write_failed = true;
                                break;
                            }
                            total_chunks += 1;
                            total_bytes += data.len() as u64;
                            chunks_ref.store(total_chunks, Ordering::Relaxed);
                            bytes_ref.store(total_bytes, Ordering::Relaxed);
                            if total_chunks == 1 {
                                append_diag(
                                    &diag_ref,
                                    format!(
                                        "[stream] Primeiro bloco encaminhado ao FFmpeg ({} bytes).",
                                        data.len()
                                    ),
                                )
                                .await;
                            }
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

            append_diag(
                &diag_ref,
                format!(
                    "[stream] Encerrando envio TCP (blocos={}, bytes={}, erro_escrita={}).",
                    total_chunks, total_bytes, write_failed
                ),
            )
            .await;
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
                tokio::time::sleep(Duration::from_millis(150)).await;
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
                    append_diag(&diag_ref, format!("[erro] {}", msg)).await;
                    let _ = ws_tx
                        .send(Message::Text(
                            serde_json::json!({ "type": "error", "message": msg })
                                .to_string()
                                .into(),
                        ))
                        .await;
                } else {
                    append_diag(
                        &diag_ref,
                        "[stream] FFmpeg finalizado normalmente.".to_string(),
                    )
                    .await;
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
        let chunks = self.total_chunks.load(Ordering::Relaxed);
        let bytes = self.total_bytes.load(Ordering::Relaxed);
        let mb = (bytes as f64) / (1024.0 * 1024.0);
        append_diag(
            &self.diag_log,
            format!(
                "[stop] Transmissão encerrada pelo usuário (encaminhados {} blocos · {:.2} MB).",
                chunks, mb
            ),
        )
        .await;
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
