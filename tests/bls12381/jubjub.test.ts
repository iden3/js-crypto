import { describe, expect, it } from 'vitest';
import {
  A,
  B8,
  D,
  DecompressError,
  ORDER,
  Point,
  packSignY,
  pointCoordSign,
  pointFromSignAndY,
  Q,
  SUB_ORDER,
  unpackSignY
} from '../../src/bls12381';
import { Hex } from '../../src/hex';
import { bi, v } from './vectors';

const pt = (xy: string[]): Point => new Point(bi(xy[0]), bi(xy[1]));
const hexTo32Bytes = (s: string): Uint8Array => {
  const b = Hex.decodeString(s);
  expect(b).toHaveLength(32);
  return b;
};
const samePoint = (want: Point, got: Point) => {
  expect(got.x.toString(), 'x').toBe(want.x.toString());
  expect(got.y.toString(), 'y').toBe(want.y.toString());
};
const mulVectorPoint = (k: string): Point => {
  const m = v.mul.find((tc) => tc.k === k);
  if (!m) throw new Error(`no mul vector for k=${k}`);
  return pt(m.point);
};
const decompressCode = (f: () => unknown): string | undefined => {
  try {
    f();
  } catch (e) {
    if (e instanceof DecompressError) return e.code;
    throw e;
  }
  return undefined;
};

