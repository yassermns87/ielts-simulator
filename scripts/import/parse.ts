/**
 * Turns the lines of one "Questions X-Y" block into a question group.
 * Rules: nothing is invented. When something is missing or uncertain,
 * an entry is added to `issues` so the review page shows it.
 */
import type { PdfImage, PdfItem, PdfLine } from '../lib/pdf-text.ts';
import type { Figure, Group, Option, Question } from '../../src/content/schema.ts';
import { expandVariants, normalizeAnswer, withinWordLimit } from '../../src/content/answers.ts';

// ---------------------------------------------------------------- lines

/** Page header/footer printed by the browser (date, URL, page count). */
export const isChrome = (l: PdfLine) => l.height <= 8.5;

export const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:?!])/g, '$1').trim();

/** Orders positions across pages: larger = later in the document. */
export const pos = (page: number, y: number) => page * 10000 + (10000 - y);

const isNumberItem = (it: PdfItem) => /^\d{1,2}$/.test(it.str.trim());
/** Question numbers inside the text are printed larger (13.5) than the text (11). */
export const isMarker = (it: PdfItem, from: number, to: number) =>
  it.h >= 12.9 && isNumberItem(it) && Number(it.str) >= from && Number(it.str) <= to;

export const markersOf = (l: PdfLine, from: number, to: number) =>
  l.items.filter((it) => isMarker(it, from, to)).map((it) => Number(it.str));

export function textOf(items: PdfItem[], from: number, to: number, { withGaps }: { withGaps: boolean }): string {
  return clean(
    items
      .map((it) => (isMarker(it, from, to) ? (withGaps ? `[[${Number(it.str)}]]` : '') : it.str.trim()))
      .filter(Boolean)
      .join(' '),
  );
}

/** An option label: a capital letter, or a lowercase roman numeral (list of headings). */
const isLetterItem = (it: PdfItem) => /^([A-Z]|[ivx]{1,5})\.?$/.test(it.str.trim());
/** "A B C D E F G": the letters of a list with no text (paragraphs, map labels). */
export const isLettersRow = (l: PdfLine) => /^([A-Z] ){2,}[A-Z]$/.test(l.text);
/** A line that starts with an option letter: "A going to a theme park." or "A. trees B. hills". */
export const isOptionLine = (l: PdfLine) => l.items.length > 0 && isLetterItem(l.items[0]) && l.items[0].x < 120;

/** Splits an option line into options; a line may hold several ("A. trees B. hills"). */
export function optionsOfLine(l: PdfLine): Option[] {
  const out: Option[] = [];
  for (const it of l.items) {
    const s = it.str.trim();
    if (!s) continue;
    if (isLetterItem(it)) out.push({ letter: s.replace(/\.$/, ''), text: '' });
    else if (out.length) out[out.length - 1].text = clean(`${out[out.length - 1].text} ${s}`);
  }
  return out;
}

