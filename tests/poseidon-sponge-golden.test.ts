import { describe, expect, it } from 'vitest';
import { poseidon } from '../src';
import goldenJson from './golden/bn254-sponge.json';

// Golden vectors captured from the BN254 implementation BEFORE the sponge was
// extracted into src/poseidon/sponge.ts. They pin the published behavior,
// including the quirks: hashBytes/hashBytesX of an empty message return
// undefined, and spongeHashX of no inputs throws 'hash is undefined'.
const golden = goldenJson as {
  bytes: Record<string, { hashBytes: string | null; X: Record<string, string | null> }>;
  sponge: Record<string, Record<string, string>>;
};

const pat = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) % 256);
const msgs: Record<string, Uint8Array> = {
  empty: new Uint8Array(0),
  '1': pat(1),
  '30': pat(30),
  '31': pat(31),
  '32': pat(32),
  '62': pat(62),
  '63': pat(63),
  '496': pat(496),
  '497': pat(497),
  '992': pat(992),
  '4096': pat(4096),
  '10000': pat(10000),
  utf8: new TextEncoder().encode(
    'h\u00e9llo w\u00f6rld \u2014 \u65e5\u672c\u8a9e \u{1f30d} \u041f\u0440\u0438\u0432\u0435\u0442'
  ),
  zeros31: new Uint8Array(31)
};
const els = (n: number) => Array.from({ length: n }, (_, i) => BigInt(i) * 1000003n + 12345n);

describe('BN254 sponge golden vectors', () => {
  it('has a spread of cases', () => {
    expect(Object.keys(golden.bytes).sort()).toEqual(Object.keys(msgs).sort());
  });

  for (const [name, msg] of Object.entries(msgs)) {
    it(`hashBytes/hashBytesX ${name}`, () => {
      const g = golden.bytes[name];
      expect(poseidon.hashBytes(msg)?.toString() ?? null).toBe(g.hashBytes);
      for (const [f, want] of Object.entries(g.X)) {
        expect(poseidon.hashBytesX(msg, Number(f))?.toString() ?? null).toBe(want);
      }
    });
  }

  for (const [n, byFrame] of Object.entries(golden.sponge)) {
    it(`spongeHashX with ${n} inputs`, () => {
      for (const [f, want] of Object.entries(byFrame)) {
        let got: string;
        try {
          got = poseidon.spongeHashX(els(Number(n)), Number(f)).toString();
        } catch (e) {
          got = `throws:${(e as Error).message}`;
        }
        expect(got, `frame ${f}`).toBe(want);
      }
    });
  }
});
