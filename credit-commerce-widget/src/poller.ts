/**
 * Status polling with backoff. The browser polls YOUR server (never the SIG) every 5 to 10 seconds
 * (api_externe.md section 10.3); on errors the delay doubles up to 30 s. Stops on a terminal result, on stop(),
 * or after maxDurationMs.
 */
export interface PollerOptions<T> {
  /** Fetches the current status. */
  fetch: (signal: AbortSignal) => Promise<T>;
  /** Called with each result; return true to stop (terminal status). */
  onResult: (value: T) => boolean;
  onError?: (error: unknown, consecutive: number) => void;
  onTimeout?: () => void;
  initialDelayMs?: number;
  maxDelayMs?: number;
  factor?: number;
  maxErrorDelayMs?: number;
  maxDurationMs?: number;
  /** Timers (tests). */
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (id: unknown) => void;
  now?: () => number;
}

export interface Poller { stop(): void; readonly running: boolean }

export function startPolling<T>(o: PollerOptions<T>): Poller {
  const setT = o.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
  const clearT = o.clearTimeout ?? ((id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>));
  const now = o.now ?? (() => Date.now());
  const initial = o.initialDelayMs ?? 5000;
  const max = o.maxDelayMs ?? 10000;
  const factor = o.factor ?? 1.25;
  const maxError = o.maxErrorDelayMs ?? 30000;
  const deadline = now() + (o.maxDurationMs ?? 20 * 60 * 1000);

  let delay = initial;
  let errors = 0;
  let running = true;
  let timer: unknown = null;
  let controller: AbortController | null = null;

  const schedule = (ms: number) => {
    if (!running) return;
    if (now() + ms > deadline) {
      running = false;
      o.onTimeout?.();
      return;
    }
    timer = setT(tick, ms);
  };

  const tick = async () => {
    if (!running) return;
    controller = new AbortController();
    try {
      const value = await o.fetch(controller.signal);
      if (!running) return;
      errors = 0;
      if (o.onResult(value)) { running = false; return; }
      delay = Math.min(max, Math.round(delay * factor));
      schedule(delay);
    } catch (error) {
      if (!running) return;
      errors += 1;
      o.onError?.(error, errors);
      schedule(Math.min(maxError, initial * 2 ** errors));
    }
  };

  schedule(initial);

  return {
    stop() {
      running = false;
      if (timer !== null) clearT(timer);
      controller?.abort();
    },
    get running() { return running; },
  };
}