describe('bls12381 jubjub', () => {
  it('curve constants match the vectors', () => {
    expect(Q.toString()).toBe(v.q);
    expect(A.toString()).toBe(v.jubjub.a);
    expect(D.toString()).toBe(v.jubjub.d);
    expect(SUB_ORDER.toString()).toBe(v.jubjub.subOrder);
    expect(ORDER.toString()).toBe(v.jubjub.order);
    expect(ORDER).toBe(8n * SUB_ORDER);
    samePoint(pt(v.jubjub.base8), B8);
  });

  it('B8 is a point of order SUB_ORDER, 8 times the generator', () => {
    expect(B8.inCurve()).toBe(true);
    expect(B8.inSubGroup()).toBe(true);
    const identity = Point.identity();
    samePoint(identity, B8.mul(SUB_ORDER));
    samePoint(identity, B8.mul(ORDER));
    expect(B8.y).not.toBe(identity.y);
    samePoint(B8, pt(v.jubjub.generator).mul(8n));
  });

  it('multiplies like the mul vectors', () => {
    expect(v.mul).toHaveLength(10);
    for (const tc of v.mul) {
      const got = B8.mul(bi(tc.k));
      samePoint(pt(tc.point), got);
      expect(got.inCurve(), `k=${tc.k}`).toBe(true);
      expect(Hex.encodeString(got.compress()), `k=${tc.k}`).toBe(tc.packed);
    }
  });

  it('mul returns a new point and keeps its operand', () => {
    const q = new Point(B8.x, B8.y);
    const res = q.mul(2n);
    samePoint(mulVectorPoint('2'), res);
    samePoint(B8, q);
  });

  it('multiplies by a negative scalar', () => {
    const neg = B8.mul(-3n);
    samePoint(Point.identity(), neg.add(mulVectorPoint('3')));
  });

  it('adds like the add vectors', () => {
    expect(v.add).toHaveLength(2);
    for (const tc of v.add) {
      const sum = pt(tc.a).add(pt(tc.b));
      samePoint(pt(tc.sum), sum);
      expect(sum.inCurve()).toBe(true);
    }
  });

  it('equals compares coordinates', () => {
    expect(B8.equals(new Point(B8.x, B8.y))).toBe(true);
    expect(B8.equals(Point.identity())).toBe(false);
  });

  it('inCurve', () => {
    expect(Point.identity().inCurve()).toBe(true);
    expect(new Point(1n, 1n).inCurve()).toBe(false);
    // Coordinates must be canonical.
    expect(new Point(Q, 1n).inCurve()).toBe(false);
    expect(new Point(0n, Q + 1n).inCurve()).toBe(false);
    expect(new Point(0n, -1n).inCurve()).toBe(false);
  });

  it('inSubGroup', () => {
    expect(Point.identity().inSubGroup()).toBe(true);
    // (0, -1) is on the curve and has order 2, so it is outside the subgroup.
    const order2 = new Point(0n, Q - 1n);
    expect(order2.inCurve()).toBe(true);
    expect(order2.inSubGroup()).toBe(false);
    expect(new Point(1n, 1n).inSubGroup()).toBe(false);
  });

  it('compresses and decompresses the mul vectors', () => {
    let sawLargeY = false;
    for (const tc of v.mul) {
      const want = pt(tc.point);
      const packed = hexTo32Bytes(tc.packed);

      const got = Point.decompress(packed);
      samePoint(want, got);
      expect(got.compress()).toEqual(packed);

      const { sign, y } = unpackSignY(packed);
      expect(sign).toBe(pointCoordSign(want.x));
      expect(y).toBe(want.y);
      expect(packSignY(sign, y)).toEqual(packed);

      if (want.y.toString(2).length === 255) sawLargeY = true;
    }
    // Q is 255 bits, so y can use bit 254. Make sure the vectors cover it.
    expect(sawLargeY, 'no mul vector has a 255-bit y').toBe(true);
  });

  it('keeps bit 254 of y when packing', () => {
    const y = Q - 1n;
    expect(y.toString(2)).toHaveLength(255);
    for (const sign of [false, true]) {
      const buf = packSignY(sign, y);
      expect((buf[31] & 0x80) !== 0).toBe(sign);
      expect(unpackSignY(buf)).toEqual({ sign, y });
    }
  });

  it('unpackSignY does not modify its input', () => {
    const buf = packSignY(true, Q - 1n);
    const copy = Uint8Array.from(buf);
    unpackSignY(buf);
    expect(buf).toEqual(copy);
  });

  it('pointCoordSign boundaries', () => {
    const half = Q >> 1n;
    expect(pointCoordSign(0n)).toBe(false);
    expect(pointCoordSign(half)).toBe(false);
    expect(pointCoordSign(half + 1n)).toBe(true);
    expect(pointCoordSign(Q - 1n)).toBe(true);
  });

  it('rejects invalid compressed points', () => {
    // y >= Q.
    expect(decompressCode(() => pointFromSignAndY(false, Q))).toBe('y-not-in-field');
    expect(decompressCode(() => pointFromSignAndY(false, Q + 5n))).toBe('y-not-in-field');
    expect(decompressCode(() => pointFromSignAndY(false, -1n))).toBe('y-not-in-field');

    // 2^255-1 with the sign bit cleared is >= Q.
    expect(decompressCode(() => Point.decompress(new Uint8Array(32).fill(0xff)))).toBe(
      'y-not-in-field'
    );

    // A y for which x^2 is not a quadratic residue. Find the smallest one.
    let bad: bigint | undefined;
    for (let y = 2n; y < 100n; y++) {
      const code = decompressCode(() => pointFromSignAndY(false, y));
      if (code !== undefined) {
        expect(code).toBe('x-not-square');
        bad = y;
        break;
      }
    }
    expect(bad, 'expected a y with no curve point').toBeDefined();
    const badY = bad as bigint;
    expect(decompressCode(() => pointFromSignAndY(true, badY))).toBe('x-not-square');
    expect(decompressCode(() => Point.decompress(packSignY(false, badY)))).toBe('x-not-square');

    // x == 0 has a single encoding: sign bit clear.
    samePoint(Point.identity(), pointFromSignAndY(false, 1n));
    expect(decompressCode(() => pointFromSignAndY(true, 1n))).toBe('x-sign-zero');
  });

  it('pointFromSignAndY round trip', () => {
    const p = B8.mul(123456789n);
    samePoint(p, pointFromSignAndY(pointCoordSign(p.x), p.y));

    // The other sign gives the negated x.
    const neg = pointFromSignAndY(!pointCoordSign(p.x), p.y);
    expect(neg.x).toBe(Q - p.x);
    expect(neg.inCurve()).toBe(true);
  });

  it('decompress rejects a wrong length', () => {
    expect(() => Point.decompress(new Uint8Array(31))).toThrow();
  });
});
