//! OCR da tela do jogo usando o reconhecimento de texto nativo do Windows (Windows.Media.Ocr).
//! Roda 100% offline. Fora do Windows, os comandos devolvem um erro explicativo.

use serde::Serialize;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OcrLineOut {
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OcrResultOut {
    pub lines: Vec<OcrLineOut>,
    pub language: String,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OcrStatus {
    pub supported: bool,
    /// Etiquetas dos idiomas de OCR instalados no Windows (ex.: "en-US", "pt-BR").
    pub languages: Vec<String>,
    pub has_english: bool,
}

/// Converte RGBA (canvas) para BGRA (SoftwareBitmap) trocando, no próprio buffer, os canais vermelho e azul.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn rgba_to_bgra_in_place(pixels: &mut [u8]) {
    let mut i = 0;
    while i + 3 < pixels.len() {
        pixels.swap(i, i + 2);
        i += 4;
    }
}

/// Idioma de OCR em inglês já resolvido: evita listar os idiomas do Windows a cada leitura.
fn english_tag_cache() -> &'static std::sync::Mutex<Option<String>> {
    static TAG: std::sync::OnceLock<std::sync::Mutex<Option<String>>> = std::sync::OnceLock::new();
    TAG.get_or_init(|| std::sync::Mutex::new(None))
}

/// Escolhe a etiqueta do idioma de inglês dentre as instaladas (prefere en-US).
pub fn pick_english_tag(languages: &[String]) -> Option<String> {
    languages
        .iter()
        .find(|l| l.eq_ignore_ascii_case("en-US"))
        .or_else(|| languages.iter().find(|l| l.to_lowercase().starts_with("en")))
        .cloned()
}

#[cfg(windows)]
mod imp {
    use super::*;
    use std::sync::OnceLock;
    use windows::core::HSTRING;
    use windows::Globalization::Language;
    use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;
    use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};

    /// Maior lado de imagem que o OCR aceita: é fixo, então só é consultado uma vez.
    fn max_image_dimension() -> Result<u32, String> {
        static MAX: OnceLock<u32> = OnceLock::new();
        if let Some(v) = MAX.get() {
            return Ok(*v);
        }
        let v = OcrEngine::MaxImageDimension().map_err(err)?;
        let _ = MAX.set(v);
        Ok(v)
    }

    fn init_winrt() {
        // Erro de "já inicializado" nesta thread é esperado e inofensivo.
        unsafe {
            let _ = RoInitialize(RO_INIT_MULTITHREADED);
        }
    }

    fn err(e: windows::core::Error) -> String {
        format!("OCR do Windows: {}", e.message())
    }

    pub fn installed_languages() -> Result<Vec<String>, String> {
        init_winrt();
        let langs = OcrEngine::AvailableRecognizerLanguages().map_err(err)?;
        let mut out = Vec::new();
        for lang in langs {
            out.push(lang.LanguageTag().map_err(err)?.to_string());
        }
        Ok(out)
    }

    thread_local! {
        /// Motor de OCR por thread (criar o motor a cada leitura é caro); troca se o idioma mudar.
        static ENGINE: std::cell::RefCell<Option<(String, OcrEngine)>> = const { std::cell::RefCell::new(None) };
    }

    fn with_engine<T>(
        language_tag: &str,
        f: impl FnOnce(&OcrEngine) -> Result<T, String>,
    ) -> Result<T, String> {
        ENGINE.with(|cell| {
            let mut slot = cell.borrow_mut();
            let stale = !matches!(slot.as_ref(), Some((tag, _)) if tag == language_tag);
            if stale {
                let language =
                    Language::CreateLanguage(&HSTRING::from(language_tag)).map_err(err)?;
                let engine = OcrEngine::TryCreateFromLanguage(&language).map_err(|_| {
                    format!(
                        "O idioma de OCR '{}' não está instalado no Windows.",
                        language_tag
                    )
                })?;
                *slot = Some((language_tag.to_string(), engine));
            }
            match slot.as_ref() {
                Some((_, engine)) => f(engine),
                None => Err("Motor de OCR indisponível.".to_string()),
            }
        })
    }

    pub fn recognize(
        mut rgba: Vec<u8>,
        width: u32,
        height: u32,
        language_tag: &str,
    ) -> Result<OcrResultOut, String> {
        init_winrt();
        let max = max_image_dimension()?;
        if width == 0 || height == 0 || width > max || height > max {
            return Err(format!(
                "Imagem {}x{} fora do limite do OCR (máx. {} px por lado).",
                width, height, max
            ));
        }
        if rgba.len() != (width as usize) * (height as usize) * 4 {
            return Err("Tamanho do buffer de imagem não confere com a largura e altura.".into());
        }

        rgba_to_bgra_in_place(&mut rgba);
        let writer = DataWriter::new().map_err(err)?;
        writer.WriteBytes(&rgba).map_err(err)?;
        let buffer = writer.DetachBuffer().map_err(err)?;
        let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
            &buffer,
            BitmapPixelFormat::Bgra8,
            width as i32,
            height as i32,
        )
        .map_err(err)?;

        let result = with_engine(language_tag, |engine| {
            engine
                .RecognizeAsync(&bitmap)
                .map_err(err)?
                .get()
                .map_err(err)
        })?;

        let mut lines = Vec::new();
        for line in result.Lines().map_err(err)? {
            let text = line.Text().map_err(err)?.to_string();
            if text.trim().is_empty() {
                continue;
            }
            let (mut min_x, mut min_y, mut max_x, mut max_y) =
                (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
            for word in line.Words().map_err(err)? {
                let r = word.BoundingRect().map_err(err)?;
                min_x = min_x.min(r.X);
                min_y = min_y.min(r.Y);
                max_x = max_x.max(r.X + r.Width);
                max_y = max_y.max(r.Y + r.Height);
            }
            if min_x > max_x || min_y > max_y {
                continue;
            }
            lines.push(OcrLineOut {
                text,
                x: min_x as f64,
                y: min_y as f64,
                width: (max_x - min_x) as f64,
                height: (max_y - min_y) as f64,
            });
        }
        Ok(OcrResultOut {
            lines,
            language: language_tag.to_string(),
        })
    }
}

