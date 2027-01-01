import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startPolling } from '../src/poller';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('poller', () => {
  it('polls with growing delays (5 s to 10 s) until a terminal result', async () => {
    const times: number[] = [];
    const start = Date.now();
    const results = ['en_attente_client', 'en_attente_client', 'en_attente_client', 'en_attente_client', 'en_attente_client', 'livraison_autorisee'];
    const p = startPolling({
      fetch: async () => { times.push(Date.now() - start); return results.shift()!; },
      onResult: (s) => s === 'livraison_autorisee',
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(times).toEqual([5000, 11250, 19063, 28829, 38829, 48829]);
    expect(p.running).toBe(false);
  });

  it('backs off on errors (10 s, 20 s, 30 s max) and reports them', async () => {
    const times: number[] = [];
    const errors: number[] = [];
    const start = Date.now();
    startPolling({
      fetch: async () => { times.push(Date.now() - start); throw new Error('down'); },
      onResult: () => false,
      onError: (_e, n) => errors.push(n),
    });
    await vi.advanceTimersByTimeAsync(100_000);
    expect(times.slice(0, 5)).toEqual([5000, 15000, 35000, 65000, 95000]);
    expect(errors.slice(0, 3)).toEqual([1, 2, 3]);
  });

  it('times out and can be stopped', async () => {
    const onTimeout = vi.fn();
    const fetch = vi.fn(async () => 'en_etude');
    startPolling({ fetch, onResult: () => false, onTimeout, maxDurationMs: 30_000 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onTimeout).toHaveBeenCalledOnce();

    const fetch2 = vi.fn(async () => 'x');
    const p = startPolling({ fetch: fetch2, onResult: () => false });
    p.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch2).not.toHaveBeenCalled();
  });
});
