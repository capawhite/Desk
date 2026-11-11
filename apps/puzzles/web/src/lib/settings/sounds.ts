export type SoundKind = "move" | "wrong" | "solved" | "takeback" | "next";

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio(): AudioContext | null {
  try {
    const Ctor =
      typeof window !== "undefined"
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!Ctor) return null;
    if (!ctx) ctx = new Ctor();
    return ctx;
  } catch {
    return null;
  }
}

function noiseBuffer(ac: AudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ac.sampleRate) return noise;
  const length = Math.floor(ac.sampleRate * 1.2);
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i += 1) {
    // Brown-ish noise: warmer than white, less hissy than pink.
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 3.2;
  }
  noise = buffer;
  return buffer;
}

function env(gain: GainNode, start: number, peak: number, attack: number, hold: number, release: number) {
  const g = gain.gain;
  g.cancelScheduledValues(start);
  g.setValueAtTime(0.0001, start);
  g.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + attack);
  g.setValueAtTime(Math.max(0.0002, peak), start + attack + hold);
  g.exponentialRampToValueAtTime(0.0001, start + attack + hold + release);
}

function tone(
  ac: AudioContext,
  dest: AudioNode,
  start: number,
  freq: number,
  peak: number,
  attack: number,
  hold: number,
  release: number,
) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  const filter = ac.createBiquadFilter();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, start);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(Math.min(2400, freq * 4.2), start);
  filter.Q.value = 0.7;
  env(gain, start, peak, attack, hold, release);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(start);
  osc.stop(start + attack + hold + release + 0.03);
}

function rustle(
  ac: AudioContext,
  dest: AudioNode,
  start: number,
  peak: number,
  freq: number,
  q: number,
  attack: number,
  release: number,
) {
  const source = ac.createBufferSource();
  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  source.buffer = noiseBuffer(ac);
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(freq, start);
  filter.Q.value = q;
  env(gain, start, peak, attack, 0.01, release);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  source.start(start);
  source.stop(start + attack + release + 0.04);
}

function play(kind: SoundKind, ac: AudioContext) {
  const master = ac.createGain();
  const air = ac.createBiquadFilter();
  air.type = "lowpass";
  air.Q.value = 0.55;
  master.gain.value = 0.9;
  air.connect(master);
  master.connect(ac.destination);

  const t = ac.currentTime + 0.01;

  if (kind === "move") {
    air.frequency.value = 1800;
    rustle(ac, air, t, 0.16, 920, 1.1, 0.004, 0.07);
    tone(ac, air, t, 168, 0.045, 0.004, 0.01, 0.11);
    return;
  }

  if (kind === "wrong") {
    air.frequency.value = 700;
    rustle(ac, air, t, 0.12, 240, 0.8, 0.006, 0.16);
    tone(ac, air, t, 92, 0.07, 0.008, 0.04, 0.22);
    return;
  }

  if (kind === "solved") {
    air.frequency.value = 2600;
    rustle(ac, air, t, 0.04, 1600, 0.7, 0.01, 0.12);
    tone(ac, air, t, 330, 0.03, 0.03, 0.12, 0.7);
    tone(ac, air, t + 0.02, 415, 0.024, 0.04, 0.14, 0.75);
    tone(ac, air, t + 0.04, 494, 0.018, 0.05, 0.16, 0.8);
    return;
  }

  if (kind === "takeback") {
    air.frequency.value = 1400;
    rustle(ac, air, t, 0.08, 640, 0.85, 0.008, 0.1);
    tone(ac, air, t, 196, 0.03, 0.008, 0.02, 0.14);
    return;
  }

  air.frequency.value = 2000;
  tone(ac, air, t, 349, 0.02, 0.02, 0.04, 0.22);
  tone(ac, air, t + 0.03, 440, 0.016, 0.03, 0.05, 0.24);
}

export function unlockAudio() {
  const ac = audio();
  if (!ac) return;
  void ac.resume().catch(() => undefined);
}

export function playSound(kind: SoundKind, enabled: boolean) {
  if (!enabled) return;
  const ac = audio();
  if (!ac) return;
  void ac.resume().then(() => play(kind, ac)).catch(() => undefined);
}
