use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use tokio::process::{Child, Command};

use crate::overlays::{build_ffmpeg_drawtext_chain, TextOverlay};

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

#[derive(Debug, Clone, Deserialize)]
pub struct BroadcastConfig {
    pub video_device_name: String,
    pub audio_device_name: String,
    pub mic_device_name: Option<String>,
    pub audio_delay_ms: i32,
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
        if self.child.is_some() {
            bail!("Já existe uma transmissão ativa em andamento.");
        }

        let enabled_targets: Vec<&PlatformTarget> = config
            .targets
            .iter()
            .filter(|t| t.enabled && !t.stream_key.trim().is_empty())
            .collect();

        if enabled_targets.is_empty() {
            bail!("Ative pelo menos uma plataforma com chave de transmissão válida.");
        }

        let mut tee_outputs: Vec<String> = enabled_targets
            .iter()
            .map(|t| {
                let base = t.rtmp_url.trim_end_matches('/');
                format!("[f=flv:onfail=ignore]{}/{}", base, t.stream_key.trim())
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

        let mut cmd = Command::new("ffmpeg");
        cmd.args([
            "-hide_banner",
            "-loglevel",
            "warning",
            "-rtbufsize",
            "128M",
        ]);

        // Captura UVC/DirectShow no Windows (ou AVFoundation/V4L2 em macOS/Linux)
        #[cfg(target_os = "windows")]
        cmd.args([
            "-f",
            "dshow",
            "-video_size",
            &format!("{}x{}", config.width, config.height),
            "-framerate",
            &config.fps.to_string(),
            "-pixel_format",
            "nv12",
            "-i",
            &format!("video={}:audio={}", config.video_device_name, config.audio_device_name),
        ]);

        #[cfg(target_os = "macos")]
        cmd.args([
            "-f",
            "avfoundation",
            "-framerate",
            &config.fps.to_string(),
            "-i",
            &format!("{}:{}", config.video_device_name, config.audio_device_name),
        ]);

        #[cfg(target_os = "linux")]
        cmd.args([
            "-f",
            "v4l2",
            "-framerate",
            &config.fps.to_string(),
            "-video_size",
            &format!("{}x{}", config.width, config.height),
            "-i",
            &config.video_device_name,
        ]);

        if !vf_filter.is_empty() {
            cmd.args(["-vf", &vf_filter]);
        }

        // Compensação de sincronia áudio/vídeo para placa Elgato HD60 S+
        if config.audio_delay_ms != 0 {
            let delay_sec = (config.audio_delay_ms as f64) / 1000.0;
            cmd.args(["-itsoffset", &format!("{:.3}", delay_sec)]);
        }

        let bitrate = format!("{}k", config.bitrate_kbps);
        let bufsize = format!("{}k", config.bitrate_kbps * 2);
        let gop = (config.fps * 2).to_string();

        cmd.args([
            "-c:v",
            &config.encoder,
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
            "160k",
            "-ar",
            "48000",
            "-flags",
            "+global_header",
            "-f",
            "tee",
            "-map",
            "0:v",
            "-map",
            "0:a",
            &tee_arg,
        ]);

        let child = cmd.spawn()?;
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
