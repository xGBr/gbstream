//! Log de diagnóstico em memória, exibido no relatório exportado pela interface.

use std::sync::Arc;
use tokio::sync::Mutex;

const MAX_LINES: usize = 300;

#[derive(Clone, Default)]
pub struct DiagLog(Arc<Mutex<Vec<String>>>);

impl DiagLog {
    pub async fn push(&self, line: impl Into<String>) {
        let mut lines = self.0.lock().await;
        lines.push(line.into());
        if lines.len() > MAX_LINES {
            let excess = lines.len() - MAX_LINES;
            lines.drain(0..excess);
        }
    }

    pub async fn clear(&self) {
        self.0.lock().await.clear();
    }

    pub async fn dump(&self) -> String {
        let lines = self.0.lock().await;
        if lines.is_empty() {
            "Nenhum log nativo registrado nesta sessão ainda.".to_string()
        } else {
            lines.join("\n")
        }
    }
}
