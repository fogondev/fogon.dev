import { describe, expect, it, vi } from 'vitest';
import { submitWaitlist } from '../src/lib/waitlist';

function respond(status: number, body: unknown = {}) {
  return vi.fn().mockResolvedValue({ status, json: () => Promise.resolve(body) });
}

describe('submitWaitlist', () => {
  it('posts JSON with email and source to the API', async () => {
    const fetchMock = respond(200, { status: 'ok' });
    await submitWaitlist('http://api.test', 'a@b.co', 'hero', fetchMock);
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/api/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.co', source: 'hero' }),
    });
  });

  it('maps 200 to success', async () => {
    expect(await submitWaitlist('http://x', 'a@b.co', 'hero', respond(200))).toEqual({ kind: 'success' });
  });

  it.each(['invalid_email', 'invalid_request'])('maps 400 %s to invalid', async (error) => {
    expect(await submitWaitlist('http://x', 'a', 'hero', respond(400, { error }))).toEqual({
      kind: 'invalid',
    });
  });

  it('maps 429 to rate_limited', async () => {
    expect(await submitWaitlist('http://x', 'a@b.co', 'hero', respond(429))).toEqual({
      kind: 'rate_limited',
    });
  });

  it.each([400, 413, 415, 500, 503])('maps unexpected status %i to error', async (status) => {
    const body = status === 400 ? { error: 'something_else' } : {};
    expect(await submitWaitlist('http://x', 'a@b.co', 'hero', respond(status, body))).toEqual({
      kind: 'error',
    });
  });

  it('maps a network failure to error', async () => {
    const failing = vi.fn().mockRejectedValue(new TypeError('network'));
    expect(await submitWaitlist('http://x', 'a@b.co', 'footer', failing)).toEqual({ kind: 'error' });
  });

  it('maps a 400 with a non-JSON body to error', async () => {
    const bad = vi.fn().mockResolvedValue({ status: 400, json: () => Promise.reject(new Error('x')) });
    expect(await submitWaitlist('http://x', 'a', 'hero', bad)).toEqual({ kind: 'error' });
  });
});
