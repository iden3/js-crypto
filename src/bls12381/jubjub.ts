import { F1Field, utils } from '../ff';
import { Q } from './poseidon';

/** -1 mod Q, one of the Jubjub constants. */
export const A = Q - 1n;
/** One of the Jubjub constants. */
export const D = 19257038036680949359750312669786877991949435402254120286184196891950884077233n;
/** Order of the subgroup of the Jubjub curve that contains the points we use. */
export const SUB_ORDER =
  6554484396890773809930967563523245729705921265872317281365359162392183254199n;
/** Order of the Jubjub curve. */
export const ORDER = SUB_ORDER << 3n;

export { Q };

const F = new F1Field(Q);

/** Reasons a compressed point can be rejected. */
export type DecompressErrorCode =
  | 'y-not-in-field'
  | 'division-by-zero'
  | 'x-not-square'
  | 'x-sign-zero';

const DECOMPRESS_MESSAGES: Record<DecompressErrorCode, string> = {
  'y-not-in-field': 'p.y >= Q',
  'division-by-zero': 'division by 0',
  'x-not-square': 'x is not a square mod q',
  'x-sign-zero': 'x is 0 but the sign bit is set'
};

/** Thrown when a point cannot be decompressed. `code` tells the cases apart. */
export class DecompressError extends Error {
  readonly code: DecompressErrorCode;

  constructor(code: DecompressErrorCode) {
    super(DECOMPRESS_MESSAGES[code]);
    this.name = 'DecompressError';
    this.code = code;
  }
}

const inField = (...vs: bigint[]): boolean => vs.every((v) => v >= 0n && v < Q);

/** A point in projective coordinates, internal to the group law. */
type Projective = { x: bigint; y: bigint; z: bigint };

/** add-2008-bbjlp, https://hyperelliptic.org/EFD/g1p/auto-twisted-projective.html#addition-add-2008-bbjlp */
function addProjective(q: Projective, o: Projective): Projective {
  const a = F.mul(q.z, o.z);
  const b = F.square(a);
  const c = F.mul(q.x, o.x);
  const d = F.mul(q.y, o.y);
  const e = F.mul(F.mul(D, c), d);
  const f = F.sub(b, e);
  const g = F.add(b, e);
  const x1y1x2y2 = F.mul(F.add(q.x, q.y), F.add(o.x, o.y));
  const x3 = F.mul(F.mul(F.sub(F.sub(x1y1x2y2, c), d), a), f);
  const y3 = F.mul(F.mul(F.sub(d, F.mul(A, c)), a), g);
  const z3 = F.mul(f, g);
  return { x: x3, y: y3, z: z3 };
}

/** Whether `a` is a nonzero square mod Q (Euler's criterion). */
const isSquare = (a: bigint): boolean => F.pow(a, Q >> 1n) === 1n;

/**
 * A point of the Jubjub curve in affine coordinates. Points produced by this
 * module have both coordinates reduced mod Q. The constructor stores what it
 * is given, so `inCurve` can reject non-canonical coordinates.
 */
export class Point {
  readonly x: bigint;
  readonly y: bigint;

  constructor(x: bigint, y: bigint) {
    this.x = x;
    this.y = y;
  }

  /** The identity of the curve, (0, 1). */
  static identity(): Point {
    return new Point(0n, 1n);
  }

  /**
   * Decompresses a 32 byte buffer: y in little endian and the sign of x in the
   * most significant bit of the last byte (circomlib packPoint).
   */
  static decompress(buf: Uint8Array): Point {
    const { sign, y } = unpackSignY(buf);
    return pointFromSignAndY(sign, y);
  }

  private projective(): Projective {
    return { x: F.e(this.x), y: F.e(this.y), z: F.one };
  }

  private static fromProjective(p: Projective): Point {
    if (p.z === 0n) {
      return new Point(0n, 0n);
    }
    const zInv = F.inv(p.z);
    return new Point(F.mul(p.x, zInv), F.mul(p.y, zInv));
  }

  /** Returns this + other. */
  add(other: Point): Point {
    return Point.fromProjective(addProjective(this.projective(), other.projective()));
  }

