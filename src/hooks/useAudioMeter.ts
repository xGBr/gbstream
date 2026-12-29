import { useEffect, type MutableRefObject } from 'react';
import { hasAudioMeterListeners, publishAudioMeterLevels } from '../utils/audioMeterStore';
import { INITIAL_AUDIO_METER_LEVELS } from '../utils/defaultState';
import { computeAudioMeterLevel, computeMasterMixLevel } from '../utils/studioLogic';

export interface AudioMeterRefs {
  hdmiAnalyser: MutableRefObject<AnalyserNode | null>;
  micAnalyser: MutableRefObject<AnalyserNode | null>;
  hdmiLimiter: MutableRefObject<DynamicsCompressorNode | null>;
  micLimiter: MutableRefObject<DynamicsCompressorNode | null>;
}

/** Medidor de áudio (VU) em tempo real: só roda com sinal HDMI ou microfone ativo e com barra visível na tela. */
export function useAudioMeter(
  hasSignal: boolean,
  hdmiMuted: boolean,
  micConfig: { enabled: boolean; muted: boolean },
  refs: AudioMeterRefs
): void {
  useEffect(() => {
    if (!hasSignal && !micConfig.enabled) {
      publishAudioMeterLevels(INITIAL_AUDIO_METER_LEVELS);
      return;
    }

    const hdmiBuf = new Float32Array(256);
    const micBuf = new Float32Array(256);

    const timer = window.setInterval(() => {
      // Sem nenhuma barra de áudio na tela (painel fechado, outra aba), não há o que medir
      if (document.hidden || !hasAudioMeterListeners()) return;
      const hdmiAn = refs.hdmiAnalyser.current;
      const micAn = refs.micAnalyser.current;
      if (!hdmiAn && !micAn) {
        publishAudioMeterLevels(INITIAL_AUDIO_METER_LEVELS);
        return;
      }

      let hdmiRes = { rmsPct: 0, peakPct: 0, db: -60, clipping: false };
      if (hdmiAn && !hdmiMuted) {
        hdmiAn.getFloatTimeDomainData(hdmiBuf);
        hdmiRes = computeAudioMeterLevel(hdmiBuf);
      }
      let micRes = { rmsPct: 0, peakPct: 0, db: -60, clipping: false };
      if (micAn && micConfig.enabled && !micConfig.muted) {
        micAn.getFloatTimeDomainData(micBuf);
        micRes = computeAudioMeterLevel(micBuf);
      }

      const masterRes = computeMasterMixLevel({
        hdmiPeakPct: hdmiRes.peakPct,
        hdmiDb: hdmiRes.db,
        hdmiMuted,
        micPeakPct: micRes.peakPct,
        micDb: micRes.db,
        micActive: micConfig.enabled,
        micMuted: micConfig.muted,
      });

      const hdmiRed = refs.hdmiLimiter.current ? Math.abs(refs.hdmiLimiter.current.reduction || 0) : 0;
      const micRed = refs.micLimiter.current ? Math.abs(refs.micLimiter.current.reduction || 0) : 0;

      publishAudioMeterLevels({
        hdmiPeakPct: hdmiRes.peakPct,
        hdmiRmsPct: hdmiRes.rmsPct,
        hdmiDb: hdmiRes.db,
        hdmiClipping: hdmiRes.clipping,
        micPeakPct: micRes.peakPct,
        micRmsPct: micRes.rmsPct,
        micDb: micRes.db,
        micClipping: micRes.clipping,
        masterPeakPct: masterRes.masterPeakPct,
        masterDb: masterRes.masterDb,
        masterClipping: masterRes.masterClipping,
        limiterReductionDb: Number(Math.max(hdmiRed, micRed).toFixed(1)),
        active: true,
      });
    }, 85);

    return () => window.clearInterval(timer);
  }, [hasSignal, hdmiMuted, micConfig.enabled, micConfig.muted, refs]);
}
