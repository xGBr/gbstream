//! Escolha do encoder H.264 usado no modo compatibilidade (quando o FFmpeg recodifica).

use anyhow::{bail, Result};
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;
use tokio::time::timeout;

use super::diagnostics::DiagLog;
use super::ffmpeg;

#[derive(Debug, PartialEq, Eq)]
pub struct EncoderProfile {
    pub codec: &'static str,
    pub label: &'static str,
    pub args: &'static [&'static str],
}

pub const SOFTWARE: EncoderProfile = EncoderProfile {
    codec: "libx264",
    label: "CPU x264",
    args: &[
        "-preset",
        "veryfast",
        "-tune",
        "zerolatency",
        "-profile:v",
        "high",
        "-x264-params",
        "nal-hrd=cbr:force-cfr=1",
    ],
};

/// Perfis de hardware em ordem de preferência.
const HARDWARE: &[EncoderProfile] = &[
    EncoderProfile {
        codec: "h264_nvenc",
        label: "NVIDIA NVENC (p4 · low-latency CBR)",
        args: &[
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
        ],
    },
    EncoderProfile {
        codec: "h264_nvenc",
        label: "NVIDIA NVENC (modo compatibilidade CBR)",
        args: &["-preset", "fast", "-rc", "cbr", "-profile:v", "high"],
    },
    EncoderProfile {
        codec: "h264_qsv",
        label: "Intel QuickSync (QSV)",
        args: &[
            "-preset",
            "veryfast",
            "-look_ahead",
            "0",
            "-profile:v",
            "high",
        ],
    },
    EncoderProfile {
        codec: "h264_amf",
        label: "AMD Radeon AMF",
        args: &[
            "-usage",
            "ultralowlatency",
            "-rc",
            "cbr",
            "-profile:v",
            "high",
        ],
    },
    EncoderProfile {
        codec: "h264_videotoolbox",
        label: "Apple VideoToolbox",
        args: &["-realtime", "true", "-profile:v", "high"],
    },
];

fn candidates(requested: &str) -> impl Iterator<Item = &'static EncoderProfile> + '_ {
    HARDWARE.iter().filter(move |p| p.codec == requested.trim())
}

/// Devolve o primeiro perfil do encoder pedido que funciona nesta máquina; senão, x264.
pub async fn select(
    ffmpeg_bin: &Path,
    requested: &str,
    log: &DiagLog,
) -> Result<&'static EncoderProfile> {
    for profile in candidates(requested) {
        match probe(ffmpeg_bin, profile).await? {
            Ok(()) => {
                log.push(format!("[init] {} validado.", profile.label))
                    .await;
                return Ok(profile);
            }
            Err(reason) => {
                log.push(format!(
                    "[init] {} indisponível ('{reason}').",
                    profile.label
                ))
                .await;
            }
        }
    }
    log.push("[init] Usando encoder de CPU 'libx264'.").await;
    Ok(&SOFTWARE)
}

/// Codifica um quadro de teste com exatamente as flags do perfil. Usa 320x240, acima do
/// mínimo exigido pela NVENC.
async fn probe(ffmpeg_bin: &Path, profile: &EncoderProfile) -> Result<Result<(), String>> {
    let mut cmd = ffmpeg::command(ffmpeg_bin);
    cmd.stdout(Stdio::null())
        .stderr(Stdio::piped())
        .args(["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i"])
        .args([
            "color=c=black:s=320x240:d=0.1",
            "-frames:v",
            "1",
            "-pix_fmt",
            "yuv420p",
        ])
        .args(["-c:v", profile.codec])
        .args(profile.args)
        .args(["-f", "null", "-"]);

    match timeout(Duration::from_secs(5), cmd.output()).await {
        Ok(Ok(out)) if out.status.success() => Ok(Ok(())),
        Ok(Ok(out)) => Ok(Err(String::from_utf8_lossy(&out.stderr).trim().to_string())),
        Ok(Err(err)) if err.kind() == std::io::ErrorKind::NotFound => {
            bail!(ffmpeg::NOT_FOUND_MESSAGE)
        }
        Ok(Err(err)) => bail!("Não foi possível executar o FFmpeg: {err}"),
        Err(_) => Ok(Err("timeout ao testar encoder de hardware".to_string())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn so_testa_perfis_do_encoder_pedido() {
        assert_eq!(candidates("h264_nvenc").count(), 2);
        assert_eq!(candidates("h264_amf").count(), 1);
        assert_eq!(candidates("libx264").count(), 0);
    }
}
