/**
 * Checks one section file and lists every problem found.
 * Errors block publication; warnings are shown on the review page only.
 * The validator never fills a gap: it only reports it.
 */
import { SECTION_SCHEMAS, type AnySection, type Group } from './schema.ts';
import { withinWordLimit } from './answers.ts';
import { findEvidence } from './evidence.ts';

export type Section = 'listening' | 'reading' | 'writing' | 'speaking';

export interface Problem {
  level: 'error' | 'warning';
  /** Where it is, for people: "Part 2 · Questions 14-19 · Q15". */
  where: string;
  message: string;
  /** JSON path of an `issues` entry, so the review page can mark it resolved. */
  issuePath?: (string | number)[];
}

export interface ValidationResult {
  data: AnySection | null;
  problems: Problem[];
  errorCount: number;
  warningCount: number;
}

const TF = ['TRUE', 'FALSE', 'NOT GIVEN'];
const YN = ['YES', 'NO', 'NOT GIVEN'];

export function groupNumbers(g: Group): number[] {
  if (g.type === 'chooseMany' || g.type === 'unsupported') return g.numbers;
  return g.questions.map((q) => q.number);
}

export function groupLabel(g: Group): string {
  const n = groupNumbers(g);
  if (n.length === 0) return 'Questions ?';
  return n.length === 1 ? `Question ${n[0]}` : `Questions ${Math.min(...n)}-${Math.max(...n)}`;
}

export function validateSection(section: Section, json: unknown): ValidationResult {
  const problems: Problem[] = [];
  const parsed = SECTION_SCHEMAS[section].safeParse(json);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      problems.push({ level: 'error', where: issue.path.join('.') || section, message: `Format: ${issue.message}` });
    }
    return finish(null, problems);
  }
  const data = parsed.data as AnySection;
  pushIssues(problems, data.issues, section, ['issues']);

  if (data.section === 'reading' || data.section === 'listening') {
    const seen = new Map<number, number>();
    data.parts.forEach((part, pi) => {
      const partWhere = part.title;
      pushIssues(problems, part.issues, partWhere, ['parts', pi, 'issues']);
      const source = data.section === 'reading' ? data.parts[pi].passage : (data.parts[pi] as { transcript?: string }).transcript;
      if (data.section === 'listening') {
        const lp = data.parts[pi];
        const audioFlagged = lp.issues?.some((m) => /audio/i.test(m));
        if (!lp.audio && !audioFlagged) problems.push({ level: 'error', where: partWhere, message: 'No audio file for this part.' });
        if (!lp.transcript) problems.push({ level: 'warning', where: partWhere, message: 'No transcript: evidence cannot be highlighted.' });
      }
      part.groups.forEach((g, gi) => {
        const base: (string | number)[] = ['parts', pi, 'groups', gi];
        checkGroup(g, `${partWhere} · ${groupLabel(g)}`, base, source, problems);
        for (const n of groupNumbers(g)) seen.set(n, (seen.get(n) ?? 0) + 1);
      });
    });
    const total = data.totalQuestions ?? 40;
    const missing: number[] = [];
    for (let n = 1; n <= total; n++) if (!seen.has(n)) missing.push(n);
    if (missing.length) problems.push({ level: 'error', where: section, message: `Missing question numbers: ${missing.join(', ')}.` });
    for (const [n, count] of seen) {
      if (count > 1) problems.push({ level: 'error', where: section, message: `Question ${n} appears ${count} times.` });
      if (n < 1 || n > total) problems.push({ level: 'error', where: section, message: `Question number ${n} is out of range.` });
    }
  }

  if (data.section === 'writing') {
    data.tasks.forEach((t, ti) => {
      const where = `Task ${t.number}`;
      pushIssues(problems, t.issues, where, ['tasks', ti, 'issues']);
      if (!t.prompt.trim()) problems.push({ level: 'error', where, message: 'Empty task prompt.' });
      if (t.number === 1 && t.figures.length === 0) problems.push({ level: 'error', where, message: 'Task 1 has no chart, table or diagram image.' });
    });
    if (data.tasks.length !== 2) problems.push({ level: 'error', where: 'writing', message: `Expected 2 tasks, found ${data.tasks.length}.` });
  }

  if (data.section === 'speaking') {
    if (data.part2.bullets.length === 0) problems.push({ level: 'error', where: 'Part 2', message: 'The cue card has no bullet points.' });
    if (!data.part2.closing) problems.push({ level: 'warning', where: 'Part 2', message: 'The cue card has no closing line ("and explain...").' });
  }

  return finish(data, problems);
}

