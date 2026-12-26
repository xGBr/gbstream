//! Telemetria real do computador (CPU e RAM) para o overlay de performance.
//!
//! No Windows o uso de CPU vem de `GetSystemTimes` (variação de tempo ocioso/kernel/usuário entre
//! duas leituras). A biblioteca `sysinfo` usa contadores PDH e, quando o PDH falha, devolve 0%
//! de ociosidade, o que aparece como 100% de CPU falso. Nos outros sistemas continua o `sysinfo`.

use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

/// Leituras mais próximas que isto reaproveitam o último valor (a média ficaria instável).
const MIN_CPU_INTERVAL: Duration = Duration::from_millis(250);

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemMetrics {
    /// `None` até existir uma segunda leitura para calcular a média.
    pub cpu_percent: Option<f32>,
    pub cpu_cores: usize,
    pub cpu_model: String,
    pub memory_percent: f32,
    pub memory_used_mb: u64,
    pub memory_total_mb: u64,
    pub timestamp_ms: u64,
}

/// Tempos acumulados do processador, em unidades de 100 ns.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[cfg_attr(not(windows), allow(dead_code))]
pub struct CpuTimes {
    pub idle: u64,
    /// No Windows o tempo de kernel já inclui o tempo ocioso.
    pub kernel: u64,
    pub user: u64,
}

/// Uso de CPU (0 a 100) entre duas leituras de `CpuTimes`. `None` se nada mudou ou o contador voltou.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn cpu_percent_between(prev: CpuTimes, now: CpuTimes) -> Option<f32> {
    let idle = now.idle.checked_sub(prev.idle)?;
    let kernel = now.kernel.checked_sub(prev.kernel)?;
    let user = now.user.checked_sub(prev.user)?;
    let total = kernel.checked_add(user)?;
    if total == 0 {
        return None;
    }
    let busy = total.saturating_sub(idle);
    Some((busy as f64 / total as f64 * 100.0).clamp(0.0, 100.0) as f32)
}

#[cfg(windows)]
mod win {
    use super::CpuTimes;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct FileTime {
        low: u32,
        high: u32,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetSystemTimes(idle: *mut FileTime, kernel: *mut FileTime, user: *mut FileTime) -> i32;
    }

    fn to_u64(t: FileTime) -> u64 {
        (u64::from(t.high) << 32) | u64::from(t.low)
    }

    pub fn read_cpu_times() -> Option<CpuTimes> {
        let mut idle = FileTime::default();
        let mut kernel = FileTime::default();
        let mut user = FileTime::default();
        // SAFETY: os três ponteiros apontam para variáveis locais válidas durante a chamada.
        let ok = unsafe { GetSystemTimes(&mut idle, &mut kernel, &mut user) };
        if ok == 0 {
            return None;
        }
        Some(CpuTimes {
            idle: to_u64(idle),
            kernel: to_u64(kernel),
            user: to_u64(user),
        })
    }
}

struct Sampler {
    sys: sysinfo::System,
    /// Modelo e núcleos não mudam durante a execução: calculados uma vez na abertura.
    cpu_model: String,
    cpu_cores: usize,
    #[cfg(windows)]
    last_times: Option<CpuTimes>,
    last_cpu: Option<f32>,
    last_cpu_at: Instant,
    /// Fora do Windows: a primeira leitura do sysinfo ainda não tem média.
    #[cfg(not(windows))]
    warmed_up: bool,
}

impl Sampler {
    fn new() -> Self {
        let mut sys = sysinfo::System::new();
        sys.refresh_memory();
        // Preenche a lista de CPUs (modelo e núcleos); no Windows o uso NÃO sai daqui (ver GetSystemTimes)
        sys.refresh_cpu_all();
        let cpu_model = sys
            .cpus()
            .first()
            .map(|c| c.brand().trim().to_string())
            .filter(|b| !b.is_empty())
            .unwrap_or_else(|| "CPU".to_string());
        let cpu_cores = sys.cpus().len().max(
            std::thread::available_parallelism()
                .map(|n| n.get())
                .unwrap_or(1),
        );
        Self {
            sys,
            cpu_model,
            cpu_cores,
            #[cfg(windows)]
            last_times: win::read_cpu_times(),
            last_cpu: None,
            last_cpu_at: Instant::now(),
            #[cfg(not(windows))]
            warmed_up: false,
        }
    }