const startsLikeContinuation = (s: string) => /^[a-z(,.;:)–-]/.test(s);
const endsSentence = (s: string) => /[.!?:;’”")]$/.test(s.trim());

// ---------------------------------------------------------------- answer key

export interface KeyRow {
  number: number;
  answer: string;
  evidence: string;
}

const joinParts = (parts: string[]) =>
  parts.reduce((acc, p) => (!acc ? p : /[A-Za-z0-9]-$/.test(acc) ? acc + p : `${acc} ${p}`), '');

/** Reads the 3-column table "# | Answer | Explanation" that ends each PDF. */
export function parseAnswerKey(lines: PdfLine[]): Map<number, KeyRow> {
  const rows = new Map<number, { number: number; a: string[]; e: string[] }>();
  let cur: { number: number; a: string[]; e: string[] } | null = null;
  for (const l of lines) {
    if (isChrome(l) || l.text === 'Answer Key' || l.items[0]?.str.trim() === '#') continue;
    for (const it of l.items) {
      const s = it.str.trim();
      if (!s) continue;
      if (it.x < 90 && /^\d{1,2}$/.test(s)) {
        cur = { number: Number(s), a: [], e: [] };
        rows.set(cur.number, cur);
      } else if (!cur) continue;
      else if (it.x < 190) cur.a.push(s);
      else cur.e.push(s);
    }
  }
  const out = new Map<number, KeyRow>();
  // Stray markdown asterisks ("Old Master**") come from the source page, not from the exam text.
  const noStars = (s: string) => clean(s.replace(/\*+/g, ''));
  for (const r of rows.values()) out.set(r.number, { number: r.number, answer: noStars(joinParts(r.a)), evidence: noStars(joinParts(r.e)) });
  return out;
}

// ---------------------------------------------------------------- segments

export interface Segment {
  from: number;
  to: number;
  header: PdfLine;
  lines: PdfLine[];
  /** Position range in the document, used to attach images. */
  start: number;
  end: number;
}

const QUESTIONS_HEADER = /^Questions?\s+(\d{1,2})(?:\s*(?:[-–]|to|and)\s*(\d{1,2}))?$/i;

export function splitSegments(lines: PdfLine[], endPos: number): Segment[] {
  const segs: Segment[] = [];
  for (const l of lines) {
    const m = l.height >= 14 ? l.text.match(QUESTIONS_HEADER) : null;
    if (m) {
      segs.push({ from: Number(m[1]), to: Number(m[2] ?? m[1]), header: l, lines: [], start: pos(l.page, l.y), end: endPos });
    } else if (segs.length && !isChrome(l)) {
      segs[segs.length - 1].lines.push(l);
    }
  }
  for (let i = 0; i < segs.length - 1; i++) segs[i].end = segs[i + 1].start;
  return segs;
}

// ---------------------------------------------------------------- groups

export interface GroupContext {
  key: Map<number, KeyRow>;
  images: PdfImage[];
  saveImage: (img: PdfImage, name: string) => string;
  section: 'listening' | 'reading';
}

const INSTRUCTION = /^(Complete|Choose|Write|Do the following|Look at|Label|Match|Classify|Answer|Use |NB|Which paragraph|Which section|Reading Passage|In boxes|TRUE|FALSE|YES|NO|NOT GIVEN|You may use|List of)/;

function wordLimitOf(instr: string): { wordLimit: number; allowNumber: boolean } | null {
  const N: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
  const allowNumber = /NUMBER/.test(instr);
  const m = instr.match(/\b(ONE|TWO|THREE|FOUR|FIVE)\s+WORDS?\b/);
  if (m) return { wordLimit: N[m[1]], allowNumber };
  if (/\bA NUMBER\b/.test(instr)) return { wordLimit: 1, allowNumber: true };
  return null;
}

type Kind = Group['type'];

function classify(instr: string): Kind {
  if (/\bTRUE\b.*\bif\b/s.test(instr) || /TRUE\s*\/?\s*FALSE/.test(instr) || (/\bA\s+TRUE\b/.test(instr) && /\bB\s+FALSE\b/.test(instr))) return 'tfng';
  if (/\bYES\b.*\bif\b/s.test(instr) || /YES\s*\/?\s*NO/.test(instr) || (/\bA\s+YES\b/.test(instr) && /\bB\s+NO\b/.test(instr))) return 'ynng';
  if (/Choose (TWO|THREE|FOUR) letters/i.test(instr)) return 'chooseMany';
  if (/list of (words|phrases|words and phrases|words\/phrases)|from the box/i.test(instr) && /Complete/i.test(instr)) return 'wordBank';
  if (/correct letter,?\s*A,\s*B/i.test(instr)) return 'mcq';
  if (/Which paragraph|Which section|Match|correct ending|correct heading|Label the (map|plan)|answers from the box|correct letter,?\s*[A-Z]\s*[-–]\s*[A-Z]|Choose (SIX|FIVE|FOUR|THREE|SEVEN) answers|list of (people|features|researchers|headings)/i.test(instr)) return 'matching';
  if (/Complete the|Label the (diagram|flow)/i.test(instr)) return 'gap';
  return 'unsupported';
}

function layoutOf(instr: string): 'form' | 'notes' | 'sentences' | 'summary' | 'table' | 'flowchart' | 'diagram' {
  if (/table/i.test(instr)) return 'table';
  if (/flow-?\s?chart/i.test(instr)) return 'flowchart';
  if (/form/i.test(instr)) return 'form';
  if (/sentences/i.test(instr)) return 'sentences';
  if (/summary/i.test(instr)) return 'summary';
  if (/diagram/i.test(instr)) return 'diagram';
  return 'notes';
}

function keyFor(ctx: GroupContext, n: number, issues: string[]): KeyRow | undefined {
  const row = ctx.key.get(n);
  if (!row || !row.answer) issues.push(`Q${n}: no answer in the answer key.`);
  return row;
}

function makeQuestion(ctx: GroupContext, n: number, prompt: string | undefined, answers: (row: KeyRow) => string[]): Question {
  const issues: string[] = [];
  const row = keyFor(ctx, n, issues);
  const q: Question = { number: n, answers: row?.answer ? answers(row) : [] };
  if (prompt) q.prompt = prompt;
  if (row?.evidence) q.evidence = row.evidence;
  if (issues.length) q.issues = issues;
  return q;
}

const letterAnswers = (row: KeyRow) => [row.answer.trim().toUpperCase().replace(/\.$/, '')];
const verdictAnswers = (row: KeyRow) => [row.answer.trim().toUpperCase()];

function figureFor(seg: Segment, ctx: GroupContext): Figure | undefined {
  const img = ctx.images.find((im) => {
    const p = pos(im.page, im.top);
    return p >= seg.start && p < seg.end;
  });
  if (!img) return undefined;
  const src = ctx.saveImage(img, `${ctx.section}-q${seg.from}-${seg.to}`);
  return { src, alt: `Figure for questions ${seg.from}-${seg.to}` };
}

export function parseGroup(seg: Segment, ctx: GroupContext): Group {
  const { from, to } = seg;
  const lines = seg.lines;
  const headText = lines.slice(0, 10).map((l) => l.text).join('\n');
  let kind = classify(headText);
  // "A, B or C" lists whose statements are bullets ("• Ceri 15") are matching, not multiple choice.
  const startsWithMarker = lines.some((l) => l.items[0] && isMarker(l.items[0], from, to));
  if (kind === 'mcq' && !startsWithMarker && lines.some((l) => markersOf(l, from, to).length)) kind = 'matching';
  const issues: string[] = [];
  const figure = figureFor(seg, ctx);

  // Instruction = leading lines that read like instructions (no question number in them).
  let i = 0;
  const instr: string[] = [];
  const contentStarts = (l: PdfLine) =>
    markersOf(l, from, to).length > 0 || isOptionLine(l) || isLettersRow(l) || l.text.includes(' | ') || /^[••]/.test(l.text);
  if (kind === 'gap' || kind === 'wordBank') {
    while (i < lines.length && INSTRUCTION.test(lines[i].text) && !markersOf(lines[i], from, to).length) instr.push(lines[i++].text);
  } else {
    while (i < lines.length && !contentStarts(lines[i])) instr.push(lines[i++].text);
  }
  const body = lines.slice(i);
  // The heading list is printed twice (as plain text, then as options): keep it only as options.
  const instruction = instr.filter((s) => !/^(i|ii|iii|iv|v|vi|vii|viii|ix|x)\.\s/.test(s)).join('\n');
  const base ={ instruction, ...(figure ? { figure } : {}) };
  const finish = <G extends Group>(g: G): G => (issues.length ? { ...g, issues: [...(g.issues ?? []), ...issues] } : g);

  switch (kind) {
    case 'tfng':
    case 'ynng': {
      const qs = numberedPrompts(body, from, to, { skipOptions: true });
      return finish({ type: kind, ...base, questions: qs.map(({ n, text }) => makeQuestion(ctx, n, text, verdictAnswers)) });
    }

    case 'mcq': {
      const questions = parseMcq(body, from, to).map(({ n, text, options }) => ({
        ...makeQuestion(ctx, n, text, letterAnswers),
        options,
      }));
      return finish({ type: 'mcq', ...base, questions });
    }

    case 'chooseMany': {
      const parsed = parseMcq(body, from, to);
      const first = parsed[0];
      const numbers = first ? first.numbers : [];
      if (!first) issues.push('Could not read the question and its options.');
      const row = ctx.key.get(numbers[0] ?? from);
      const answers = row?.answer ? row.answer.split(/[\s/,&]+|and/).map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]$/.test(s)) : [];
      if (!answers.length) issues.push(`Q${numbers.join('-')}: no answer in the answer key.`);
      for (const n of numbers.slice(1)) {
        const other = ctx.key.get(n);
        const otherSet = other?.answer.split(/[\s/,&]+/).filter((s) => /^[A-Z]$/.test(s)).sort().join('');
        if (other && otherSet && otherSet !== [...answers].sort().join('')) issues.push(`Answer key differs between Q${numbers[0]} and Q${n}.`);
      }
      return finish({
        type: 'chooseMany', ...base,
        prompt: first?.text ?? '',
        numbers: numbers.length >= 2 ? numbers : rangeOf(from, to),
        options: first?.options ?? [],
        answers,
        ...(row?.evidence ? { evidence: row.evidence } : {}),
      });
    }

    case 'matching': {
      const options: Option[] = [];
      let lettersOnly: string[] = [];
      let boxNames: string[] = [];
      let optionsTitle: string | undefined;
      const statementLines: PdfLine[] = [];
      let prevWasBox = false;
      let lastOpt: Option | null = null;
      for (const l of body) {
        const hasMarker = markersOf(l, from, to).length > 0;
        // Once the statements start (letters row or a numbered line), a wrapped line belongs to a statement, not an option.
        if (isLettersRow(l) || hasMarker) lastOpt = null;
        if (isLettersRow(l)) lettersOnly = l.text.split(' ');
        else if (l.text.includes(' | ')) {
          boxNames.push(...l.text.split('|').map((s) => clean(s)).filter(Boolean));
          prevWasBox = true;
          continue;
        } else if (prevWasBox && !hasMarker && l.text.length < 40) {
          boxNames.push(l.text); // last row of a box list has no "|"
          continue;
        } else if (isOptionLine(l) && !hasMarker) {
          for (const o of optionsOfLine(l)) {
            if (!options.some((x) => x.letter === o.letter)) options.push(o);
            lastOpt = o;
          }
        } else if (lastOpt && !hasMarker) {
          lastOpt.text = clean(`${lastOpt.text} ${l.text}`); // wrapped option text
        } else statementLines.push(l);
        prevWasBox = false;
      }
      if (!options.length && lettersOnly.length) for (const L of lettersOnly) options.push({ letter: L, text: '' });
      if (!options.length && boxNames.length) {
        boxNames.forEach((name, k) => options.push({ letter: String.fromCharCode(65 + k), text: name }));
        issues.push('The box had no letters: letters A, B, C... were added in order. Check that answers point to the right place.');
      }
      if (!options.length) issues.push('No list of options found.');
      // A short title line just before the statements, e.g. "Opinions" or "Farley House".
      const titleLine = statementLines.find((l) => !markersOf(l, from, to).length && l.text.length < 50 && !/[.?]$/.test(l.text));
      if (titleLine && statementLines.indexOf(titleLine) === 0) {
        optionsTitle = titleLine.text;
        statementLines.shift();
      }
      const bulletStyle = statementLines.some((l) => markersOf(l, from, to).length && !isMarker(l.items[0], from, to));
      const found = bulletStyle ? bulletPrompts(statementLines, from, to) : numberedPrompts(statementLines, from, to, { skipOptions: false });
      // Questions whose number is printed elsewhere (a section of the passage, a spot on a map) have no text.
      const qs = rangeOf(from, to).map((n) => found.find((f) => f.n === n) ?? { n, text: '' });
      const blankOk = !!figure || options.some((o) => /^[ivx]+$/i.test(o.letter)) || options.every((o) => !o.text);
      if (!blankOk && found.length < qs.length) issues.push('Some questions have no text: check the question list.');
      const byText = (row: KeyRow) => {
        const raw = row.answer.trim();
        const direct = options.find((o) => o.letter.toLowerCase() === raw.toLowerCase());
        if (direct) return [direct.letter];
        const variants = expandVariants(raw).map(normalizeAnswer);
        const hit = options.find((o) => o.text && variants.includes(normalizeAnswer(o.text)));
        if (hit) return [hit.letter];
        issues.push(`Answer "${raw}" does not match any option.`);
        return [];
      };
      return finish({
        type: 'matching', ...base,
        ...(optionsTitle ? { optionsTitle } : {}),
        options,
        reusable: /more than once/i.test(instruction),
        questions: qs.map(({ n, text }) => makeQuestion(ctx, n, text || undefined, byText)),
      });
    }

    case 'wordBank': {
      const options: Option[] = [];
      const textLines: PdfLine[] = [];
      for (const l of body) {
        if (isOptionLine(l) && !markersOf(l, from, to).length) {
          for (const o of optionsOfLine(l)) if (!options.some((x) => x.letter === o.letter)) options.push(o);
        } else textLines.push(l);
      }
      const { title, template } = buildTemplate(textLines, from, to, 'summary');
      return finish({
        type: 'wordBank', ...base,
        ...(title ? { title } : {}),
        template,
        options,
        questions: rangeOf(from, to).map((n) => makeQuestion(ctx, n, undefined, letterAnswers)),
      });
    }

    case 'gap': {
      const limit = wordLimitOf(instruction);
      if (!limit) issues.push('Word limit not found in the instruction.');
      const layout = layoutOf(instruction);
      const { title, template, rebuilt } = buildTemplate(body, from, to, layout);
      if (rebuilt) issues.push('Table rebuilt automatically from the PDF layout: check rows and columns.');
      if (layout === 'flowchart') issues.push('Flow-chart rebuilt as a list of steps: check the boxes.');
      const wordLimit = limit?.wordLimit ?? 3;
      const allowNumber = limit?.allowNumber ?? false;
      const questions = rangeOf(from, to).map((n) =>
        makeQuestion(ctx, n, undefined, (row) => {
          const all = expandVariants(row.answer);
          const ok = all.filter((a) => withinWordLimit(a, wordLimit, allowNumber));
          // Keep variants that break the word limit out: they could never be accepted.
          return ok.length ? ok : all;
        }),
      );
      return finish({ type: 'gap', ...base, ...(title ? { title } : {}), layout: rebuilt ? 'table' : layout, wordLimit, allowNumber, template, questions });
    }

    default:
      return {
        type: 'unsupported', ...base,
        numbers: rangeOf(from, to),
        raw: lines.map((l) => l.text).join('\n'),
      };
  }
}

