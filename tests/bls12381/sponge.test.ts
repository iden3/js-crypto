import { describe, expect, it } from 'vitest';
import { poseidon as bn254 } from '../../src';
import { poseidon, Q } from '../../src/bls12381';

const seqBytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => i % 256);
const hex = (n: bigint) => n.toString(16).padStart(64, '0');
const enc = (s: string) => new TextEncoder().encode(s);

// Cross-implementation vectors: the sponge of github.com/iden3/go-hash-utils
// (branch feat/bls12381, sponge.TestBLS12381Golden) over go-iden3-crypto's
// bls12381.Hash. That is an independent Go implementation of the sponge and of
// Poseidon, but its authors describe the digests as regression locks, not
// circuit-verified reference vectors. Treat as cross-implementation agreement
// with Go, not as circuits interop.
describe('bls12381 poseidon hashBytes: go-hash-utils vectors', () => {
  const bytesCases: [string, Uint8Array, number, string][] = [
    [
      'short frame16',
      enc('hello'),
      16,
      '3283b858e3c1ec692b16b3d98ab7db33a0e65bb4c6834ccc58d60a6cf4feb6bb'
    ],
    [
      'short frame4',
      enc('hello'),
      4,
      '06f30bff2e3ff85f3d4d3436f1638a5821355ef76aac0772b9587631512aadcb'
    ],
    [
      '56 bytes frame16',
      enc('The quick brown fox jumps over the lazy dog, twice over.'),
      16,
      '108286e19c1e5a39175c1fecfa94de627ca08a973db83ed4508d04ff8034afa7'
    ],
    [
      '56 bytes frame4',
      enc('The quick brown fox jumps over the lazy dog, twice over.'),
      4,
      '584b8cc4f3fa1bf1f47832bed4275e978906cd250b73882a09a8bb215352e66f'
    ],
    [
      '162 bytes frame16',
      seqBytes(31 * 5 + 7),
      16,
      '2d1a9080f5c3da1b7eafa7b4f634dd45f2a480f9d9df4397eb5a09131b43a742'
    ],
    [
      '162 bytes frame4',
      seqBytes(31 * 5 + 7),
      4,
      '6a91a2cf26015d503be7a82a26a19c8d81ed61d78b5ac786b23e4c12655e0730'
    ]
  ];
  for (const [name, msg, frame, want] of bytesCases) {
    it(`hashBytesX ${name}`, () => {
      expect(hex(poseidon.hashBytesX(msg, frame))).toBe(want);
    });
  }

  it('hashBytes uses frame size 16', () => {
    expect(hex(poseidon.hashBytes(enc('hello')))).toBe(bytesCases[0][3]);
  });

  const input = [1n, 2n, 3n, 4n, 5n];
  it('spongeHashX frame16', () => {
    expect(hex(poseidon.spongeHashX(input, 16))).toBe(
      '48a02d72398622ce57e52935d7f683fc4c9d24af4afd21a18febcb32449090fc'
    );
  });
  it('spongeHashX frame3', () => {
    expect(hex(poseidon.spongeHashX(input, 3))).toBe(
      '4e9abfadbd5df08d87fb546c95dbbfaa09f8c0e4f7a6a6da5caaf2699937fd65'
    );
  });
});

// Self-consistency properties; these do not prove interop.
describe('bls12381 poseidon hashBytes: properties', () => {
  const lengths = [1, 30, 31, 32, 62, 31 * 15, 31 * 16 - 1, 31 * 16, 31 * 16 + 1, 31 * 40, 5000];

  it('is deterministic', () => {
    for (const n of lengths) {
      expect(poseidon.hashBytes(seqBytes(n))).toBe(poseidon.hashBytes(seqBytes(n)));
    }
  });

  it('is in [0, Q) for every boundary length', () => {
    for (const n of lengths) {
      const h = poseidon.hashBytes(seqBytes(n));
      expect(typeof h).toBe('bigint');
      expect(h >= 0n && h < Q, `len ${n}`).toBe(true);
    }
  });

  it('flipping one bit changes the digest', () => {
    for (const n of lengths) {
      const a = seqBytes(n);
      const b = seqBytes(n);
      b[n - 1] ^= 1;
      expect(poseidon.hashBytes(a), `len ${n}`).not.toBe(poseidon.hashBytes(b));
      const c = seqBytes(n);
      c[0] ^= 0x80;
      expect(poseidon.hashBytes(a), `len ${n} first`).not.toBe(poseidon.hashBytes(c));
    }
  });

  it('distinct lengths give distinct digests across chunk boundaries', () => {
    const seen = new Set(lengths.map((n) => poseidon.hashBytes(seqBytes(n))));
    expect(seen.size).toBe(lengths.length);
  });

  it('differs from BN254 for the same bytes', () => {
    for (const n of lengths) {
      expect(poseidon.hashBytes(seqBytes(n)), `len ${n}`).not.toBe(bn254.hashBytes(seqBytes(n)));
    }
  });

  it('a single 31-byte chunk is the Poseidon hash of its big-endian value padded to a 16-element frame', () => {
    const msg = seqBytes(31);
    const v = BigInt(`0x${Array.from(msg, (x) => x.toString(16).padStart(2, '0')).join('')}`);
    expect(poseidon.hashBytes(msg)).toBe(poseidon.hash([v, ...new Array(15).fill(0n)]));
  });

  it('empty input returns undefined, matching BN254', () => {
    // Deliberate parity with BN254 (and go-hash-utils, which returns a nil hash).
    expect(poseidon.hashBytes(new Uint8Array(0))).toBeUndefined();
    expect(poseidon.hashBytesX(new Uint8Array(0), 4)).toBeUndefined();
    expect(bn254.hashBytes(new Uint8Array(0))).toBeUndefined();
  });

  it('spongeHashX rejects bad frame sizes and empty input', () => {
    expect(() => poseidon.spongeHashX([1n], 1)).toThrow('incorrect frame size');
    expect(() => poseidon.spongeHashX([1n], 17)).toThrow('incorrect frame size');
    expect(() => poseidon.spongeHashX([], 4)).toThrow('hash is undefined');
  });
});
