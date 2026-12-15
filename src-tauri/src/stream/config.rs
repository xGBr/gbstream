//! Contrato entre a interface e o motor de transmissão.

use serde::{Deserialize, Serialize};

fn default_audio_bitrate() -> u32 {
    192
}

fn default_has_audio() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
pub struct PlatformTarget {
    pub name: String,
    pub enabled: bool,
    pub rtmp_url: String,
    pub stream_key: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LocalRecordingConfig {
    pub enabled: bool,
    pub output_dir: String,
    /// "mp4" | "mkv"
    pub format: String,
    pub filename: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct BroadcastConfig {
    /// "flv": a interface já envia H.264 + AAC (GPU via WebCodecs) e o FFmpeg só repassa.
    /// Qualquer outro valor: WebM composto que o FFmpeg precisa recodificar.
    #[serde(default)]
    pub ingest_format: String,
    #[serde(default)]
    pub audio_delay_ms: i32,
    #[serde(default = "default_has_audio", alias = "hasAudio")]
    pub has_audio: bool,
    #[serde(default = "default_audio_bitrate")]
    pub audio_bitrate_kbps: u32,
    /// "h264_nvenc" | "h264_qsv" | "h264_amf" | "h264_videotoolbox" | "libx264"
    /// | "av1_nvenc" | "av1_qsv" | "av1_amf" (AV1 sempre usa o modo compatibilidade)
    pub encoder: String,
    pub bitrate_kbps: u32,
    pub fps: u32,
    pub width: u32,
    pub height: u32,
    pub targets: Vec<PlatformTarget>,
    pub recording: Option<LocalRecordingConfig>,
}

impl BroadcastConfig {
    pub fn is_passthrough(&self) -> bool {
        self.ingest_format == "flv"
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct StreamStatus {
    pub active: bool,
    pub active_targets: usize,
    pub encoder: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ingest_ws_url: Option<String>,
}
