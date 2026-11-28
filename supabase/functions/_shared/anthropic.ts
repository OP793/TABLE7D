// Anthropic client and error mapping shared by the edge functions (Deno side only).
import Anthropic from '@anthropic-ai/sdk';
import { HttpError } from './common.ts';

/** A client, or null when ANTHROPIC_API_KEY isn't set (the functions then answer 503 or fall back). */
export function anthropicFromEnv(): Anthropic | null {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
  return apiKey ? new Anthropic({ apiKey, timeout: 50_000, maxRetries: 1 }) : null;
}

export const modelName = (fallback: string) => Deno.env.get('CLAUDE_MODEL') || fallback;

/** Turns SDK errors into messages that are safe to show; details go to the function logs. */
export function modelError(error: unknown, badRequestMessage = 'The AI service could not handle this request.'): HttpError {
  console.error('Anthropic API error:', error);
  if (error instanceof Anthropic.RateLimitError) {
    return new HttpError(503, 'The AI service is busy. Try again in a minute.', { 'Retry-After': '60' });
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new HttpError(504, 'The AI service took too long. Try again.');
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new HttpError(422, badRequestMessage);
  }
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new HttpError(503, 'The AI service is misconfigured on the server.');
  }
  if (error instanceof Anthropic.APIError) return new HttpError(502, 'The AI service had a problem. Try again.');
  return new HttpError(502, 'Could not reach the AI service. Try again.');
}
