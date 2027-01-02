import {
  dbToGain,
  monitorChainPlan,
  nightSettings,
  type MonitorAudioConfig,
} from './monitorAudio';

export interface MonitorChain {
  input: AudioNode;
  output: AudioNode;
  /** Aplica a configuração sem refazer o áudio (chamado a cada ajuste). */
  apply: (config: MonitorAudioConfig, zeroLatency: boolean) => void;
}

const SMOOTH = 0.02;

/**
 * Equalizador de 3 bandas (graves, médios, agudos) e Modo Noite (compressor + ganho de compensação),
 * na ordem EQ → Noite. Fica só no caminho do monitor: a gravação sai antes daqui.
 */
export function createMonitorChain(ctx: AudioContext): MonitorChain {
  const low = ctx.createBiquadFilter();
  low.type = 'lowshelf';
  low.frequency.value = 120;

  const mid = ctx.createBiquadFilter();
  mid.type = 'peaking';
  mid.frequency.value = 1000;
  mid.Q.value = 0.9;

  const high = ctx.createBiquadFilter();
  high.type = 'highshelf';
  high.frequency.value = 6000;

  const night = ctx.createDynamicsCompressor();
  const makeup = ctx.createGain();
  const output = ctx.createGain();

  low.connect(mid);
  mid.connect(high);
  high.connect(output);
  night.connect(makeup);
  makeup.connect(output);

  // O compressor só entra no caminho quando o Modo Noite está ligado: desligado, não atrasa nada.
  let nightInPath = false;

  return {
    input: low,
    output,
    apply(config, zeroLatency) {
      const plan = monitorChainPlan(config, zeroLatency);
      const now = ctx.currentTime;
      low.gain.setTargetAtTime(plan.eq ? config.eqLowDb : 0, now, SMOOTH);
      mid.gain.setTargetAtTime(plan.eq ? config.eqMidDb : 0, now, SMOOTH);
      high.gain.setTargetAtTime(plan.eq ? config.eqHighDb : 0, now, SMOOTH);

      if (plan.night) {
        const s = nightSettings(config.nightLevel);
        night.threshold.setTargetAtTime(s.thresholdDb, now, SMOOTH);
        night.knee.setTargetAtTime(s.kneeDb, now, SMOOTH);
        night.ratio.setTargetAtTime(s.ratio, now, SMOOTH);
        night.attack.setTargetAtTime(s.attackSec, now, SMOOTH);
        night.release.setTargetAtTime(s.releaseSec, now, SMOOTH);
        makeup.gain.setTargetAtTime(dbToGain(s.makeupDb), now, SMOOTH);
      }
      if (plan.night !== nightInPath) {
        high.disconnect();
        high.connect(plan.night ? night : output);
        nightInPath = plan.night;
      }
    },
  };
}
