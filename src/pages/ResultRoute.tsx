import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { BookOpen } from 'lucide-react';
import { getTest, loadSectionFile } from '../content/loader';
import { ListeningSection, ReadingSection, SpeakingSection, WritingSection } from '../content/schema';
import { SpeakingResult } from '../sections/speaking/SpeakingResult';
import { WritingResult } from '../sections/writing/WritingResult';
import { getAttempt, type Attempt } from '../storage/db';
import { ObjectiveResult, type ResultPart } from '../sections/shared/ObjectiveResult';
import { ListeningResult } from '../sections/listening/ListeningResult';
import { Placeholder } from './Placeholder';

type Loaded =
  | { kind: 'reading'; attempt: Attempt; parts: ResultPart[]; title: string; duration: number }
  | { kind: 'listening'; attempt: Attempt; data: ListeningSection; title: string }
  | { kind: 'writing'; attempt: Attempt; data: WritingSection; title: string }
  | { kind: 'speaking'; attempt: Attempt; data: SpeakingSection; title: string }
  | { kind: 'error'; message: string };

export function ResultRoute() {
  const { attemptId = '' } = useParams();
  const [state, setState] = useState<Loaded | null>(null);

  useEffect(() => {
    (async () => {
      const attempt = await getAttempt(attemptId);
      if (!attempt) return setState({ kind: 'error', message: 'This attempt was not found on this device.' });
      if (attempt.status !== 'submitted') return setState({ kind: 'error', message: 'This attempt has not been submitted yet.' });
      const title = getTest(attempt.testId)?.title ?? attempt.testId;
      const raw = await loadSectionFile(attempt.testId, attempt.section).catch(() => null);
      const gone = { kind: 'error' as const, message: 'The test content is no longer available.' };
      if (attempt.section === 'reading') {
        const parsed = ReadingSection.safeParse(raw);
        if (!parsed.success) return setState(gone);
        const parts: ResultPart[] = parsed.data.parts.map((p) => ({ ...p, text: p.passage, textLabel: 'Passage' }));
        return setState({ kind: 'reading', attempt, parts, title, duration: parsed.data.durationMinutes * 60 });
      }
      if (attempt.section === 'listening') {
        const parsed = ListeningSection.safeParse(raw);
        if (!parsed.success) return setState(gone);
        return setState({ kind: 'listening', attempt, data: parsed.data, title });
      }
      if (attempt.section === 'writing') {
        const parsed = WritingSection.safeParse(raw);
        if (!parsed.success) return setState(gone);
        return setState({ kind: 'writing', attempt, data: parsed.data, title });
      }
      const parsed = SpeakingSection.safeParse(raw);
      if (!parsed.success) return setState(gone);
      setState({ kind: 'speaking', attempt, data: parsed.data, title });
    })();
  }, [attemptId]);

  if (!state) return <p className="text-muted">Loading…</p>;
  if (state.kind === 'error') return <Placeholder title="Result" text={state.message} />;
  if (state.kind === 'listening') return <ListeningResult attempt={state.attempt} data={state.data} testTitle={state.title} />;
  if (state.kind === 'writing') return <WritingResult attempt={state.attempt} data={state.data} testTitle={state.title} />;
  if (state.kind === 'speaking') return <SpeakingResult attempt={state.attempt} data={state.data} testTitle={state.title} />;
  return (
    <ObjectiveResult attempt={state.attempt} parts={state.parts} section="reading" icon={BookOpen}
      testTitle={state.title} durationSec={state.duration} />
  );
}
