//! Montagem (pura e testável) da linha de comando do FFmpeg.

use std::path::Path;

use super::config::{BroadcastConfig, LocalRecordingConfig};
use super::encoder::EncoderProfile;

pub enum VideoPipeline {
    /// A interface já entrega H.264 + AAC em FLV: nada é recodificado.
    Passthrough,
    /// A interface entrega WebM: o FFmpeg recodifica com o perfil escolhido.
    Transcode(&'static EncoderProfile),
}

fn strings<const N: usize>(items: [&str; N]) -> [String; N] {
    items.map(String::from)
}

fn recording_output(rec: &LocalRecordingConfig) -> Option<String> {
    if !rec.enabled || rec.output_dir.trim().is_empty() {
        return None;
    }
    let path = Path::new(rec.output_dir.trim())
        .join(&rec.filename)
        .to_string_lossy()
        .replace('\\', "/");
    let muxer = if rec.format == "mp4" {
        "f=mp4:movflags=+frag_keyframe+empty_moov"
    } else {
        "f=matroska"
    };
    Some(format!("[{muxer}]{path}"))
}

fn transcode_args(config: &BroadcastConfig, profile: &EncoderProfile) -> Vec<String> {
    let mut args: Vec<String> = Vec::new();

    // YouTube e outras plataformas exigem áudio: gera silêncio em tempo real se necessário
    let audio_map = if config.has_audio {
        "0:a:0"
    } else {
        args.extend(strings([
            "-re",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=48000:cl=stereo",
        ]));
        "1:a:0"
    };

    let width = (config.width.clamp(320, 3840) / 2) * 2;
    let height = (config.height.clamp(240, 2160) / 2) * 2;
    args.push("-vf".into());
    args.push(format!(
        "scale={width}:{height}:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p"
    ));

    if config.has_audio && config.audio_delay_ms > 0 {
        let delay = config.audio_delay_ms.min(2000);
        args.extend(["-af".into(), format!("adelay={delay}|{delay}")]);
    }

    let fps = config.fps.clamp(15, 120);
    // Buffer igual ao bitrate mantém CBR rígido (recomendação da Twitch)
    let bitrate = format!("{}k", config.bitrate_kbps.clamp(1000, 50_000));
    let audio_bitrate = format!("{}k", config.audio_bitrate_kbps.clamp(96, 320));

    args.extend(strings(["-c:v", profile.codec]));
    args.extend(profile.args.iter().map(|a| a.to_string()));
    args.extend([
        "-r".into(),
        fps.to_string(),
        "-b:v".into(),
        bitrate.clone(),
        "-maxrate".into(),
        bitrate.clone(),
        "-bufsize".into(),
        bitrate,
        "-g".into(),
        (fps * 2).to_string(),
    ]);
    args.extend(strings(["-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a"]));
    args.push(audio_bitrate);
    args.extend(strings([
        "-ac", "2", "-ar", "48000", "-map", "0:v:0", "-map", audio_map,
    ]));
    args.extend(strings(["-max_muxing_queue_size", "1024"]));
    if !config.has_audio {
        args.push("-shortest".into());
    }
    args
}

/// Argumentos completos: entrada local, processamento e uma ou várias saídas (muxer `tee`).
pub fn build(
    config: &BroadcastConfig,
    pipeline: &VideoPipeline,
    ingest_url: &str,
    rtmp_urls: &[String],
) -> Vec<String> {
    let mut args: Vec<String> = strings([
        "-hide_banner",
        "-loglevel",
        "warning",
        "-progress",
        "pipe:1",
    ])
    .into();

    match pipeline {
        VideoPipeline::Passthrough => args.extend(strings([
            "-analyzeduration",
            "1000000",
            "-probesize",
            "2000000",
            "-f",
            "flv",
            "-i",
        ])),
        VideoPipeline::Transcode(_) => args.extend(strings([
            "-fflags",
            "+discardcorrupt",
            "-f",
            "matroska",
            "-i",
        ])),
    }
    args.push(ingest_url.to_string());

    match pipeline {
        VideoPipeline::Passthrough => args.extend(strings([
            "-map",
            "0:v:0",
            "-map",
            "0:a:0",
            "-c",
            "copy",
            "-max_muxing_queue_size",
            "1024",
        ])),
        VideoPipeline::Transcode(profile) => args.extend(transcode_args(config, profile)),
    }

    let recording = config.recording.as_ref().and_then(recording_output);
    if let ([url], None) = (rtmp_urls, &recording) {
        args.extend(strings(["-f", "flv", "-flvflags", "no_duration_filesize"]));
        args.push(url.clone());
        return args;
    }

    // Com mais de uma saída, a queda de uma plataforma não derruba as demais
    let output_count = rtmp_urls.len() + usize::from(recording.is_some());
    let onfail = if output_count > 1 {
        ":onfail=ignore"
    } else {
        ""
    };
    let mut outputs: Vec<String> = rtmp_urls
        .iter()
        .map(|url| format!("[f=flv:flvflags=no_duration_filesize{onfail}]{url}"))
        .collect();
    outputs.extend(recording);

    if matches!(pipeline, VideoPipeline::Transcode(_)) {
        args.extend(strings(["-flags", "+global_header"]));
    }
    args.extend(strings(["-f", "tee"]));
    args.push(outputs.join("|"));
    args
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::stream::encoder;

    fn config(extra: serde_json::Value) -> BroadcastConfig {
        let mut base = serde_json::json!({
            "encoder": "h264_nvenc", "bitrate_kbps": 3000, "fps": 60,
            "width": 1280, "height": 720, "targets": [], "recording": null
        });
        base.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        serde_json::from_value(base).unwrap()
    }

    #[test]
    fn repasse_direto_nao_recodifica() {
        let urls = vec!["rtmp://h/app/k".to_string()];
        let args = build(
            &config(serde_json::json!({})),
            &VideoPipeline::Passthrough,
            "tcp://x",
            &urls,
        );
        let line = args.join(" ");
        assert!(line.contains("-f flv -i tcp://x"));
        assert!(line.contains("-c copy"));
        assert!(!line.contains("-vf"));
        assert!(line.ends_with("-f flv -flvflags no_duration_filesize rtmp://h/app/k"));
    }

    #[test]
    fn recodificacao_sem_audio_gera_silencio() {
        let cfg = config(serde_json::json!({ "has_audio": false }));
        let urls = vec!["rtmp://h/app/k".to_string()];
        let line = build(
            &cfg,
            &VideoPipeline::Transcode(&encoder::SOFTWARE),
            "tcp://x",
            &urls,
        )
        .join(" ");
        assert!(line.contains("anullsrc"));
        assert!(line.contains("-map 1:a:0"));
        assert!(line.contains("-shortest"));
        assert!(line.contains("-g 120"));
    }

    #[test]
    fn varias_saidas_usam_tee_com_gravacao() {
        let cfg = config(serde_json::json!({
            "recording": { "enabled": true, "output_dir": "/v", "format": "mp4", "filename": "a.mp4" }
        }));
        let urls = vec!["rtmp://h/app/k".to_string()];
        let args = build(&cfg, &VideoPipeline::Passthrough, "tcp://x", &urls);
        let tee = args.last().unwrap();
        assert!(
            tee.starts_with("[f=flv:flvflags=no_duration_filesize:onfail=ignore]rtmp://h/app/k|")
        );
        assert!(tee.ends_with("[f=mp4:movflags=+frag_keyframe+empty_moov]/v/a.mp4"));
    }
}