const rangeOf = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a + k);

/** Questions that start with their number: "3 Most of the world's top players...". */
function numberedPrompts(lines: PdfLine[], from: number, to: number, { skipOptions }: { skipOptions: boolean }) {
  const out: { n: number; text: string }[] = [];
  let last: { n: number; text: string } | null = null;
  for (const l of lines) {
    if (skipOptions && isOptionLine(l)) {
      last = null;
      continue;
    }
    const ms = markersOf(l, from, to);
    if (ms.length) {
      const text = textOf(l.items, from, to, { withGaps: false }).replace(/^[••-]\s*/, '');
      last = { n: ms[0], text };
      out.push(last);
    } else if (last && (startsLikeContinuation(l.text) || !endsSentence(last.text))) {
      last.text = clean(`${last.text} ${l.text}`);
    }
  }
  return out;
}

/** Statements printed as bullets with the gap number at the end: "• The findings revealed that 31". */
function bulletPrompts(lines: PdfLine[], from: number, to: number) {
  const out: { n: number; text: string }[] = [];
  let buf: string[] = [];
  for (const l of lines) {
    const ms = markersOf(l, from, to);
    if (!ms.length) {
      buf.push(l.text);
      continue;
    }
    const text = clean([...buf, textOf(l.items, from, to, { withGaps: false })].join(' ')).replace(/^[••-]\s*/, '');
    out.push({ n: ms[0], text });
    buf = [];
  }
  return out;
}

