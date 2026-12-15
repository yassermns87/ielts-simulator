import { useState } from 'react';
import { Headphones, Play } from 'lucide-react';
import { playTestSound, useVolume, VolumeSlider } from './volume';

/** Listening sound check: set the volume, play a test sound, confirm it is heard. */
export function SoundCheck({ confirmed, onConfirm }: { confirmed: boolean; onConfirm: (ok: boolean) => void }) {
  const [volume, setVolume] = useVolume();
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const play = async () => {
    setError(null);
    setPlaying(true);
    try {
      await playTestSound(volume);
    } catch {
      setError('This browser could not play sound. Check that audio is allowed for this site.');
    } finally {
      setPlaying(false);
    }
  };

  return (
    <section aria-labelledby="sound-check" className="mt-8 rounded-xl border border-border bg-surface p-4">
      <h2 id="sound-check" className="flex items-center gap-2 font-bold"><Headphones size={18} aria-hidden="true" /> Sound check</h2>
      <p className="mt-1 text-sm text-muted">Put on your headphones, play the test sound and set a comfortable volume.</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <button type="button" onClick={play} disabled={playing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-4 py-2 font-bold disabled:opacity-60">
          <Play size={16} aria-hidden="true" /> {playing ? 'Playing…' : 'Play test sound'}
        </button>
        <VolumeSlider value={volume} onChange={setVolume} />
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-wrong">{error}</p>}
      <label className="mt-3 flex items-center gap-2">
        <input type="checkbox" checked={confirmed} onChange={(e) => onConfirm(e.target.checked)} className="size-4 accent-[var(--c-accent)]" />
        I can hear the sound clearly
      </label>
    </section>
  );
}
