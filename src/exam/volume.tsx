import { useState } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';

const KEY = 'hall40.volume';

/** Listening volume (0–1), shared by the sound check and the exam, remembered between sessions. */
export function useVolume(): [number, (v: number) => void] {
  const [v, setV] = useState(() => {
    const s = Number(localStorage.getItem(KEY));
    return localStorage.getItem(KEY) !== null && s >= 0 && s <= 1 ? s : 0.8;
  });
  const set = (x: number) => {
    const c = Math.min(1, Math.max(0, x));
    setV(c);
    localStorage.setItem(KEY, String(c));
  };
  return [v, set];
}

export function VolumeSlider({ value, onChange, className = '' }: { value: number; onChange: (v: number) => void; className?: string }) {
  const Icon = value === 0 ? VolumeX : value < 0.5 ? Volume1 : Volume2;
  return (
    <label className={`inline-flex items-center gap-2 text-sm font-bold ${className}`}>
      <Icon size={18} aria-hidden="true" />
      <span className="sr-only">Volume</span>
      <input type="range" min={0} max={100} step={5} value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        aria-valuetext={`${Math.round(value * 100)}%`}
        className="w-28 accent-[var(--c-accent)]" />
      <span className="w-9 tabular-nums text-muted">{Math.round(value * 100)}%</span>
    </label>
  );
}

/** Plays a short two-note chime through Web Audio at the chosen volume. */
export function playTestSound(volume: number): Promise<void> {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  const now = ctx.currentTime;
  [523.25, 659.25, 783.99].forEach((f, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    const t = now + i * 0.45;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.4 * volume, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.65);
  });
  return new Promise((ok) => setTimeout(() => { void ctx.close(); ok(); }, 1700));
}
