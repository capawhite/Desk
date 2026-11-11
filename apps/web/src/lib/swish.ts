/** A short whoosh made in the browser. Nothing is uploaded. */
export function playSwish() {
  const audio = new AudioContext();
  const now = audio.currentTime;
  const duration = 0.62;
  const length = Math.floor(audio.sampleRate * duration);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    const t = i / length;
    const env = Math.sin(Math.PI * t) ** 1.2;
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const noise = audio.createBufferSource();
  noise.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 0.65;
  filter.frequency.setValueAtTime(280, now);
  filter.frequency.exponentialRampToValueAtTime(3200, now + duration * 0.72);
  const noiseGain = audio.createGain();
  noiseGain.gain.setValueAtTime(0.001, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.42, now + 0.07);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(audio.destination);
  noise.start(now);
  noise.stop(now + duration);

  const tone = audio.createOscillator();
  tone.type = "triangle";
  tone.frequency.setValueAtTime(420, now);
  tone.frequency.exponentialRampToValueAtTime(1680, now + 0.32);
  const toneGain = audio.createGain();
  toneGain.gain.setValueAtTime(0.001, now);
  toneGain.gain.exponentialRampToValueAtTime(0.14, now + 0.04);
  toneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
  tone.connect(toneGain);
  toneGain.connect(audio.destination);
  tone.start(now);
  tone.stop(now + 0.48);

  window.setTimeout(() => void audio.close(), 900);
}
