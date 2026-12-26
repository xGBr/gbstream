use anyhow::Result;
use cpal::traits::{DeviceTrait, HostTrait};
use nokhwa::utils::ApiBackend;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct VideoCaptureDevice {
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct AudioCaptureDevice {
    pub name: String,
    pub is_elgato_uac: bool,
    pub sample_rate_hz: u32,
    pub max_channels: u16,
    pub max_sample_rate_hz: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct AudioOutputDevice {
    pub name: String,
    pub is_default: bool,
    pub sample_rate_hz: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct CaptureInventory {
    pub video_devices: Vec<VideoCaptureDevice>,
    pub audio_devices: Vec<AudioCaptureDevice>,
    pub audio_output_devices: Vec<AudioOutputDevice>,
}

/// Enumera câmeras/placas UVC, entradas e saídas de áudio, destacando dispositivos Elgato.
pub fn enumerate_devices() -> Result<CaptureInventory> {
    // Se a listagem de câmeras falhar, o áudio ainda precisa ser listado (a lista de vídeo fica vazia).
    let video_devices = nokhwa::query(ApiBackend::Auto)
        .map(|cameras| {
            cameras
                .into_iter()
                .map(|info| VideoCaptureDevice {
                    name: info.human_name(),
                })
                .collect()
        })
        .unwrap_or_default();

    let host = cpal::default_host();
    let mut audio_devices = Vec::new();
    if let Ok(inputs) = host.input_devices() {
        for dev in inputs {
            if let Ok(name) = dev.name() {
                let lower = name.to_lowercase();
                let is_elgato = lower.contains("hd60 s+") || lower.contains("elgato");
                let default_cfg = dev.default_input_config().ok();
                let sample_rate_hz = default_cfg
                    .as_ref()
                    .map(|c| c.sample_rate().0)
                    .unwrap_or(48_000);
                let mut max_channels = default_cfg.as_ref().map(|c| c.channels()).unwrap_or(2);
                let mut max_sample_rate_hz = sample_rate_hz;

                if let Ok(ranges) = dev.supported_input_configs() {
                    for range in ranges {
                        if range.channels() > max_channels {
                            max_channels = range.channels();
                        }
                        if range.max_sample_rate().0 > max_sample_rate_hz {
                            max_sample_rate_hz = range.max_sample_rate().0;
                        }
                    }
                }

                audio_devices.push(AudioCaptureDevice {
                    name,
                    is_elgato_uac: is_elgato,
                    sample_rate_hz,
                    max_channels,
                    max_sample_rate_hz,
                });
            }
        }
    }

    let default_output_name = host
        .default_output_device()
        .and_then(|d| d.name().ok())
        .unwrap_or_default();

    let mut audio_output_devices = Vec::new();
    if let Ok(outputs) = host.output_devices() {
        for dev in outputs {
            if let Ok(name) = dev.name() {
                let is_default = !default_output_name.is_empty() && name == default_output_name;
                let sample_rate_hz = dev
                    .default_output_config()
                    .map(|c| c.sample_rate().0)
                    .unwrap_or(48_000);
                audio_output_devices.push(AudioOutputDevice {
                    name,
                    is_default,
                    sample_rate_hz,
                });
            }
        }
    }

    Ok(CaptureInventory {
        video_devices,
        audio_devices,
        audio_output_devices,
    })
}
