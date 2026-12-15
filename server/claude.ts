/** Claude client and error mapping for the grading server. The API key never leaves this process. */
import Anthropic from '@anthropic-ai/sdk';
import type { GradeResponse } from '../src/grading/feedback.ts';

export const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';

let client: Anthropic | null = null;
export function claude(): Anthropic {
  // Credentials come from ANTHROPIC_API_KEY in .env, or from an `ant auth login` profile.
  client ??= new Anthropic();
  return client;
}

/** Best guess, without a network call, of whether credentials are configured. */
export function credentialsConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE);
}

type Failure = Extract<GradeResponse, { ok: false }>;

export function toFailure(e: unknown): Failure {
  if (e instanceof Anthropic.CredentialsError) {
    return { ok: false, reason: 'no_credentials', message: 'No Claude credentials on the server: set ANTHROPIC_API_KEY (in .env locally, or in the Environment Variables of the hosting project).' };
  }
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return { ok: false, reason: 'auth', message: 'The API key was rejected. Check ANTHROPIC_API_KEY in .env.' };
  }
  if (e instanceof Anthropic.RateLimitError) {
    return { ok: false, reason: 'rate_limit', message: 'Too many requests right now. Try again in a minute.' };
  }
  if (e instanceof Anthropic.BadRequestError) {
    return { ok: false, reason: 'bad_request', message: `The request was refused: ${e.message}` };
  }
  if (e instanceof Anthropic.APIConnectionError) {
    return { ok: false, reason: 'unavailable', message: 'Could not reach the Claude API. Check your internet connection.' };
  }
  if (e instanceof Anthropic.APIError) {
    return { ok: false, reason: 'unavailable', message: `Claude API error (${e.status ?? 'unknown'}). Try again later.` };
  }
  return { ok: false, reason: 'error', message: e instanceof Error ? e.message : 'Unexpected error.' };
}
