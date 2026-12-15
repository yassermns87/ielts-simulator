/**
 * Azure AI Speech, Pronunciation Assessment through the speech-to-text REST API for short audio.
 * Limits (Microsoft docs): WAV PCM 16 kHz mono, at most 30 s of audio per request with assessment.
 * The key stays on this server (.env): AZURE_SPEECH_KEY + AZURE_SPEECH_ENDPOINT (or AZURE_SPEECH_REGION).
 */
import type { PronMetrics, PronWord } from '../src/grading/pronunciation.ts';

export const AZURE_LOCALE = process.env.AZURE_SPEECH_LOCALE || 'en-US';

export function azureConfigured(): boolean {
  return Boolean(process.env.AZURE_SPEECH_KEY && (process.env.AZURE_SPEECH_ENDPOINT || process.env.AZURE_SPEECH_REGION));
}

function endpoint(): string {
  const base = process.env.AZURE_SPEECH_ENDPOINT?.replace(/\/+$/, '');
  const path = base
    ? `${base}/stt/speech/recognition/conversation/cognitiveservices/v1`
    : `https://${process.env.AZURE_SPEECH_REGION}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1`;
  return `${path}?language=${encodeURIComponent(AZURE_LOCALE)}&format=detailed`;
}

export class AzureError extends Error {
  readonly reason: 'auth' | 'rate_limit' | 'unavailable' | 'bad_request';
  constructor(message: string, reason: AzureError['reason']) {
    super(message);
    this.reason = reason;
  }
}

/** Reads one REST response. Scores may sit on NBest[0] or in NBest[0].PronunciationAssessment (both are documented). */
export function parseAzureResult(json: unknown): { status: string; text: string; scores: Omit<PronMetrics, 'seconds'> | null } {
  const j = json as { RecognitionStatus?: string; DisplayText?: string; NBest?: Record<string, unknown>[] };
  const status = j?.RecognitionStatus ?? 'Unknown';
  const nb = j?.NBest?.[0];
  if (status !== 'Success' || !nb) return { status, text: '', scores: null };
  const pa = (nb.PronunciationAssessment as Record<string, number> | undefined) ?? (nb as Record<string, number>);
  const text = String(nb.Display ?? j.DisplayText ?? nb.Lexical ?? '');
  if (typeof pa.AccuracyScore !== 'number' || typeof pa.PronScore !== 'number') return { status, text, scores: null };
  const words: PronWord[] = ((nb.Words as Record<string, unknown>[] | undefined) ?? []).map((w) => {
    const wpa = (w.PronunciationAssessment as Record<string, unknown> | undefined) ?? w;
    return { word: String(w.Word ?? ''), accuracy: Number(wpa.AccuracyScore ?? 0), error: String(wpa.ErrorType ?? 'None') };
  }).filter((w) => w.word && w.error !== 'Omission' && w.error !== 'Insertion');
  return {
    status,
    text,
    scores: {
      accuracy: pa.AccuracyScore,
      fluency: pa.FluencyScore ?? pa.AccuracyScore,
      completeness: pa.CompletenessScore ?? 100,
      ...(typeof pa.ProsodyScore === 'number' ? { prosody: pa.ProsodyScore } : {}),
      pron: pa.PronScore,
      words,
    },
  };
}

async function call(wav: Buffer, referenceText: string | null) {
  const params: Record<string, string> = {
    GradingSystem: 'HundredMark',
    Granularity: 'Word',
    Dimension: 'Comprehensive',
    // Prosody is only available for en-US (Microsoft docs).
    EnableProsodyAssessment: AZURE_LOCALE === 'en-US' ? 'True' : 'False',
  };
  if (referenceText !== null) params.ReferenceText = referenceText;
  const res = await fetch(endpoint(), {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': process.env.AZURE_SPEECH_KEY!,
      'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
      Accept: 'application/json',
      'Pronunciation-Assessment': Buffer.from(JSON.stringify(params), 'utf8').toString('base64'),
    },
    body: new Uint8Array(wav),
  }).catch(() => { throw new AzureError('Could not reach Azure Speech. Check your internet connection and AZURE_SPEECH_ENDPOINT.', 'unavailable'); });
  if (res.status === 401 || res.status === 403) throw new AzureError('Azure Speech rejected the key. Check AZURE_SPEECH_KEY and the endpoint or region.', 'auth');
  if (res.status === 429) throw new AzureError('Azure Speech is rate-limiting requests. Try again in a minute.', 'rate_limit');
  if (res.status === 400) throw new AzureError('Azure Speech refused the audio or the settings.', 'bad_request');
  if (!res.ok) throw new AzureError(`Azure Speech error ${res.status}.`, 'unavailable');
  return parseAzureResult(await res.json());
}

/**
 * Assesses one piece of free speech. The REST docs list ReferenceText as required while the
 * SDK supports unscripted assessment: try without it first, and if no scores come back,
 * assess against the text Azure recognised.
 */
export async function assessPiece(wav: Buffer, seconds: number): Promise<PronMetrics | null> {
  let r = await call(wav, null);
  if (r.status !== 'Success') return null; // silence or nothing recognised
  if (!r.scores && r.text.trim()) r = await call(wav, r.text);
  return r.scores ? { seconds, ...r.scores } : null;
}