/** Multiple choice: "11 During the visit..." then option lines "A ...". */
function parseMcq(lines: PdfLine[], from: number, to: number) {
  const out: { n: number; numbers: number[]; text: string; options: Option[] }[] = [];
  let cur: (typeof out)[number] | null = null;
  let pending: string[] = [];
  let lastOpt: Option | null = null;
  for (let k = 0; k < lines.length; k++) {
    const l = lines[k];
    const ms = markersOf(l, from, to);
    if (ms.length && l.items[0] && isMarker(l.items[0], from, to)) {
      cur = { n: ms[0], numbers: ms, text: textOf(l.items, from, to, { withGaps: false }), options: [] };
      out.push(cur);
      lastOpt = null;
      pending = [];
      continue;
    }
    if (!cur) continue;
    if (isOptionLine(l)) {
      const [o] = optionsOfLine(l);
      if (pending.length) o.text = clean(`${pending.join(' ')} ${o.text}`);
      pending = [];
      cur.options.push(o);
      lastOpt = o;
      continue;
    }
    // Wrapped option text. When the letter sits vertically centred on a two-line option,
    // the first text line comes before the letter line.
    const next = lines[k + 1];
    if (next && isOptionLine(next) && optionsOfLine(next)[0].text === '' ) {
      pending.push(l.text);
    } else if (lastOpt) {
      lastOpt.text = clean(`${lastOpt.text} ${l.text}`);
    } else {
      cur.text = clean(`${cur.text} ${l.text}`);
    }
  }
  return out;
}

