import 'server-only';

import { FPL_API_BASE } from '@/lib/fpl-config';

const FPL_HEADERS = {
  Accept: 'application/json',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
};
const FPL_MAX_ATTEMPTS = 3; // 1 call + 2 retries
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * GET a FPL endpoint as JSON, retrying temporary failures (network error,
 * 429 rate limit, 5xx) up to 2 times with a short backoff (1s, 2s).
 * Returns null when the request still fails or the resource does not exist.
 */
export async function fetchFplJson(
  path: string,
  revalidate: number,
  label: string,
  notFoundValue: any = null,
): Promise<any> {
  for (let attempt = 1; attempt <= FPL_MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(`${FPL_API_BASE}${path}`, {
        headers: FPL_HEADERS,
        next: { revalidate },
      });
      if (response.ok) {
        return await response.json();
      }
      if (response.status === 404) return notFoundValue;
      const retryable = response.status === 429 || response.status >= 500;
      console.warn(`[API] ${label} -> status ${response.status} (attempt ${attempt})`);
      if (!retryable) return null;
    } catch (error) {
      console.warn(`[API] ${label} -> network error (attempt ${attempt}):`, error);
    }
    if (attempt < FPL_MAX_ATTEMPTS) await sleep(1000 * attempt);
  }
  console.error(`[API] ${label} failed after ${FPL_MAX_ATTEMPTS} attempts`);
  return null;
}

