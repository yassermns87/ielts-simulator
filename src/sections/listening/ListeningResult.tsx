import { useEffect, useRef, useState } from 'react';
import { Headphones, Play, X } from 'lucide-react';
import type { ListeningSection } from '../../content/schema';
import type { Attempt } from '../../storage/db';
import { ObjectiveResult, type ResultPart } from '../shared/ObjectiveResult';
import { useVolume } from '../../exam/volume';

/** Listening result: the shared correction, with the transcript and a player to replay a part. */
export function ListeningResult({ attempt, data, testTitle }: { attempt: Attempt; data: ListeningSection; testTitle: string }) {
  const [replay, setReplay] = useState<number | null>(null);
  const [volume] = useVolume();
  const audioRef = useRef<HTMLAudioElement>(null);
  const parts: ResultPart[] = data.parts.map((p) => ({ ...p, text: p.transcript, textLabel: 'Transcript' }));
  const duration = data.parts.length ? data.durationMinutes * 60 + data.reviewMinutes * 60 : 0;

  useEffect(() => {
    const a = audioRef.current;
    if (!a || replay === null) return;
    const audio = data.parts[replay].audio!;
    a.volume = volume;
    a.src = `/content/tests/${attempt.testId}/${audio.src}`;
    a.onloadedmetadata = () => {
      a.currentTime = audio.start ?? 0;
      void a.play().catch(() => {});
    };
    a.ontimeupdate = () => {
      if (audio.end !== undefined && a.currentTime >= audio.end) a.pause();
    };
  }, [replay, data, attempt.testId, volume]);

  return (
    <div className={replay !== null ? 'pb-24' : ''}>
      <ObjectiveResult attempt={attempt} parts={parts} section="listening" icon={Headphones}
        testTitle={testTitle} durationSec={duration}
        partTools={(pi) => data.parts[pi].audio ? (
          <button type="button" onClick={() => setReplay(pi)}
            className="ml-2 mt-2 inline-flex items-center gap-1 rounded-md border border-border px-3 py-1 text-sm font-bold hover:bg-surface-2">
            <Play size={14} aria-hidden="true" /> Replay {data.parts[pi].title}
          </button>
        ) : null} />

      <div role="region" aria-label="Replay" className={`fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.12)] ${replay === null ? 'hidden' : ''}`}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
          <Headphones size={18} aria-hidden="true" className="text-accent" />
          <span className="font-bold">{replay !== null ? data.parts[replay].title : ''}</span>
          <audio ref={audioRef} controls className="min-w-64 flex-1" />
          <button type="button" aria-label="Close player" onClick={() => { audioRef.current?.pause(); setReplay(null); }}
            className="grid size-9 place-items-center rounded-lg border border-border">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
