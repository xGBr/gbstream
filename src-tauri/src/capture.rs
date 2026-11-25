use anyhow::Result;
use cpal::traits::{DeviceTrait, HostTrait};
use nokhwa::utils::ApiBackend;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct VideoCaptureDevice {
    pub index: usize,
    pub name: String,
    pub is_elgato_hd60_s_plus: bool,
    pub recommended_format: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct AudioCaptureDevice {
    pub name: String,
    pub is_elgato_uac: bool,
    pub sample_rate_hz: u32,
    pub max_channels: u16,
    pub max_sample_rate_hz: u32,
    pub supports_surround_51: bool,
    pub supports_surround_71: bool,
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

/// Enumera dispositivos UVC (vídeo), UAC (áudio entrada) e saídas de áudio disponíveis,
/// destacando automaticamente a placa Elgato Game Capture HD60 S+ conectada via USB 3.0.
pub fn enumerate_devices() -> Result<CaptureInventory> {
    let cameras = nokhwa::query(ApiBackend::Auto)?;
    let video_devices = cameras
        .into_iter()
        .enumerate()
        .map(|(index, info)| {
            let name = info.human_name();
            let lower = name.to_lowercase();
            let is_elgato = lower.contains("hd60 s+") || lower.contains("elgato");
            VideoCaptureDevice {
                index,
                name,
                is_elgato_hd60_s_plus: is_elgato,
                recommended_format: if is_elgato {
                    "NV12 1920x1080 @ 60fps".to_string()
                } else {
                    "YUY2 1920x1080 @ 30fps".to_string()
                },
            }
        })
        .collect();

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
                let mut max_channels = default_cfg
                    .as_ref()
                    .map(|c| c.channels())
                    .unwrap_or(2);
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
                    supports_surround_51: max_channels >= 6,
                    supports_surround_71: max_channels >= 8,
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