// ---------------------------------------------------------------- templates

/**
 * Rebuilds the text around the gaps. Gaps become [[n]].
 * Indented lines become "- " list items; a table becomes "| a | b |" rows.
 */
export function buildTemplate(
  lines: PdfLine[], from: number, to: number,
  layout: string,
): { title?: string; template: string; rebuilt: boolean } {
  let rest = [...lines];
  let title: string | undefined;
  const first = rest[0];
  if (first && !markersOf(first, from, to).length && first.text.length < 80 && !/[.:,]$/.test(first.text)) {
    title = first.text;
    rest = rest.slice(1);
  }
  if (!rest.length) return { title, template: '', rebuilt: false };

  const table = layout === 'table' ? detectColumns(rest, 40) : ['notes', 'form'].includes(layout) ? detectColumns(rest, 150) : null;
  if (table) return { title, template: tableTemplate(rest, table, from, to), rebuilt: true };

  if (layout === 'summary') {
    return { title, template: clean(rest.map((l) => textOf(l.items, from, to, { withGaps: true })).join(' ')), rebuilt: false };
  }

  const baseX = Math.min(...rest.map((l) => l.x));
  const out: string[] = [];
  let prevLine: PdfLine | null = null;
  for (const l of rest) {
    const t = textOf(l.items, from, to, { withGaps: true });
    const prev = out[out.length - 1];
    // Vertical spacing decides first: a wrapped line sits close to the one above (~22 units),
    // a new note item further down (~33). In between, the wording decides.
    const before = prevLine;
    const gap = before && before.page === l.page ? before.y - l.y : null;
    const bullet = /^[-••]\s/.test(t);
    const byText = !bullet && (startsLikeContinuation(t) || (/^\[\[\d+\]\]/.test(t) && !endsSentence(prev ?? '')));
    const newSentence = endsSentence(prev ?? '') && /^[A-Z]/.test(t);
    const continues = prev !== undefined && (
      gap === null ? byText
      : gap <= 23 ? !bullet && !newSentence
      : gap < 28 ? !endsSentence(prev) && (/^(\[\[\d+\]\]|[.,;:)])/.test(t) || (/^[a-z]/.test(t) && before!.height < 12.9))
      : false);
    prevLine = l;
    if (continues) out[out.length - 1] = clean(`${prev} ${t}`);
    // Bullets printed as "•", "–" or "—" all become "- " list items.
    else out.push(layout !== 'sentences' && l.x > baseX + 15 ? `- ${t.replace(/^[-••–—]\s*/, '')}` : t.replace(/^[••–—]\s*/, '- '));
  }
  return { title, template: out.join('\n'), rebuilt: false };
}

