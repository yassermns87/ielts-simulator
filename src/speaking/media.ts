/**
 * Browser media for the Speaking test: microphone access, one recording per answer,
 * live transcription (Web Speech API, Chrome/Edge) and the examiner voice (speech synthesis).
 */

// ------------------------------------------------------------ microphone

export interface MicProblem {
  kind: 'denied' | 'missing' | 'busy' | 'insecure' | 'unsupported' | 'other';
  message: string;
}

export function micSupport(): MicProblem | null {
  if (!window.isSecureContext) return { kind: 'insecure', message: 'Recording needs a secure page (https or localhost). Open the app at http://localhost.' };
  if (!navigator.mediaDevices?.getUserMedia) return { kind: 'unsupported', message: 'This browser cannot use a microphone. Use a recent version of Chrome, Edge or Firefox.' };
  if (typeof MediaRecorder === 'undefined') return { kind: 'unsupported', message: 'This browser cannot record audio. Use a recent version of Chrome, Edge or Firefox.' };
  return null;
}

/** Turns a getUserMedia failure into a clear message. */
export function micError(e: unknown): MicProblem {
  const name = (e as { name?: string })?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return { kind: 'denied', message: 'Microphone access was refused. Click the padlock or camera icon in the address bar, allow the microphone for this site, then try again.' };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return { kind: 'missing', message: 'No microphone was found. Connect a microphone or headset, then try again.' };
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return { kind: 'busy', message: 'The microphone is in use by another application or cannot be started. Close other apps that use it, then try again.' };
  }
  return { kind: 'other', message: `The microphone could not be started${name ? ` (${name})` : ''}.` };
}

export async function openMic(): Promise<MediaStream> {
  const problem = micSupport();
  if (problem) throw Object.assign(new Error(problem.message), { problem });
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    const p = micError(e);
    throw Object.assign(new Error(p.message), { problem: p });
  }
}

export const problemOf = (e: unknown): MicProblem =>
  (e as { problem?: MicProblem })?.problem ?? micError(e);

// ------------------------------------------------------------ recording

const MIME = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

/** Records one answer from an open microphone stream. */
export class AnswerRecorder {
  private rec: MediaRecorder;
  private chunks: Blob[] = [];
  private started = 0;
  readonly mime: string;

  constructor(stream: MediaStream) {
    const mime = MIME.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
    this.rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    this.mime = this.rec.mimeType || mime || 'audio/webm';
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
  }

  start() {
    this.chunks = [];
    this.started = performance.now();
    this.rec.start(1000);
  }

  stop(): Promise<{ blob: Blob; durationSec: number }> {
    return new Promise((resolve) => {
      const done = () => resolve({ blob: new Blob(this.chunks, { type: this.mime }), durationSec: Math.round((performance.now() - this.started) / 100) / 10 });
      if (this.rec.state === 'inactive') return done();
      this.rec.onstop = done;
      this.rec.stop();
    });
  }
}

// ------------------------------------------------------------ live transcription

interface RecognitionResultLike { isFinal: boolean; 0: { transcript: string } }
interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecognitionResultLike> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function recognitionCtor(): (new () => RecognitionLike) | null {
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const transcriptionSupported = () => recognitionCtor() !== null;

/**
 * Transcribes while the candidate speaks. The browser may stop listening after a silence,
 * so it is restarted until stop() is called. Errors are reported, never thrown.
 */
export class LiveTranscriber {
  private r: RecognitionLike | null = null;
  private finals: string[] = [];
  private interim = '';
  private active = false;
  error: string | null = null;

  private onText?: (text: string) => void;

  constructor(onText?: (text: string) => void) {
    this.onText = onText;
  }

  get text() {
    return [...this.finals, this.interim].join(' ').replace(/\s+/g, ' ').trim();
  }

  start() {
    const Ctor = recognitionCtor();
    if (!Ctor) { this.error = 'unsupported'; return; }
    this.active = true;
    const r = new Ctor();
    r.lang = 'en-GB';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      this.interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) this.finals.push(res[0].transcript.trim());
        else this.interim += res[0].transcript;
      }
      this.onText?.(this.text);
    };
    r.onerror = (e) => {
      if (e.error !== 'no-speech' && e.error !== 'aborted') { this.error = e.error; this.active = false; }
    };
    r.onend = () => {
      if (this.active) { try { r.start(); } catch { this.active = false; } }
    };
    this.r = r;
    try { r.start(); } catch { this.error = 'start-failed'; this.active = false; }
  }

  /** Stops and waits briefly for the last words to arrive. */
  stop(): Promise<string> {
    this.active = false;
    const r = this.r;
    if (!r) return Promise.resolve(this.text);
    return new Promise((resolve) => {
      const t = window.setTimeout(() => resolve(this.text), 1500);
      r.onend = () => { window.clearTimeout(t); resolve(this.text); };
      try { r.stop(); } catch { window.clearTimeout(t); resolve(this.text); }
    });
  }
}

// ------------------------------------------------------------ examiner voice

export function englishVoice(): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null;
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => v.lang === 'en-GB') ?? voices.find((v) => v.lang?.startsWith('en')) ?? null;
}

/** Voices load asynchronously in some browsers. */
export function voicesReady(timeoutMs = 1500): Promise<boolean> {
  if (!('speechSynthesis' in window)) return Promise.resolve(false);
  if (speechSynthesis.getVoices().length) return Promise.resolve(englishVoice() !== null);
  return new Promise((resolve) => {
    const t = window.setTimeout(() => resolve(englishVoice() !== null), timeoutMs);
    speechSynthesis.addEventListener('voiceschanged', () => { window.clearTimeout(t); resolve(englishVoice() !== null); }, { once: true });
  });
}

/**
 * The examiner reads a line. Resolves when finished; if no voice is available it waits
 * for a reading time instead, so the text on screen can be read.
 */
export function speak(text: string, opts: { volume?: number } = {}): { done: Promise<void>; cancel: () => void } {
  const voice = englishVoice();
  if (!voice) {
    let timer = 0;
    const done = new Promise<void>((resolve) => { timer = window.setTimeout(resolve, Math.min(8000, 1500 + text.length * 45)); });
    return { done, cancel: () => window.clearTimeout(timer) };
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.95;
  u.volume = opts.volume ?? 1;
  const done = new Promise<void>((resolve) => {
    u.onend = () => resolve();
    u.onerror = () => resolve();
    // Safety net: some engines never fire "end".
    window.setTimeout(resolve, 4000 + text.length * 90);
  });
  speechSynthesis.speak(u);
  return { done, cancel: () => speechSynthesis.cancel() };
}