#[cfg(not(windows))]
mod imp {
    use super::*;

    const UNSUPPORTED: &str = "O OCR de tela usa o reconhecimento nativo do Windows e só está disponível no Windows.";

    pub fn installed_languages() -> Result<Vec<String>, String> {
        Err(UNSUPPORTED.to_string())
    }

    pub fn recognize(
        _rgba: Vec<u8>,
        _width: u32,
        _height: u32,
        _language_tag: &str,
    ) -> Result<OcrResultOut, String> {
        Err(UNSUPPORTED.to_string())
    }
}

/// Informa se o OCR está disponível e quais idiomas o Windows tem instalados.
#[tauri::command]
pub async fn ocr_status() -> Result<OcrStatus, String> {
    tauri::async_runtime::spawn_blocking(|| match imp::installed_languages() {
        Ok(languages) => OcrStatus {
            supported: true,
            has_english: pick_english_tag(&languages).is_some(),
            languages,
        },
        Err(_) => OcrStatus {
            supported: false,
            languages: Vec::new(),
            has_english: false,
        },
    })
    .await
    .map_err(|e| e.to_string())
}

/// Lê o texto de uma imagem RGBA enviada como corpo binário.
/// Cabeçalhos: `x-width`, `x-height` e `x-lang` (opcional, padrão inglês).
#[tauri::command]
pub async fn ocr_recognize(request: tauri::ipc::Request<'_>) -> Result<OcrResultOut, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("O OCR espera a imagem como bytes brutos.".to_string());
    };
    let header = |name: &str| -> Option<String> {
        request
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(|s| s.to_string())
    };
    let width: u32 = header("x-width")
        .and_then(|v| v.parse().ok())
        .ok_or("Cabeçalho x-width ausente ou inválido.")?;
    let height: u32 = header("x-height")
        .and_then(|v| v.parse().ok())
        .ok_or("Cabeçalho x-height ausente ou inválido.")?;
    let requested = header("x-lang");
    let pixels = bytes.to_vec();

    tauri::async_runtime::spawn_blocking(move || {
        let (tag, from_cache) = match requested {
            Some(tag) if !tag.is_empty() => (tag, false),
            _ => {
                let cached = english_tag_cache().lock().ok().and_then(|c| c.clone());
                match cached {
                    Some(tag) => (tag, true),
                    None => {
                        let installed = imp::installed_languages()?;
                        let tag = pick_english_tag(&installed).ok_or_else(|| {
                            "Nenhum idioma de OCR em inglês instalado no Windows.".to_string()
                        })?;
                        if let Ok(mut cache) = english_tag_cache().lock() {
                            *cache = Some(tag.clone());
                        }
                        (tag, false)
                    }
                }
            }
        };
        let result = imp::recognize(pixels, width, height, &tag);
        if result.is_err() && from_cache {
            // O idioma pode ter sido removido do Windows: descobre de novo na próxima leitura.
            if let Ok(mut cache) = english_tag_cache().lock() {
                *cache = None;
            }
        }
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rgba_to_bgra_troca_vermelho_e_azul() {
        let mut px = vec![1, 2, 3, 4, 10, 20, 30, 40];
        rgba_to_bgra_in_place(&mut px);
        assert_eq!(px, vec![3, 2, 1, 4, 30, 20, 10, 40]);
        // sobra de bytes que não formam um pixel completo fica como está
        let mut parcial = vec![1, 2, 3, 4, 9, 9];
        rgba_to_bgra_in_place(&mut parcial);
        assert_eq!(parcial, vec![3, 2, 1, 4, 9, 9]);
    }

    #[test]
    fn pick_english_prefere_en_us() {
        let langs = vec!["pt-BR".to_string(), "en-GB".to_string(), "en-US".to_string()];
        assert_eq!(pick_english_tag(&langs).as_deref(), Some("en-US"));
        let only_gb = vec!["pt-BR".to_string(), "en-GB".to_string()];
        assert_eq!(pick_english_tag(&only_gb).as_deref(), Some("en-GB"));
        assert_eq!(pick_english_tag(&["pt-BR".to_string()]), None);
    }
}
