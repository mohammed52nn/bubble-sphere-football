/**
 * Tiny interactive UI sounds, synthesized with the Web Audio API.
 * No audio files and no dependencies; everything fails silently when audio is unavailable.
 * The on/off choice is stored on this device only (localStorage `fb:sound`).
 */
export type SoundKind = "tap" | "open" | "close" | "refresh";

const KEY = "fb:sound";
const MIN_GAP_MS = 40;

let context: AudioContext | null = null;
let enabled: boolean | null = null;
let lastPlayedAt = 0;
let unlockArmed = false;
const listeners = new Set<() => void>();

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Ctor = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!Ctor) return null;
    context ??= new Ctor();
    if (context.state === "suspended") void context.resume();
    return context;
  } catch {
    return null;
  }
}

/** Browsers only start audio after a user gesture, so prepare it on the first touch. */
export function armAudioUnlock() {
  if (unlockArmed || typeof window === "undefined") return;
  unlockArmed = true;
  window.addEventListener("pointerdown", () => void audio(), { once: true, passive: true });
}

export function isSoundOn(): boolean {
  if (typeof window === "undefined") return true;
  if (enabled === null) {
    try {
      enabled = window.localStorage.getItem(KEY) !== "off";
    } catch {
      enabled = true;
    }
  }
  return enabled;
}

export function setSoundOn(on: boolean) {
  enabled = on;
  try {
    if (on) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, "off");
  } catch {
    /* storage unavailable: the choice lasts for this visit only */
  }
  listeners.forEach((listener) => listener());
  if (on) playSound("tap");
}

export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

interface Tone {
  from: number;
  to?: number;
  at?: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
}

function tone(ctx: AudioContext, t: Tone) {
  const start = ctx.currentTime + (t.at ?? 0);
  const end = start + t.duration;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = t.type ?? "sine";
  osc.frequency.setValueAtTime(t.from, start);
  if (t.to) osc.frequency.exponentialRampToValueAtTime(t.to, end);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(t.gain ?? 0.12, start + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, end);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(start);
  osc.stop(end + 0.02);
}

const SOUNDS: Record<SoundKind, Tone[]> = {
  // soft bubble "pop" when a bubble is pressed
  tap: [{ from: 520, to: 920, duration: 0.09, gain: 0.1 }],
  // two quick rising notes when a player profile opens
  open: [
    { from: 440, to: 660, duration: 0.12, gain: 0.11 },
    { from: 660, to: 990, at: 0.07, duration: 0.16, gain: 0.1 },
  ],
  // one falling note when it closes
  close: [{ from: 660, to: 330, duration: 0.14, gain: 0.09 }],
  // light double tick for refresh / shuffle
  refresh: [
    { from: 600, duration: 0.06, type: "triangle", gain: 0.08 },
    { from: 800, at: 0.07, duration: 0.07, type: "triangle", gain: 0.08 },
  ],
};

export function playSound(kind: SoundKind) {
  if (!isSoundOn()) return;
  const now = Date.now();
  if (now - lastPlayedAt < MIN_GAP_MS) return;
  lastPlayedAt = now;
  const ctx = audio();
  if (!ctx) return;
  try {
    SOUNDS[kind].forEach((t) => tone(ctx, t));
  } catch {
    /* sound is a bonus: never let it break the app */
  }
}
