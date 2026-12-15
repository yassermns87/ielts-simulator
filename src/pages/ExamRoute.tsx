import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { getTest, loadSectionFile } from '../content/loader';
import { ListeningSection, ReadingSection, SpeakingSection, WritingSection } from '../content/schema';
import { SpeakingExam } from '../sections/speaking/SpeakingExam';
import { WritingExam } from '../sections/writing/WritingExam';
import { isSection } from '../sections';
import { getAttempt, type Attempt } from '../storage/db';
import { ExamLoadError, ReadingExam } from '../sections/reading/ReadingExam';
import { ListeningExam } from '../sections/listening/ListeningExam';

type Loaded =
  | { kind: 'reading'; attempt: Attempt; data: ReadingSection; title: string }
  | { kind: 'listening'; attempt: Attempt; data: ListeningSection; title: string }
  | { kind: 'writing'; attempt: Attempt; data: WritingSection; title: string }
  | { kind: 'speaking'; attempt: Attempt; data: SpeakingSection; title: string }
  | { kind: 'error'; message: string };

/** Full-screen exam, outside the site frame. Loads the attempt and the section content. */
export function ExamRoute() {
  const { testId = '', section } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const attemptId = params.get('attempt');
  const [state, setState] = useState<Loaded | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const test = getTest(testId);
      if (!test || !isSection(section) || !test.sections.includes(section)) {
        return setState({ kind: 'error', message: 'This test section is not available.' });
      }
      const attempt = attemptId ? await getAttempt(attemptId) : undefined;
      if (!attempt || attempt.testId !== testId || attempt.section !== section) {
        return setState({ kind: 'error', message: 'No attempt in progress. Start the test from its instructions page.' });
      }
      if (attempt.status === 'submitted') return navigate(`/result/${attempt.id}`, { replace: true });
      const raw = await loadSectionFile(testId, section);
      const invalid = { kind: 'error' as const, message: 'This test file is invalid. Check it on the Content review page.' };
      if (section === 'reading') {
        const parsed = ReadingSection.safeParse(raw);
        if (alive) setState(parsed.success ? { kind: 'reading', attempt, data: parsed.data, title: test.title } : invalid);
      } else if (section === 'listening') {
        const parsed = ListeningSection.safeParse(raw);
        if (alive) setState(parsed.success ? { kind: 'listening', attempt, data: parsed.data, title: test.title } : invalid);
      } else if (section === 'writing') {
        const parsed = WritingSection.safeParse(raw);
        if (alive) setState(parsed.success ? { kind: 'writing', attempt, data: parsed.data, title: test.title } : invalid);
      } else {
        const parsed = SpeakingSection.safeParse(raw);
        if (alive) setState(parsed.success ? { kind: 'speaking', attempt, data: parsed.data, title: test.title } : invalid);
      }
    })();
    return () => { alive = false; };
  }, [testId, section, attemptId, navigate]);

  if (!state) return <p className="p-6 text-muted">Loading…</p>;
  if (state.kind === 'error') return <ExamLoadError message={state.message} back={`/test/${testId}/${section}`} />;
  if (state.kind === 'speaking') return <SpeakingExam attempt={state.attempt} data={state.data} testTitle={state.title} />;
  if (state.kind === 'listening') return <ListeningExam attempt={state.attempt} data={state.data} testTitle={state.title} />;
  if (state.kind === 'writing') return <WritingExam attempt={state.attempt} data={state.data} testTitle={state.title} />;
  return <ReadingExam attempt={state.attempt} data={state.data} testTitle={state.title} />;
}