    fn sample_cpu(&mut self) -> Option<f32> {
        if self.last_cpu_at.elapsed() < MIN_CPU_INTERVAL {
            return self.last_cpu;
        }
        #[cfg(windows)]
        {
            let now = win::read_cpu_times()?;
            if let Some(prev) = self.last_times {
                if let Some(percent) = cpu_percent_between(prev, now) {
                    self.last_cpu = Some(percent);
                }
            }
            self.last_times = Some(now);
        }
        #[cfg(not(windows))]
        {
            self.sys.refresh_cpu_all();
            if self.warmed_up {
                self.last_cpu = Some(self.sys.global_cpu_usage().clamp(0.0, 100.0));
            }
            self.warmed_up = true;
        }
        self.last_cpu_at = Instant::now();
        self.last_cpu
    }
}

fn sampler() -> &'static Mutex<Sampler> {
    static SAMPLER: OnceLock<Mutex<Sampler>> = OnceLock::new();
    SAMPLER.get_or_init(|| Mutex::new(Sampler::new()))
}

/// Cria o amostrador na abertura do app, para a primeira leitura da tela já ter uma média.
pub fn prime() {
    let _ = sampler();
}

/// Lê CPU e RAM reais. O uso de CPU é a média desde a leitura anterior; antes disso vem `null`.
#[tauri::command]
pub fn get_system_metrics() -> Result<SystemMetrics, String> {
    let mut s = sampler()
        .lock()
        .map_err(|_| "Falha ao ler métricas do sistema.".to_string())?;
    let cpu_percent = s.sample_cpu();
    s.sys.refresh_memory();
    let total = s.sys.total_memory();
    let used = s.sys.used_memory();
    let memory_percent = if total > 0 {
        (used as f64 / total as f64 * 100.0) as f32
    } else {
        0.0
    };
    let cpu_model = s.cpu_model.clone();
    let cpu_cores = s.cpu_cores;
    let timestamp_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok(SystemMetrics {
        cpu_percent,
        cpu_cores,
        cpu_model,
        memory_percent,
        memory_used_mb: used / (1024 * 1024),
        memory_total_mb: total / (1024 * 1024),
        timestamp_ms,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(idle: u64, kernel: u64, user: u64) -> CpuTimes {
        CpuTimes { idle, kernel, user }
    }

    #[test]
    fn cpu_ocioso_e_ocupado() {
        // 1000 unidades de relógio: kernel 700 (500 ociosas), user 300 -> 500 ocupadas = 50%
        let p = cpu_percent_between(t(0, 0, 0), t(500, 700, 300)).unwrap();
        assert!((p - 50.0).abs() < 0.01, "{p}");
        // tudo ocioso
        let p = cpu_percent_between(t(0, 0, 0), t(1000, 1000, 0)).unwrap();
        assert!(p.abs() < 0.01, "{p}");
        // nada ocioso
        let p = cpu_percent_between(t(0, 0, 0), t(0, 400, 600)).unwrap();
        assert!((p - 100.0).abs() < 0.01, "{p}");
    }

    #[test]
    fn cpu_sem_variacao_ou_contador_que_volta_nao_inventa_100() {
        assert_eq!(cpu_percent_between(t(5, 10, 10), t(5, 10, 10)), None);
        assert_eq!(cpu_percent_between(t(100, 200, 200), t(50, 100, 100)), None);
        // ociosidade maior que o total (leitura inconsistente) nunca passa de 0%
        let p = cpu_percent_between(t(0, 0, 0), t(900, 100, 0)).unwrap();
        assert!(p.abs() < 0.01, "{p}");
    }

    #[test]
    fn leitura_real_do_sistema_tem_memoria_e_cpu_valida() {
        let first = get_system_metrics().unwrap();
        assert!(first.memory_total_mb > 0);
        assert!(first.memory_percent > 0.0 && first.memory_percent <= 100.0);
        assert!(first.cpu_cores >= 1);
        std::thread::sleep(MIN_CPU_INTERVAL + Duration::from_millis(100));
        let second = get_system_metrics().unwrap();
        if let Some(cpu) = second.cpu_percent {
            assert!((0.0..=100.0).contains(&cpu), "{cpu}");
        }
    }
}
