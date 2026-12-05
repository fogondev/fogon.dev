export type WaitlistSource = 'hero' | 'footer';

export type WaitlistResult =
  { kind: 'success' } | { kind: 'invalid' } | { kind: 'rate_limited' } | { kind: 'error' };

export const MESSAGES = {
  success: "You're on the list. We'll email you when Fogón opens.",
  invalid: 'Please enter a valid email address.',
  rate_limited: 'Too many attempts. Please try again in a minute.',
  error: 'Something went wrong. Please try again.',
} as const;

type FetchLike = (input: string, init: RequestInit) => Promise<Pick<Response, 'status' | 'json'>>;

/** Sends the signup and maps the API response to a fixed result. Server strings are never surfaced. */
export async function submitWaitlist(
  apiUrl: string,
  email: string,
  source: WaitlistSource,
  fetchImpl: FetchLike = fetch,
): Promise<WaitlistResult> {
  let res: Pick<Response, 'status' | 'json'>;
  try {
    res = await fetchImpl(`${apiUrl}/api/waitlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, source }),
    });
  } catch {
    return { kind: 'error' };
  }
  if (res.status === 200) return { kind: 'success' };
  if (res.status === 429) return { kind: 'rate_limited' };
  if (res.status === 400) {
    const body: unknown = await res.json().catch(() => null);
    const code = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined;
    if (code === 'invalid_email' || code === 'invalid_request') return { kind: 'invalid' };
  }
  return { kind: 'error' };
}
