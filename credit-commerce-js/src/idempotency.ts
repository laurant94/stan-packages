import { randomUUID } from 'node:crypto';
import { ConfigurationError } from './errors.js';

/** 8 to 100 characters among A-Z a-z 0-9 . _ : - (api_externe.md section 4.3). */
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;

/** Random UUID v4 (valid Idempotency-Key). One key per logical operation, stable across retries. */
export function generateIdempotencyKey(): string {
  return randomUUID();
}

export function isValidIdempotencyKey(key: string): boolean {
  return IDEMPOTENCY_KEY_PATTERN.test(key);
}

/** @internal */
export function assertIdempotencyKey(key: string): string {
  if (!isValidIdempotencyKey(key)) {
    throw new ConfigurationError('Invalid Idempotency-Key: 8 to 100 characters among A-Z a-z 0-9 . _ : -');
  }
  return key;
}
