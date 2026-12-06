/** MediaStream da live com os acessos extras usados pelo encoder direto. */
export type BroadcastStream = MediaStream & {
  broadcastCanvas?: HTMLCanvasElement;
  renderBroadcastFrame?: () => void;
  releaseBroadcast?: () => void;
};

export interface LiveMixSource {
  track: MediaStreamTrack;
  gain: number;
  delaySec?: number;
}

/**
 * Mixer estéreo 48 kHz exclusivo da live. Reavalia as fontes continuamente, então placa,
 * áudio da tela e microfone entram na transmissão mesmo que sejam ligados depois do início.
 */
export function createLiveAudioMix(
  getSources: () => LiveMixSource[]
): { track: MediaStreamTrack; stop: () => void } | null {
  if (typeof AudioContext === 'undefined') return null;
  const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  const destination = ctx.createMediaStreamDestination();
  destination.channelCount = 2;
  destination.channelCountMode = 'explicit';
  destination.channelInterpretation = 'speakers';
  const nodes = new Map<
    string,
    { source: MediaStreamAudioSourceNode; delay: DelayNode; gain: GainNode }
  >();

  const sync = () => {
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const wanted = new Map(
      getSources()
        .filter((s) => s.track.readyState === 'live')
        .map((s) => [s.track.id, s])
    );
    nodes.forEach((node, id) => {
      if (wanted.has(id)) return;
      node.source.disconnect();
      node.delay.disconnect();
      node.gain.disconnect();
      nodes.delete(id);
    });
    wanted.forEach((item, id) => {
      let node = nodes.get(id);
      if (!node) {
        const source = ctx.createMediaStreamSource(new MediaStream([item.track]));
        const delay = ctx.createDelay(2);
        const gain = ctx.createGain();
        source.connect(delay);
        delay.connect(gain);
        gain.connect(destination);
        node = { source, delay, gain };
        nodes.set(id, node);
      }
      node.gain.gain.value = item.gain;
      node.delay.delayTime.value = item.delaySec ?? 0;
    });
  };

  sync();
  const timer = window.setInterval(sync, 250);
  const track = destination.stream.getAudioTracks()[0];
  return {
    track,
    stop: () => {
      window.clearInterval(timer);
      track.stop();
      void ctx.close().catch(() => undefined);
    },
  };
}
