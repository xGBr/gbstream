//! Endpoints RTMP/RTMPS: validação, montagem de URL, mascaramento de chaves e teste de conexão.

use futures_util::future::join_all;
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};
use tokio::net::TcpStream;
use tokio::time::timeout;

const CONNECT_TIMEOUT: Duration = Duration::from_millis(4500);

#[derive(Debug, Clone, Deserialize)]
pub struct VerifyTargetInput {
    pub id: String,
    #[serde(alias = "rtmpUrl")]
    pub rtmp_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TargetDiagnostic {
    pub id: String,
    pub reachable: bool,
    pub protocol: String,
    pub host: String,
    pub port: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub latency_ms: Option<u64>,
    pub detail: String,
}

fn parse_rtmp_endpoint(raw_url: &str) -> Option<(String, String, u16)> {
    let trimmed = raw_url.trim();
    let lower = trimmed.to_ascii_lowercase();
    let (protocol, rest) = if lower.starts_with("rtmps://") {
        ("rtmps".to_string(), &trimmed[8..])
    } else if lower.starts_with("rtmp://") {
        ("rtmp".to_string(), &trimmed[7..])
    } else {
        return None;
    };

    let authority = rest.split(&['/', '?', '#'][..]).next().unwrap_or("").trim();
    if authority.is_empty() {
        return None;
    }

    let default_port = if protocol == "rtmps" { 443 } else { 1935 };
    let (host, port) = if let Some((h, p_str)) = authority.rsplit_once(':') {
        if let Ok(parsed_port) = p_str.parse::<u16>() {
            (h.trim().to_string(), parsed_port)
        } else {
            return None;
        }
    } else {
        (authority.to_string(), default_port)
    };

    if host.is_empty() || host.contains(char::is_whitespace) {
        return None;
    }

    Some((protocol, host, port))
}

/// Testa a conectividade TCP de todos os servidores em paralelo.
pub async fn verify_targets(targets: Vec<VerifyTargetInput>) -> Vec<TargetDiagnostic> {
    join_all(targets.into_iter().map(verify_target)).await
}

async fn verify_target(item: VerifyTargetInput) -> TargetDiagnostic {
    let Some((protocol, host, port)) = parse_rtmp_endpoint(&item.rtmp_url) else {
        return TargetDiagnostic {
            id: item.id,
            reachable: false,
            protocol: "invalid".to_string(),
            host: String::new(),
            port: 0,
            latency_ms: None,
            detail: "URL RTMP/RTMPS inválida ou vazia.".to_string(),
        };
    };

    let started = Instant::now();
    let outcome = timeout(CONNECT_TIMEOUT, TcpStream::connect((host.as_str(), port))).await;
    let (latency_ms, detail) = match outcome {
        Ok(Ok(_)) => {
            let ms = started.elapsed().as_millis() as u64;
            (
                Some(ms),
                format!("Servidor {host}:{port} acessível ({ms} ms)."),
            )
        }
        Ok(Err(err)) => (None, format!("Falha ao conectar em {host}:{port} ({err}).")),
        Err(_) => (
            None,
            format!(
                "Tempo limite esgotado ao testar {host}:{port}. Verifique firewall ou servidor."
            ),
        ),
    };

    TargetDiagnostic {
        id: item.id,
        reachable: latency_ms.is_some(),
        protocol,
        host,
        port,
        latency_ms,
        detail,
    }
}

pub fn format_rtmp_target_url(rtmp_url: &str, stream_key: &str) -> String {
    let raw = rtmp_url.trim();
    let key = stream_key.trim();
    if let Some((path_part, query_part)) = raw.split_once('?') {
        format!("{}/{}?{}", path_part.trim_end_matches('/'), key, query_part)
    } else {
        format!("{}/{}", raw.trim_end_matches('/'), key)
    }
}

fn tail_chars(s: &str, count: usize) -> String {
    let chars: Vec<char> = s.chars().collect();
    let start = chars.len().saturating_sub(count);
    chars[start..].iter().collect()
}

pub fn sanitize_rtmp_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some((base, _query)) = trimmed.split_once('?') {
        if let Some((prefix, last)) = base.rsplit_once('/') {
            let suffix = tail_chars(last, 4);
            return format!("{}/****{}?[REDACTED]", prefix, suffix);
        }
    }
    if let Some((prefix, last)) = trimmed.rsplit_once('/') {
        let suffix = tail_chars(last, 4);
        return format!("{}/****{}", prefix, suffix);
    }
    "***REDACTED***".to_string()
}

pub fn sanitize_for_log(text: &str, secrets: &[String]) -> String {
    let mut out = text.to_string();
    for secret in secrets {
        let s = secret.trim();
        if s.chars().count() >= 4 {
            let tail = tail_chars(s, 4);
            out = out.replace(s, &format!("****{}", tail));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interpreta_endpoints_rtmp_e_rtmps() {
        assert_eq!(
            parse_rtmp_endpoint("rtmp://sao01.contribute.live-video.net/app"),
            Some((
                "rtmp".into(),
                "sao01.contribute.live-video.net".into(),
                1935
            ))
        );
        assert_eq!(
            parse_rtmp_endpoint("RTMPS://host:8443/app?x=1"),
            Some(("rtmps".into(), "host".into(), 8443))
        );
        assert_eq!(parse_rtmp_endpoint("https://host/app"), None);
        assert_eq!(parse_rtmp_endpoint("rtmp:///app"), None);
    }

    #[test]
    fn insere_a_chave_antes_da_query() {
        assert_eq!(
            format_rtmp_target_url("rtmp://h/app/", " abc "),
            "rtmp://h/app/abc"
        );
        assert_eq!(
            format_rtmp_target_url("rtmp://h/app?bandwidthtest=true", "abc"),
            "rtmp://h/app/abc?bandwidthtest=true"
        );
    }

    #[test]
    fn nunca_expoe_a_chave_no_log() {
        let secrets = vec!["live_123456_segredo".to_string()];
        let text = sanitize_for_log("erro em rtmp://h/app/live_123456_segredo", &secrets);
        assert!(!text.contains("live_123456"));
        assert!(!sanitize_rtmp_url("rtmp://h/app/live_123456_segredo").contains("live_123456"));
    }
}
