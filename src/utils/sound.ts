import type { SoundPreset } from '../types/photobooth';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export interface SoundPlaybackOptions {
  volume?: number; // 0 to 100
  preset?: SoundPreset;
  customUrl?: string;
}

function playCustomAudio(url: string, volume: number): boolean {
  try {
    const audio = new Audio(url);
    audio.volume = Math.max(0, Math.min(1, volume / 100));
    audio.play().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function playCountdownBeep(
  isFinal = false,
  options: SoundPlaybackOptions = {}
): void {
  const volume = options.volume ?? 75;
  if (volume <= 0) return;

  if (options.customUrl && playCustomAudio(options.customUrl, volume)) {
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  const volScale = (volume / 100) * 0.18;
  const preset = options.preset || 'classic';

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  if (preset === 'chime') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isFinal ? 1046.5 : 659.25, ctx.currentTime);
  } else if (preset === 'pop') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isFinal ? 784 : 440, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(
      isFinal ? 1174 : 587,
      ctx.currentTime + 0.08
    );
  } else {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isFinal ? 880 : 587.33, ctx.currentTime);
  }

  gain.gain.setValueAtTime(0.001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.002, volScale), ctx.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(
    0.001,
    ctx.currentTime + (isFinal ? 0.28 : 0.16)
  );

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + (isFinal ? 0.3 : 0.18));
}

export function playShutterSound(options: SoundPlaybackOptions = {}): void {
  const volume = options.volume ?? 75;
  if (volume <= 0) return;

  if (options.customUrl && playCustomAudio(options.customUrl, volume)) {
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  const volScale = (volume / 100) * 0.32;
  const bufferSize = ctx.sampleRate * 0.12;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1800;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.max(0.002, volScale), ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  noise.start();
}

export function playSlotCompleteSound(volume = 75): void {
  if (volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const vol = (volume / 100) * 0.12;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(523.25, ctx.currentTime);
  osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08);
  gain.gain.setValueAtTime(vol, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.24);
}

export function playSessionCompleteSound(volume = 75): void {
  if (volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const vol = (volume / 100) * 0.14;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    const start = ctx.currentTime + idx * 0.08;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.24);
  });
}
