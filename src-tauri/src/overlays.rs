use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::fs;

fn default_visible() -> bool {
    true
}

fn default_font_size() -> u32 {
    24
}

fn default_text_color() -> String {
    "#FFFFFF".to_string()
}

fn default_bg_color() -> String {
    "#09090B".to_string()
}

fn default_bg_opacity() -> f32 {
    0.72
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TextOverlay {
    pub id: String,
    #[serde(default)]
    pub label: String,
    pub text: String,
    #[serde(default = "default_visible")]
    pub visible: bool,
    #[serde(alias = "xPercent", default)]
    pub x_percent: f32,
    #[serde(alias = "yPercent", default)]
    pub y_percent: f32,
    #[serde(alias = "fontSize", default = "default_font_size")]
    pub font_size: u32,
    #[serde(alias = "textColor", default = "default_text_color")]
    pub text_color: String,
    #[serde(alias = "bgColor", default = "default_bg_color")]
    pub bg_color: String,
    #[serde(alias = "bgOpacity", default = "default_bg_opacity")]
    pub bg_opacity: f32,
}

/// Constrói a cadeia de filtros `drawtext` do FFmpeg para queimar as sobreposições
/// de texto diretamente na saída RTMP mantendo a renderização nítida em 1080p60.
#[allow(dead_code)]
pub fn build_ffmpeg_drawtext_chain(
    overlays: &[TextOverlay],
    canvas_width: u32,
    canvas_height: u32,
) -> String {
    let filters: Vec<String> = overlays
        .iter()
        .filter(|o| o.visible && !o.text.trim().is_empty())
        .map(|o| {
            let x = ((o.x_percent.clamp(0.0, 98.0) / 100.0) * canvas_width as f32).round() as i32;
            let y = ((o.y_percent.clamp(0.0, 98.0) / 100.0) * canvas_height as f32).round() as i32;
            let escaped = o
                .text
                .replace('\\', "\\\\")
                .replace(':', "\\:")
                .replace('\'', "\\'")
                .replace('%', "\\%");
            let opacity = o.bg_opacity.clamp(0.0, 1.0);
            format!(
                "drawtext=text='{}':x={}:y={}:fontsize={}:fontcolor={}:box=1:boxcolor={}@{:.2}:boxborderw=10",
                escaped, x, y, o.font_size.clamp(10, 96), o.text_color, o.bg_color, opacity
            )
        })
        .collect();

    filters.join(",")
}

/// Persiste o estado das sobreposições em disco para recarregamento em tempo real.
pub fn write_filter_script(overlays: &[TextOverlay]) -> Result<()> {
    let json = serde_json::to_string_pretty(overlays)?;
    let path = std::env::temp_dir().join("capiview_overlays.json");
    fs::write(path, json)?;
    Ok(())
}
