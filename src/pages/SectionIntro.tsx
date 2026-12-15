import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Keyboard } from 'lucide-react';
import { getTest } from '../content/loader';
import { SECTION_INFO, isSection, type Section } from '../sections';
import { getSectionSummary, startAttempt, type Attempt, type Mode } from '../storage/db';
import { formatClock } from '../exam/useCountdown';
import { NotFound } from './NotFound';
import { SoundCheck } from '../exam/SoundCheck';
import { MicCheck } from '../exam/MicCheck';

const RULES: Record<Section, string[]> = {
  listening: [
    'There are 4 parts and 40 questions. In Exam mode you hear each recording ONCE only: it cannot be paused or replayed. Only the volume can be changed.',
    'The recording moves on to the next part automatically.',
    'You have 2 minutes at the end to check your answers. Your answers are then submitted automatically.',
  ],
  reading: [
    'There are 3 passages and 40 questions.',
    'You have 60 minutes. There is no extra time to transfer answers.',
    'Select text in a passage to highlight it or add a note.',
  ],
  writing: [
    'There are 2 tasks. You have 60 minutes in total.',
    'Spend about 20 minutes on Task 1 (at least 150 words) and 40 minutes on Task 2 (at least 250 words).',
  ],
  speaking: [
    'The test lasts 11–14 minutes and has 3 parts. An examiner voice asks the questions; each answer is recorded separately.',
    'Part 1: short questions about yourself (4–5 minutes). Part 2: a topic card, 1 minute to prepare with notes, then speak for 1 to 2 minutes. Part 3: a discussion (4–5 minutes).',
    'Answer when the recording starts, then press “I’ve finished”. You can ask the examiner to repeat a question in Parts 1 and 3.',
  ],
};

/** Exam duration in seconds for a new attempt. */
const DURATION: Record<Section, number> = { listening: 32 * 60, reading: 60 * 60, writing: 60 * 60, speaking: 14 * 60 };

export function SectionIntro() {
  const { testId = '', section } = useParams();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('exam');
  const [resume, setResume] = useState<Attempt | undefined>();
  const [soundOk, setSoundOk] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const test = getTest(testId);
  const valid = !!test && isSection(section) && test.sections.includes(section);

  useEffect(() => {
    if (valid) getSectionSummary(testId, section as Section).then((s) => setResume(s.inProgress));
  }, [valid, testId, section]);

  if (!valid) return <NotFound />;
  const sec = section as Section;
  const { label, icon: Icon, duration } = SECTION_INFO[sec];

  const enterFullscreen = () => {
    document.documentElement.requestFullscreen?.().catch(() => { /* not allowed: carry on */ });
  };

  const start = async () => {
    enterFullscreen();
    const a = await startAttempt(testId, sec, mode, DURATION[sec]);
    navigate(`/exam/${testId}/${sec}?attempt=${a.id}`);
  };

  const doResume = () => {
    enterFullscreen();
    navigate(`/exam/${testId}/${sec}?attempt=${resume!.id}`);
  };

  return (
    <div className="max-w-[70ch]">
      <Link to="/" className="inline-flex items-center gap-1 text-sm text-muted hover:text-text">
        <ArrowLeft size={16} aria-hidden="true" /> All tests
      </Link>
      <div className="mt-4 flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-lg bg-accent-soft text-accent">
          <Icon size={24} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-bold">{label}</h1>
          <p className="text-sm text-muted">{test!.title} · {duration}</p>
        </div>
      </div>

      {resume && (
        <div className="mt-6 rounded-xl border-2 border-accent bg-accent-soft p-4">
          <p className="font-bold">You have an attempt in progress</p>
          <p className="text-sm">
            {resume.mode === 'practice' ? 'Practice' : 'Exam'} mode · {formatClock(resume.remainingSec ?? 0)} left · saved{' '}
            {new Date(resume.updatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
          <button type="button" onClick={doResume} className="mt-3 rounded-lg bg-accent px-5 py-2 font-bold text-on-accent">Resume test</button>
        </div>
      )}

      <h2 className="mt-8 font-bold">Instructions</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {RULES[sec].map((r) => <li key={r}>{r}</li>)}
      </ul>

      <details className="mt-4 rounded-lg border border-border bg-surface p-3 text-sm">
        <summary className="inline-flex cursor-pointer items-center gap-2 font-bold"><Keyboard size={16} aria-hidden="true" /> Keyboard shortcuts</summary>
        <ul className="mt-2 space-y-1">
          <li><kbd className="rounded border border-border px-1">Alt</kbd> + <kbd className="rounded border border-border px-1">→</kbd> next question, <kbd className="rounded border border-border px-1">Alt</kbd> + <kbd className="rounded border border-border px-1">←</kbd> previous question</li>
          <li><kbd className="rounded border border-border px-1">Alt</kbd> + <kbd className="rounded border border-border px-1">F</kbd> mark the current question for review</li>
          <li><kbd className="rounded border border-border px-1">Tab</kbd> moves through answers; arrow keys change a choice; <kbd className="rounded border border-border px-1">Shift</kbd> + arrows select text to highlight</li>
        </ul>
      </details>

      <fieldset className="mt-8">
        <legend className="font-bold">Mode {resume && <span className="font-normal text-muted">(for a new attempt)</span>}</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <ModeOption value="exam" current={mode} onChange={setMode} title="Exam"
            text={sec === 'speaking' ? 'Real test conditions: questions are spoken only, and the Part 2 talk lasts at least one minute.' : 'Real test conditions. No pause, results at the end.'} />
          <ModeOption value="practice" current={mode} onChange={setMode} title="Practice"
            text={{
              listening: 'Pause, replay any part and check answers as you go. The score is marked as Practice.',
              reading: 'Pause and check answers as you go. The score is marked as Practice.',
              writing: 'Pause the timer when you need to. The score is marked as Practice.',
              speaking: 'Questions shown as text, live transcript, and restart an answer at any time. The score is marked as Practice.',
            }[sec]} />
        </div>
      </fieldset>

      {sec === 'listening' && <SoundCheck confirmed={soundOk} onConfirm={setSoundOk} />}
      {sec === 'speaking' && <MicCheck onReady={setMicOk} />}

      <button type="button" onClick={start} disabled={(sec === 'listening' && !soundOk) || (sec === 'speaking' && !micOk)}
        className={`mt-6 rounded-lg px-6 py-3 font-bold disabled:cursor-not-allowed disabled:opacity-50 ${resume ? 'border border-border bg-surface' : 'bg-accent text-on-accent'}`}>
        {resume ? 'Start a new attempt' : 'Start test'}
      </button>
      {sec === 'listening' && !soundOk && <p className="mt-2 text-sm text-muted">Complete the sound check to start.</p>}
      {sec === 'speaking' && !micOk && <p className="mt-2 text-sm text-muted">Complete the microphone check to start.</p>}
      {resume && <p className="mt-2 text-sm text-muted">Starting again discards the attempt in progress.</p>}
    </div>
  );
}

function ModeOption({ value, current, onChange, title, text }: {
  value: Mode; current: Mode; onChange: (m: Mode) => void; title: string; text: string;
}) {
  const checked = value === current;
  return (
    <label className={`flex cursor-pointer gap-3 rounded-lg border p-4 ${checked ? 'border-accent bg-accent-soft' : 'border-border bg-surface'}`}>
      <input type="radio" name="mode" value={value} checked={checked} onChange={() => onChange(value)} className="mt-1 accent-[var(--c-accent)]" />
      <span>
        <span className="font-bold">{title}</span>
        <span className="block text-sm text-muted">{text}</span>
      </span>
    </label>
  );
}
