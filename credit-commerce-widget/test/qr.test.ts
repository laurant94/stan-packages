import { describe, expect, it } from 'vitest';
import jsQR from 'jsqr';
import { encodeQr, qrSvg, type Ecc } from '../src/qr';

function decode(text: string, ecc: Ecc): string | null {
  const { size, modules } = encodeQr(text, ecc);
  const scale = 4; const quiet = 4; const dim = (size + quiet * 2) * scale;
  const data = new Uint8ClampedArray(dim * dim * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!modules[y]![x]) continue;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const i = (((y + quiet) * scale + dy) * dim + (x + quiet) * scale + dx) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
  }
  return jsQR(data, dim, dim)?.data ?? null;
}

const LINK = 'client://achats/3b0e6a52-0000-4000-8000-000000000000%3A7/9b1c2f7e-3a41-4c55-9d0e-6f2a1b3c4d5e?jeton=TEST-TOKEN-NOT-A-SECRET-000000000000000000000000';

describe('QR encoder', () => {
  it('encodes the consent deep link so that a decoder reads it back', () => {
    expect(decode(LINK, 'M')).toBe(LINK);
    expect(encodeQr(LINK, 'M').version).toBeGreaterThanOrEqual(7);
  });

  it.each(['L', 'M', 'Q', 'H'] as Ecc[])('round-trips many lengths at level %s', (ecc) => {
    for (const len of [1, 10, 17, 32, 60, 100, 150, 220, 300, 400]) {
      const text = 'https://boutique.example/?' + 'x'.repeat(len);
      expect(decode(text, ecc), `${ecc} ${len}`).toBe(text);
    }
  });

  it('handles UTF-8 and grows versions', () => {
    expect(decode('Crédit achat en ligne — KOFFI Ama', 'M')).toBe('Crédit achat en ligne — KOFFI Ama');
    expect(encodeQr('a', 'L').version).toBe(1);
    expect(encodeQr('a', 'L').size).toBe(21);
    expect(() => encodeQr('x'.repeat(5000), 'H')).toThrow(RangeError);
  });

  it('renders an accessible SVG', () => {
    const svg = qrSvg('hello', { label: 'QR <code>' });
    expect(svg).toMatch(/^<svg [^>]*role="img"[^>]*aria-label="QR code"/);
    expect(svg).toContain('<path d="M');
  });
});