  /**
   * Returns scalar * this. A negative scalar multiplies the negated point,
   * -(x, y) = (-x, y). Not constant time.
   */
  mul(scalar: bigint): Point {
    let res: Projective = { x: 0n, y: 1n, z: 1n };
    let exp = this.projective();
    let k = scalar;
    if (k < 0n) {
      k = -k;
      exp = { ...exp, x: F.neg(exp.x) };
    }
    for (; k > 0n; k >>= 1n) {
      if (k & 1n) {
        res = addProjective(res, exp);
      }
      exp = addProjective(exp, exp);
    }
    return Point.fromProjective(res);
  }

  /** Whether the point is on the curve. Coordinates must be in [0, Q). */
  inCurve(): boolean {
    if (!inField(this.x, this.y)) {
      return false;
    }
    // A * x^2 + y^2 = 1 + D * x^2 * y^2
    const x2 = F.square(this.x);
    const y2 = F.square(this.y);
    const lhs = F.add(F.mul(A, x2), y2);
    const rhs = F.add(F.mul(F.mul(D, x2), y2), 1n);
    return lhs === rhs;
  }

  /** Whether the point is on the curve and in the subgroup of order SUB_ORDER. */
  inSubGroup(): boolean {
    if (!this.inCurve()) {
      return false;
    }
    return this.mul(SUB_ORDER).equals(Point.identity());
  }

  /** Compresses the point to 32 bytes (circomlib packPoint). */
  compress(): Uint8Array {
    return packSignY(pointCoordSign(this.x), this.y);
  }

  equals(other: Point): boolean {
    return this.x === other.x && this.y === other.y;
  }
}

/**
 * B8 is a base point of the subgroup: 8 times the zkcrypto Jubjub
 * FULL_GENERATOR, the point known as Base8.
 */
export const B8 = new Point(
  28336281903124990867587793011069573392383982287722241916350956173377953689573n,
  39385640392217313770878525135509063452020585410343666726093009378539878503883n
);

// The addition formulas are complete only when A is a square and D is not,
// and every group operation here relies on that.
if (!isSquare(A) || isSquare(D)) {
  throw new Error('jubjub: A must be a square and D a non-square');
}
if (!B8.inSubGroup() || B8.x === 0n) {
  throw new Error('jubjub: B8 is not a point of order SUB_ORDER');
}

/**
 * Returns the sign of the coordinate: false if c <= (Q-1)/2, true otherwise.
 */
export function pointCoordSign(c: bigint): boolean {
  return c > Q >> 1n;
}

/**
 * Packs the sign and the coordinate y of a point into 32 bytes. Does not
 * check that the values belong to a point of the curve.
 */
export function packSignY(sign: boolean, y: bigint): Uint8Array {
  const buf = utils.leInt2Buff(y, 32);
  if (sign) {
    buf[31] |= 0x80;
  }
  return buf;
}

/**
 * Returns the sign and the coordinate y of a compressed point, without
 * checking that it belongs to the curve. Does not modify `buf`.
 */
export function unpackSignY(buf: Uint8Array): { sign: boolean; y: bigint } {
  if (buf.length !== 32) {
    throw new Error('buf must be 32 bytes');
  }
  const copy = Uint8Array.from(buf);
  const sign = (copy[31] & 0x80) !== 0;
  copy[31] &= 0x7f;
  return { sign, y: utils.leBuff2int(copy) };
}

/**
 * Returns a Point from a sign and the y coordinate. Throws DecompressError if
 * y is not in [0, Q) or if there is no x such that (x, y) is on the curve.
 * These are the cases rejected by circomlib's unpackPoint, plus x = 0 with the
 * sign bit set, which is not the encoding `compress` produces.
 */
export function pointFromSignAndY(sign: boolean, y: bigint): Point {
  if (y < 0n || y >= Q) {
    throw new DecompressError('y-not-in-field');
  }
  const y2 = F.square(y);
  const num = F.sub(1n, y2); // 1 - y^2
  const den = F.sub(A, F.mul(D, y2)); // A - D * y^2
  // A / D is a non-square, so den never vanishes; kept for parity with Go.
  if (den === 0n) {
    throw new DecompressError('division-by-zero');
  }
  const x2 = F.div(num, den);
  const root = F.sqrt(x2);
  if (root === null) {
    throw new DecompressError('x-not-square');
  }
  let x = root;
  if (pointCoordSign(x) !== sign) {
    if (x === 0n) {
      // -0 == 0, so this encoding is not the one compress produces.
      throw new DecompressError('x-sign-zero');
    }
    x = Q - x;
  }
  return new Point(x, y);
}
