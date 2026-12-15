/** Builds each section JSON from the extracted PDF content. */
import type { PdfContent, PdfImage, PdfLine } from '../lib/pdf-text.ts';
import type {
  ListeningPart, ListeningSection, ReadingPart, ReadingSection, SpeakingSection, WritingSection, WritingTask,
} from '../../src/content/schema.ts';
import { clean, isChrome, parseAnswerKey, parseGroup, pos, splitSegments, type GroupContext } from './parse.ts';

export interface ImportEnv {
  saveImage: (img: PdfImage, name: string) => string;
  /** Finds a local audio file for a URL printed in the PDF; returns its src or null. */
  findAudio: (url: string, partNumber: number) => string | null;
}

const body = (lines: PdfLine[]) => lines.filter((l) => !isChrome(l));
const idx = (lines: PdfLine[], re: RegExp, from = 0) => {
  for (let i = from; i < lines.length; i++) if (re.test(lines[i].text)) return i;
  return -1;
};
const endPosOf = (lines: PdfLine[], i: number) => (i < lines.length ? pos(lines[i].page, lines[i].y) : Number.MAX_SAFE_INTEGER);

/** Splits lines into paragraphs using vertical gaps (and page breaks). */
function paragraphs(lines: PdfLine[], gap: number): string[] {
  const out: string[] = [];
  let cur = '';
  let prev: PdfLine | null = null;
  for (const l of lines) {
    let newPara = false;
    if (prev) {
      if (l.page === prev.page) newPara = prev.y - l.y > gap;
      // Page break: a new paragraph only if the previous line closed a sentence and either
      // was short (the end of a paragraph) or this line opens with a label ("G. ", "JOHN: ").
      else {
        const closed = /[.!?’”")]$/.test(prev.text);
        const labelled = /^([A-Z]\.\s|[A-Z][A-Za-z .']{0,25}:\s)/.test(l.text);
        newPara = closed && (labelled || prev.text.length < 75);
      }
    }
    if (newPara && cur) {
      out.push(cur);
      cur = '';
    }
    // A line that ends with a hyphen is a hyphenated word or name cut by the layout: join without a space.
    cur = !cur ? l.text : /[A-Za-z0-9]-$/.test(cur) ? cur + l.text : `${cur} ${l.text}`;
    prev = l;
  }
  if (cur) out.push(cur);
  return out.map(clean).filter(Boolean);
}

/** A paragraph letter printed on its own line ("A") is joined to its paragraph as "A. text". */
export function joinLoneLabels(paras: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < paras.length; i++) {
    if (/^[A-Z]\.?$/.test(paras[i]) && paras[i + 1] && !/^\[\[\d+\]\]$/.test(paras[i + 1])) {
      out.push(`${paras[i].replace('.', '')}. ${paras[i + 1]}`);
      i++;
    } else out.push(paras[i]);
  }
  return out;
}

// ================================================================= reading

export function importReading(pdf: PdfContent, env: ImportEnv): ReadingSection {
  const lines = body(pdf.lines);
  const keyAt = idx(lines, /^Answer Key$/);
  const key = parseAnswerKey(keyAt >= 0 ? lines.slice(keyAt) : []);
  const issues: string[] = [];
  if (keyAt < 0) issues.push('No answer key found in the PDF.');
  const content = keyAt >= 0 ? lines.slice(0, keyAt) : lines;

  const parts: ReadingPart[] = [];
  let at = idx(content, /^PASSAGE \d$/);
  while (at >= 0) {
    const n = Number(content[at].text.slice(-1));
    const qAt = idx(content, /^PART \d\s*[—-]\s*QUESTIONS$/, at);
    const nextPassage = idx(content, /^PASSAGE \d$/, at + 1);
    const passageEnd = qAt >= 0 ? qAt : nextPassage >= 0 ? nextPassage : content.length;
    let pl = content.slice(at + 1, passageEnd);
    // "You should spend about 20 minutes on Questions 1-13, which are based on Reading Passage 1 below."
    while (pl.length && /^You should spend|^below\.?$|^Reading Passage \d/.test(pl[0].text)) pl = pl.slice(1);
    let heading = pl[0]?.text;
    // A long title wraps: its second line starts in lowercase and has no gap before it.
    if (heading && pl[1] && /^[a-z]/.test(pl[1].text) && pl[0].page === pl[1].page && pl[0].y - pl[1].y < 28) {
      heading = `${heading} ${pl[1].text}`;
      pl = [pl[0], ...pl.slice(2)];
    }
    // A bare question number in the passage marks the section a heading question refers to: keep it as [[n]].
    const marked = pl.slice(1).map((l) => (l.height >= 13 && /^\d{1,2}$/.test(l.text) ? { ...l, text: `[[${l.text}]]` } : l));
    const paras = joinLoneLabels(paragraphs(marked, 28));
    let subheading: string | undefined;
    // A short first block that does not end like a sentence is a standfirst ("In the first and second millennia BCE...").
    if (paras.length > 1 && paras[0].length < 200 && !/[.!?]$/.test(paras[0]) && !/^[A-Z]\.\s/.test(paras[0]) && !/^\[\[\d+\]\]$/.test(paras[0])) subheading = paras.shift();

    const qEnd = nextPassage >= 0 ? nextPassage : content.length;
    const ql = qAt >= 0 ? content.slice(qAt + 1, qEnd) : [];
    const ctx: GroupContext = { key, images: pdf.images, saveImage: env.saveImage, section: 'reading' };
    const groups = splitSegments(ql, endPosOf(content, qEnd)).map((s) => parseGroup(s, ctx));
    const partIssues: string[] = [];
    if (!heading) partIssues.push('No passage title found.');
    if (!groups.length) partIssues.push('No questions found for this passage.');
    parts.push({
      title: `Passage ${n}`,
      ...(heading ? { heading } : {}),
      ...(subheading ? { subheading } : {}),
      passage: paras.join('\n\n'),
      groups,
      ...(partIssues.length ? { issues: partIssues } : {}),
    });
    at = nextPassage;
  }
  if (parts.length !== 3) issues.push(`Expected 3 passages, found ${parts.length}.`);
  return { section: 'reading', durationMinutes: 60, parts, ...(issues.length ? { issues } : {}) };
}

// ================================================================= listening

export function importListening(pdf: PdfContent, env: ImportEnv): ListeningSection {
  const lines = body(pdf.lines);
  const keyAt = idx(lines, /^Answer Key$/);
  const trAt = idx(lines, /^Transcripts?$/);
  const key = parseAnswerKey(keyAt >= 0 ? lines.slice(keyAt) : []);
  const issues: string[] = [];
  if (keyAt < 0) issues.push('No answer key found in the PDF.');
  const qEndAll = trAt >= 0 ? trAt : keyAt >= 0 ? keyAt : lines.length;
  const content = lines.slice(0, qEndAll);

  // Transcripts: "Part n" headings, paragraphs separated by bigger gaps.
  const transcripts = new Map<number, string>();
  if (trAt >= 0) {
    const tl = lines.slice(trAt + 1, keyAt >= 0 ? keyAt : lines.length).filter((l) => !/^-{3,}$/.test(l.text));
    let p = idx(tl, /^Part \d$/);
    while (p >= 0) {
      const next = idx(tl, /^Part \d$/, p + 1);
      const chunk = tl.slice(p + 1, next >= 0 ? next : tl.length);
      transcripts.set(Number(tl[p].text.slice(-1)), paragraphs(chunk, 20).join('\n\n'));
      p = next;
    }
  } else issues.push('No transcript found in the PDF.');

  const parts: ListeningPart[] = [];
  let at = idx(content, /^PART \d\s*[—-]\s*QUESTIONS$/);
  while (at >= 0) {
    const n = Number(content[at].text.match(/\d/)![0]);
    const next = idx(content, /^PART \d\s*[—-]\s*QUESTIONS$/, at + 1);
    let pl = content.slice(at + 1, next >= 0 ? next : content.length);
    const partIssues: string[] = [];

    // "Part 1 Audio: https://...mp3" (the URL wraps onto the next line)
    let audio: ListeningPart['audio'];
    const a = idx(pl, /Audio:\s*https?:/);
    if (a >= 0) {
      let url = pl[a].text.replace(/^.*Audio:\s*/, '');
      let k = a + 1;
      while (k < pl.length && !/^Questions?\s/.test(pl[k].text) && !/\s/.test(pl[k].text) && pl[k].height <= 10.5) url += pl[k++].text;
      pl = [...pl.slice(0, a), ...pl.slice(k)];
      const src = env.findAudio(url.replace(/\s+/g, ''), n);
      if (src) audio = { src };
      else partIssues.push(`Audio file missing: ${url.split('/').pop()} (expected in the audio folder).`);
    } else partIssues.push('No audio link in the PDF for this part.');

    const ctx: GroupContext = { key, images: pdf.images, saveImage: env.saveImage, section: 'listening' };
    const groups = splitSegments(pl, endPosOf(content, next >= 0 ? next : content.length)).map((s) => parseGroup(s, ctx));
    if (!groups.length) partIssues.push('No questions found for this part.');
    const transcript = transcripts.get(n);
    parts.push({
      title: `Part ${n}`,
      ...(audio ? { audio } : {}),
      ...(transcript ? { transcript } : {}),
      groups,
      ...(partIssues.length ? { issues: partIssues } : {}),
    });
    at = next;
  }
  if (parts.length !== 4) issues.push(`Expected 4 parts, found ${parts.length}.`);
  return { section: 'listening', durationMinutes: 30, reviewMinutes: 2, parts, ...(issues.length ? { issues } : {}) };
}

// ================================================================= writing

export function importWriting(pdf: PdfContent, env: ImportEnv): WritingSection {
  const lines = body(pdf.lines);
  const tasks: WritingTask[] = [];
  const issues: string[] = [];
  for (const n of [1, 2] as const) {
    const at = idx(lines, new RegExp(`^(Part|Task) ${n}$`));
    if (at < 0) {
      issues.push(`Task ${n} not found in the PDF.`);
      continue;
    }
    const next = idx(lines, /^(Part|Task) \d$/, at + 1);
    const tl = lines.slice(at + 1, next >= 0 ? next : lines.length);
    const start = pos(lines[at].page, lines[at].y);
    const end = next >= 0 ? pos(lines[next].page, lines[next].y) : Number.MAX_SAFE_INTEGER;
    const imgs = pdf.images.filter((im) => {
      const p = pos(im.page, im.top);
      return p >= start && p < end;
    });
    const prompt = paragraphs(tl, 20).join('\n\n');
    const figures = imgs.map((im, k) => ({
      src: env.saveImage(im, `writing-task${n}${imgs.length > 1 ? `-${k + 1}` : ''}`),
      alt: n === 1 ? prompt.split('\n')[0].slice(0, 200) : `Figure ${k + 1} for Task ${n}`,
    }));
    const taskIssues: string[] = [];
    if (n === 1 && !figures.length) taskIssues.push('No chart or diagram image found for Task 1.');
    tasks.push({
      number: n,
      minWords: n === 1 ? 150 : 250,
      suggestedMinutes: n === 1 ? 20 : 40,
      prompt,
      figures,
      ...(taskIssues.length ? { issues: taskIssues } : {}),
    });
  }
  return { section: 'writing', durationMinutes: 60, tasks, ...(issues.length ? { issues } : {}) };
}

// ================================================================= speaking

export function importSpeaking(pdf: PdfContent): SpeakingSection {
  const lines = body(pdf.lines);
  const issues: string[] = [];
  const partLines = (n: number) => {
    const at = idx(lines, new RegExp(`^Part ${n}$`));
    if (at < 0) return [];
    const next = idx(lines, /^Part \d$/, at + 1);
    return lines.slice(at + 1, next >= 0 ? next : lines.length);
  };
  /** "Question n" headings followed by the question text. */
  const questions = (pl: PdfLine[]) => {
    const out: string[] = [];
    let cur: string[] | null = null;
    for (const l of pl) {
      if (/^Question \d+$/.test(l.text)) {
        if (cur) out.push(clean(cur.join(' ')));
        cur = [];
      } else if (cur) cur.push(l.text);
    }
    if (cur) out.push(clean(cur.join(' ')));
    return out.filter(Boolean);
  };

  const p1 = questions(partLines(1));
  const p3 = questions(partLines(3));
  if (!p1.length) issues.push('Part 1: no questions found.');
  if (!p3.length) issues.push('Part 3: no questions found.');

  // Part 2 cue card: topic, "You should say:", bullet lines, "and explain ...".
  const p2 = partLines(2).filter((l) => !/^Question \d+$/.test(l.text));
  const sayAt = idx(p2, /^You should say:?$/i);
  let topic = '';
  const bullets: string[] = [];
  let closing = '';
  if (sayAt >= 0) {
    topic = clean(p2.slice(0, sayAt).map((l) => l.text).join(' '));
    for (const l of p2.slice(sayAt + 1)) {
      // The closing prompt: "and explain why..." (sometimes printed as "Explain ...").
      if (closing || /^(and\s|explain\b)/i.test(l.text)) closing = clean(`${closing} ${l.text}`);
      else if (bullets.length && /^[a-z]/.test(l.text) && !/^(what|who|when|where|why|how|which|whether)\b/.test(l.text)) bullets[bullets.length - 1] = clean(`${bullets[bullets.length - 1]} ${l.text}`);
      else bullets.push(l.text);
    }
  } else {
    topic = clean(p2.map((l) => l.text).join(' '));
    issues.push('Part 2: "You should say:" not found; the cue card bullets could not be read.');
  }

  return {
    section: 'speaking',
    part1: { topics: p1.length ? [{ questions: p1 }] : [] },
    part2: { topic, bullets, closing, prepSeconds: 60, speakSeconds: 120 },
    part3: { topics: p3.length ? [{ questions: p3 }] : [] },
    ...(issues.length ? { issues } : {}),
  };
}
