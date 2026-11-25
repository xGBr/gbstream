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
        let has_rtmp_targets = !enabled_targets.is_empty();
        // RTMP/FLV requer AAC até 48 kHz; gravação local pura libera FLAC/PCM 24-bit/Opus e Surround 5.1/7.1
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
        let audio_channels = config.audio_channels.clamp(2, 8).to_string();
        let audio_sr = if has_rtmp_targets {
            "48000".to_string()
        } else {
            config.audio_sample_rate_hz.clamp(48_000, 192_000).to_string()
        };
        let audio_bitrate = format!("{}k", config.audio_bitrate_kbps.clamp(128, 1536));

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
