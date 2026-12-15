import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Mic, Play } from 'lucide-react';
import { AnswerRecorder, openMic, problemOf, transcriptionSupported, voicesReady, type MicProblem } from '../speaking/media';

/**
 * Speaking microphone check: level meter, a 3-second test recording to play back,
 * and what the browser supports (examiner voice, automatic transcription).
 */
export function MicCheck({ onReady }: { onReady: (ok: boolean) => void }) {
  const [problem, setProblem] = useState<MicProblem | null>(null);
  const [level, setLevel] = useState(0);
  const [active, setActive] = useState(false);
  const [recording, setRecording] = useState(false);
  const [testUrl, setTestUrl] = useState<string | null>(null);
  const [heard, setHeard] = useState(false);
  const [voice, setVoice] = useState<boolean | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const raf = useRef(0);

  useEffect(() => { void voicesReady().then(setVoice); }, []);
  useEffect(() => () => {
    cancelAnimationFrame(raf.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);
  useEffect(() => { onReady(active && heard); }, [active, heard, onReady]);

  const start = async () => {
    setProblem(null);
    try {
      const stream = await openMic();
      streamRef.current = stream;
      setActive(true);
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
        setLevel(Math.min(1, peak / 64));
        raf.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) {
      setProblem(problemOf(e));
      setActive(false);
    }
  };

  const recordTest = async () => {
    if (!streamRef.current) return;
    const rec = new AnswerRecorder(streamRef.current);
    setRecording(true);
    rec.start();
    await new Promise((r) => setTimeout(r, 3000));
    const { blob } = await rec.stop();
    setRecording(false);
    if (testUrl) URL.revokeObjectURL(testUrl);
    setTestUrl(URL.createObjectURL(blob));
  };

  return (
    <section aria-labelledby="mic-check" className="mt-8 rounded-xl border border-border bg-surface p-4">
      <h2 id="mic-check" className="flex items-center gap-2 font-bold"><Mic size={18} aria-hidden="true" /> Microphone check</h2>
      <p className="mt-1 text-sm text-muted">Your answers are recorded on this device, one track per question.</p>

      {!active && (
        <button type="button" onClick={start} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-4 py-2 font-bold">
          <Mic size={16} aria-hidden="true" /> Allow and test the microphone
        </button>
      )}

      {problem && (
        <div role="alert" className="mt-3 flex gap-2 rounded-lg border-2 border-wrong p-3">
          <AlertTriangle size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-wrong" />
          <div>
            <p className="font-bold text-wrong">Microphone not available</p>
            <p className="text-sm">{problem.message}</p>
            <button type="button" onClick={start} className="mt-2 rounded-md border border-border px-3 py-1 text-sm font-bold">Try again</button>
          </div>
        </div>
      )}

      {active && (
        <div className="mt-3 space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold">Input level</span>
            <span className="h-3 w-48 overflow-hidden rounded-full bg-surface-2" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
              <span className="block h-full bg-correct transition-[width] duration-75 motion-reduce:transition-none" style={{ width: `${Math.round(level * 100)}%` }} />
            </span>
            <span className="text-sm text-muted">Say a few words: the bar should move.</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={recordTest} disabled={recording} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-1.5 text-sm font-bold disabled:opacity-60">
              <Mic size={15} aria-hidden="true" /> {recording ? 'Recording 3 seconds…' : 'Record a 3-second test'}
            </button>
            {testUrl && (
              <span className="inline-flex items-center gap-2 text-sm">
                <Play size={15} aria-hidden="true" /> <audio controls src={testUrl} className="h-9" />
              </span>
            )}
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={heard} onChange={(e) => setHeard(e.target.checked)} className="size-4 accent-[var(--c-accent)]" />
            I can hear my voice clearly in the test recording
          </label>
        </div>
      )}

      <ul className="mt-4 space-y-1 border-t border-border pt-3 text-sm">
        <li className="flex items-center gap-2">
          {voice ? <CheckCircle2 size={15} className="text-correct" aria-hidden="true" /> : <AlertTriangle size={15} className="text-warn" aria-hidden="true" />}
          {voice === null ? 'Checking the examiner voice…' : voice ? 'Examiner voice available.' : 'No English voice in this browser: the questions will be shown as text.'}
        </li>
        <li className="flex items-center gap-2">
          {transcriptionSupported() ? <CheckCircle2 size={15} className="text-correct" aria-hidden="true" /> : <AlertTriangle size={15} className="text-warn" aria-hidden="true" />}
          {transcriptionSupported()
            ? 'Automatic transcription available (it uses your browser’s speech service).'
            : 'Automatic transcription is not available in this browser (use Chrome or Edge). You can type the transcripts after the test.'}
        </li>
      </ul>
    </section>
  );
}
