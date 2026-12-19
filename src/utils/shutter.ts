/** Preferência e som de "câmera fotográfica" ao tirar um print. O som é gerado na hora (sem arquivo). */
export const SHUTTER_SOUND_STORAGE_KEY = 'capiview.shutterSound';

/** O som vem ligado por padrão; só desliga se o usuário escolheu isso. */
export function isShutterSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(SHUTTER_SOUND_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setShutterSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SHUTTER_SOUND_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
}

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  return audioContext;
}

/** Toca "clique-claque" de obturador de câmera antiga. Falhas de áudio nunca atrapalham o print. */
export function playShutterSound(): void {
  if (!isShutterSoundEnabled()) return;
  try {
    const ac = getAudioContext();
    if (!ac) return;
    if (ac.state === 'suspended') void ac.resume();
    const t0 = ac.currentTime + 0.01;

    // Ruído curto e filtrado = o "clique" mecânico das lâminas
    const noise = ac.createBuffer(1, Math.ceil(ac.sampleRate * 0.12), ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const hit = (when: number, freq: number, gain: number, thumpHz: number) => {
      const src = ac.createBufferSource();
      src.buffer = noise;
      const band = ac.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = freq;
      band.Q.value = 0.9;
      const env = ac.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.exponentialRampToValueAtTime(gain, when + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
      src.connect(band).connect(env).connect(ac.destination);
      src.start(when);
      src.stop(when + 0.06);

      // Batida grave curta, o "corpo" da câmera
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(thumpHz, when);
      osc.frequency.exponentialRampToValueAtTime(thumpHz * 0.4, when + 0.05);
      const oenv = ac.createGain();
      oenv.gain.setValueAtTime(gain * 0.6, when);
      oenv.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
      osc.connect(oenv).connect(ac.destination);
      osc.start(when);
      osc.stop(when + 0.07);
    };

    hit(t0, 3200, 0.5, 220); // abre
    hit(t0 + 0.085, 2200, 0.4, 150); // fecha
  } catch {
    /* sem áudio disponível: só o efeito visual */
  }
}