/** Column start positions, if the lines look like a table. */
function detectColumns(lines: PdfLine[], minGap: number): number[] | null {
  const starts: number[] = [];
  for (const l of lines) {
    const x = l.items[0].x;
    const near = starts.find((s) => Math.abs(s - x) <= 10);
    if (near === undefined) starts.push(x);
  }
  const counts = starts.map((s) => lines.filter((l) => l.items.some((it) => Math.abs(it.x - s) <= 10)).length);
  const cols = starts.filter((_, k) => counts[k] >= 2).sort((a, b) => a - b);
  const merged: number[] = [];
  for (const c of cols) if (!merged.length || c - merged[merged.length - 1] >= minGap) merged.push(c);
  if (merged.length < 2) return null;
  const inSecond = lines.filter((l) => Math.abs(l.items[0].x - merged[1]) <= 10).length;
  return inSecond >= 2 ? merged : null;
}

function tableTemplate(lines: PdfLine[], cols: number[], from: number, to: number): string {
  const colOf = (x: number) => {
    let c = 0;
    for (let k = 0; k < cols.length; k++) if (x >= cols[k] - 10) c = k;
    return c;
  };
  const rows: string[][] = [];
  for (const l of lines) {
    const cells: PdfItem[][] = cols.map(() => []);
    let current = colOf(l.items[0].x);
    for (const it of l.items) {
      const c = cols.findIndex((s) => Math.abs(s - it.x) <= 10);
      if (c > current) current = c;
      cells[current].push(it);
    }
    const texts = cells.map((items) => textOf(items, from, to, { withGaps: true }));
    const prev = rows[rows.length - 1];
    const only = texts.findIndex((t) => t);
    // A line that only continues one cell in lowercase joins the row above.
    if (prev && texts.filter(Boolean).length === 1 && startsLikeContinuation(texts[only])) {
      prev[only] = clean(`${prev[only]} ${texts[only]}`);
    } else rows.push(texts);
  }
  return rows.map((r) => `| ${r.map((c) => c.replace(/\|/g, '/')).join(' | ')} |`).join('\n');
}
