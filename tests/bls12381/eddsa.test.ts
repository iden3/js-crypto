import { describe, expect, it } from 'vitest';
import { B8, Point, PrivateKey, PublicKey, Q, Signature, SUB_ORDER } from '../../src/bls12381';
import { Hex } from '../../src/hex';
import { bi, v } from './vectors';

const pt = (xy: string[]): Point => new Point(bi(xy[0]), bi(xy[1]));
const samePoint = (want: Point, got: Point) => {
  expect(got.x.toString(), 'x').toBe(want.x.toString());
  expect(got.y.toString(), 'y').toBe(want.y.toString());
};

describe('bls12381 eddsa', () => {
  it('matches the circuits vectors', () => {
    expect(v.eddsa).toHaveLength(4);
    for (const key of v.eddsa) {
      const prv = new PrivateKey(Hex.decodeString(key.prv));
      expect(prv.hex()).toBe(key.prv);

      const pub = prv.public();
      samePoint(pt(key.pub), pub.p);
      expect(pub.hex()).toBe(key.pubPacked);
      samePoint(pt(key.pub), PublicKey.fromHex(key.pubPacked).p);

      expect(key.sigs).toHaveLength(5);
      for (const tc of key.sigs) {
        const msg = bi(tc.msg);
        const sig = prv.signPoseidon(msg);
        samePoint(pt(tc.R8), sig.r8);
        expect(sig.s.toString()).toBe(tc.S);
        expect(sig.hex()).toBe(tc.packed);
        expect(pub.verifyPoseidon(msg, sig), `key ${key.prv} msg ${tc.msg}`).toBe(true);

        // Verify the signature as circuits produced it, from its compressed form.
        const dec = Signature.fromCompressed(Hex.decodeString(tc.packed));
        samePoint(pt(tc.R8), dec.r8);
        expect(dec.s.toString()).toBe(tc.S);
        expect(pub.verifyPoseidon(msg, dec)).toBe(true);
      }
    }
  });

  it('scalar is the pruned blake-512 half shifted by 3', () => {
    const prv = new PrivateKey(Hex.decodeString(v.eddsa[0].prv));
    samePoint(pt(v.eddsa[0].pub), B8.mul(prv.scalar()));
  });

  it('signs and verifies with random keys', () => {
    for (let i = 0; i < 10; i++) {
      const prv = PrivateKey.random();
      const pub = prv.public();
      expect(pub.p.inSubGroup()).toBe(true);

      const msg = BigInt(1000 + i);
      const sig = prv.signPoseidon(msg);
      expect(sig.r8.inSubGroup()).toBe(true);
      expect(sig.s < SUB_ORDER).toBe(true);
      expect(pub.verifyPoseidon(msg, sig)).toBe(true);
    }
  });

  it('signature is deterministic', () => {
    const prv = PrivateKey.random();
    expect(prv.signPoseidon(42n).compress()).toEqual(prv.signPoseidon(42n).compress());
  });

  it('copies the private key buffer', () => {
    const buf = new Uint8Array(32).fill(7);
    const prv = new PrivateKey(buf);
    const hex = prv.hex();
    buf.fill(0);
    expect(prv.hex()).toBe(hex);
  });

  describe('verify failures', () => {
    const prv = PrivateKey.random();
    const pub = prv.public();
    const msg = 1234n;
    const sig = prv.signPoseidon(msg);

    it('accepts the original signature', () => {
      expect(pub.verifyPoseidon(msg, sig)).toBe(true);
    });

    it('rejects a tampered message', () => {
      expect(pub.verifyPoseidon(1235n, sig)).toBe(false);
    });

    it('rejects a tampered S', () => {
      expect(pub.verifyPoseidon(msg, new Signature(sig.r8, (sig.s + 1n) % SUB_ORDER))).toBe(false);
    });

    it('rejects a tampered R8', () => {
      expect(pub.verifyPoseidon(msg, new Signature(sig.r8.mul(2n), sig.s))).toBe(false);
    });

    it('rejects S out of [0, SUB_ORDER)', () => {
      // S + SUB_ORDER satisfies the verification equation, because the points
      // have order SUB_ORDER, so only the range check rejects it.
      expect(pub.verifyPoseidon(msg, new Signature(sig.r8, sig.s + SUB_ORDER))).toBe(false);
      expect(pub.verifyPoseidon(msg, new Signature(sig.r8, SUB_ORDER))).toBe(false);
      expect(pub.verifyPoseidon(msg, new Signature(sig.r8, sig.s - SUB_ORDER))).toBe(false);
      expect(pub.verifyPoseidon(msg, new Signature(sig.r8, -1n))).toBe(false);
    });

    it('rejects a different key', () => {
      expect(PrivateKey.random().public().verifyPoseidon(msg, sig)).toBe(false);
    });

    it('rejects R8 or key not on the curve', () => {
      const off = new Point(1n, 1n);
      expect(pub.verifyPoseidon(msg, new Signature(off, sig.s))).toBe(false);
      expect(new PublicKey(off).verifyPoseidon(msg, sig)).toBe(false);
    });

    it('rejects malformed input', () => {
      expect(pub.verifyPoseidon(msg, undefined as unknown as Signature)).toBe(false);
      expect(pub.verifyPoseidon(msg, {} as Signature)).toBe(false);
      expect(pub.verifyPoseidon(Q, sig)).toBe(false);
      expect(pub.verifyPoseidon(-1n, sig)).toBe(false);
      expect(pub.verifyPoseidon(undefined as unknown as bigint, sig)).toBe(false);
    });
  });

  it('sign rejects a message outside the field', () => {
    const prv = PrivateKey.random();
    expect(() => prv.signPoseidon(Q)).toThrow();
    expect(() => prv.signPoseidon(-1n)).toThrow();
    expect(() => prv.signPoseidon(Q - 1n)).not.toThrow();
  });

  it('round trips the encodings', () => {
    const prv = PrivateKey.random();
    const pub = prv.public();
    samePoint(pub.p, PublicKey.fromCompressed(pub.compress()).p);
    samePoint(pub.p, PublicKey.fromHex(pub.hex()).p);

    const sig = prv.signPoseidon(7n);
    const sig2 = Signature.fromCompressed(sig.compress());
    samePoint(sig.r8, sig2.r8);
    expect(sig2.s).toBe(sig.s);
  });

  it('rejects malformed encodings', () => {
    expect(() => new PrivateKey(new Uint8Array(31))).toThrow();
    expect(() => PublicKey.fromHex('abcd')).toThrow();
    expect(() => PublicKey.fromCompressed(new Uint8Array(32).fill(0xff))).toThrow();
    expect(() => Signature.fromCompressed(new Uint8Array(63))).toThrow();
  });
});