function finish(data: AnySection | null, problems: Problem[]): ValidationResult {
  return {
    data,
    problems,
    errorCount: problems.filter((p) => p.level === 'error').length,
    warningCount: problems.filter((p) => p.level === 'warning').length,
  };
}

function pushIssues(problems: Problem[], issues: string[] | undefined, where: string, path: (string | number)[]) {
  issues?.forEach((message, i) => problems.push({ level: 'error', where, message, issuePath: [...path, i] }));
}

function checkGroup(g: Group, where: string, base: (string | number)[], source: string | undefined, problems: Problem[]) {
  pushIssues(problems, g.issues, where, [...base, 'issues']);
  if (g.type === 'unsupported') {
    problems.push({ level: 'error', where, message: 'Question type not recognised by the import: rewrite this group by hand.' });
    return;
  }

  const letters = 'options' in g ? new Set(g.options.map((o) => o.letter)) : null;

  if (g.type === 'chooseMany') {
    if (g.answers.length !== g.numbers.length) {
      problems.push({ level: 'error', where, message: `Expected ${g.numbers.length} answer letters, found ${g.answers.length}.` });
    }
    for (const a of g.answers) if (!letters!.has(a)) problems.push({ level: 'error', where, message: `Answer "${a}" is not one of the options.` });
    checkEvidence(g.evidence, source, where, problems);
    return;
  }

  if ((g.type === 'gap' || g.type === 'wordBank')) {
    for (const q of g.questions) {
      if (!g.template.includes(`[[${q.number}]]`)) problems.push({ level: 'error', where: `${where} · Q${q.number}`, message: 'The gap is not placed in the text.' });
    }
    for (const m of g.template.matchAll(/\[\[(\d+)\]\]/g)) {
      if (!g.questions.some((q) => q.number === Number(m[1]))) problems.push({ level: 'error', where, message: `Gap [[${m[1]}]] has no question.` });
    }
  }

  g.questions.forEach((q, qi) => {
    const qWhere = `${where} · Q${q.number}`;
    pushIssues(problems, q.issues, qWhere, [...base, 'questions', qi, 'issues']);
    if (q.answers.length === 0) {
      problems.push({ level: 'error', where: qWhere, message: 'No answer: the answer key does not give one.' });
    }
    if (g.type === 'tfng') for (const a of q.answers) if (!TF.includes(a)) problems.push({ level: 'error', where: qWhere, message: `"${a}" is not TRUE / FALSE / NOT GIVEN.` });
    if (g.type === 'ynng') for (const a of q.answers) if (!YN.includes(a)) problems.push({ level: 'error', where: qWhere, message: `"${a}" is not YES / NO / NOT GIVEN.` });
    if (g.type === 'mcq') {
      const opts = 'options' in q ? (q.options as { letter: string }[]) : [];
      const own = new Set(opts.map((o) => o.letter));
      for (const a of q.answers) if (!own.has(a)) problems.push({ level: 'error', where: qWhere, message: `Answer "${a}" is not one of the options.` });
    }
    if ((g.type === 'matching' || g.type === 'wordBank') && letters) {
      for (const a of q.answers) if (!letters.has(a)) problems.push({ level: 'error', where: qWhere, message: `Answer "${a}" is not one of the options.` });
    }
    if (g.type === 'gap') {
      for (const a of q.answers) {
        if (!withinWordLimit(a, g.wordLimit, g.allowNumber)) {
          problems.push({ level: 'error', where: qWhere, message: `Answer "${a}" breaks the word limit (${g.wordLimit} word(s)${g.allowNumber ? ' and/or a number' : ''}).` });
        }
      }
    }
    checkEvidence(q.evidence, source, qWhere, problems);
  });
}

function checkEvidence(evidence: string | undefined, source: string | undefined, where: string, problems: Problem[]) {
  if (!evidence) {
    problems.push({ level: 'warning', where, message: 'No evidence quote.' });
    return;
  }
  if (!source) return;
  const m = findEvidence(source, evidence);
  if (m.ranges.length === 0) problems.push({ level: 'error', where, message: 'Evidence quote not found in the text.' });
  else if (!m.complete) problems.push({ level: 'warning', where, message: 'Evidence quote only partly found in the text.' });
}
