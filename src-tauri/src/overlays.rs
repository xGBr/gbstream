use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::fs;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TextOverlay {
    pub id: String,
    pub label: String,
    pub text: String,
    pub visible: bool,
    pub x_percent: f32,
    pub y_percent: f32,
    pub font_size: u32,
    pub text_color: String,
    pub bg_color: String,
    pub bg_opacity: f32,
}

/// Constrói a cadeia de filtros `drawtext` do FFmpeg para queimar as sobreposições
/// de texto diretamente na saída RTMP mantendo a renderização nítida em 1080p60.
pub fn build_ffmpeg_drawtext_chain(
    overlays: &[TextOverlay],
    canvas_width: u32,
    canvas_height: u32,
) -> String {
    let filters: Vec<String> = overlays
        .iter()
        .filter(|o| o.visible && !o.text.trim().is_empty())
        .map(|o| {
            let x = ((o.x_percent / 100.0) * canvas_width as f32).round() as i32;
            let y = ((o.y_percent / 100.0) * canvas_height as f32).round() as i32;
            let escaped = o.text.replace(':', "\\:").replace('\'', "\\'");
            format!(
                "drawtext=text='{}':x={}:y={}:fontsize={}:fontcolor={}:box=1:boxcolor={}@{:.2}:boxborderw=10",
                escaped, x, y, o.font_size, o.text_color, o.bg_color, o.bg_opacity
            )
        })
        .collect();

    filters.join(",")
}

/// Persiste o estado das sobreposições em disco para recarregamento em tempo real.
pub fn write_filter_script(overlays: &[TextOverlay]) -> Result<()> {
    let json = serde_json::to_string_pretty(overlays)?;
    let path = std::env::temp_dir().join("pulsecast_overlays.json");
    fs::write(path, json)?;
    Ok(())
}
