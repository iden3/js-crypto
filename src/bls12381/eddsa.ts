import { blake512 } from '@noble/hashes/blake1.js';
import { getRandomBytes, utils } from '../ff';
import { Hex } from '../hex';
import { B8, Point, SUB_ORDER } from './jubjub';
import { poseidon, Q } from './poseidon';

const inField = (v: bigint): boolean => v >= 0n && v < Q;

// RFC 8032 pruning, https://tools.ietf.org/html/rfc8032#page-13
function pruneBuffer(buf: Uint8Array): Uint8Array {
  buf[0] &= 0xf8;
  buf[31] &= 0x7f;
  buf[31] |= 0x40;
  return buf;
}

/** An EdDSA-Poseidon signature over Jubjub: the point R8 and the scalar S. */
export class Signature {
  readonly r8: Point;
  readonly s: bigint;

  constructor(r8: Point, s: bigint) {
    this.r8 = r8;
    this.s = s;
  }

  /** Parses 64 bytes: the compressed R8 followed by S in little endian. */
  static fromCompressed(buf: Uint8Array): Signature {
    if (buf.length !== 64) {
      throw new Error('buf must be 64 bytes');
    }
    return new Signature(Point.decompress(buf.slice(0, 32)), utils.leBuff2int(buf.slice(32, 64)));
  }

  compress(): Uint8Array {
    const buf = new Uint8Array(64);
    buf.set(this.r8.compress(), 0);
    buf.set(utils.leInt2Buff(this.s, 32), 32);
    return buf;
  }

  hex(): string {
    return Hex.encodeString(this.compress());
  }
}

/** An EdDSA public key, which is a point of the Jubjub subgroup. */
export class PublicKey {
  readonly p: Point;

  constructor(p: Point) {
    this.p = p;
  }

  static fromCompressed(buf: Uint8Array): PublicKey {
    if (buf.length !== 32) {
      throw new Error('buf must be 32 bytes');
    }
    return new PublicKey(Point.decompress(buf));
  }

  static fromHex(hexStr: string): PublicKey {
    return PublicKey.fromCompressed(Hex.decodeString(hexStr));
  }

  compress(): Uint8Array {
    return this.p.compress();
  }

  hex(): string {
    return Hex.encodeString(this.compress());
  }

  /**
   * Verifies a signature of a message in [0, Q). Like circomlib's
   * verifyPoseidon, it fails if R8 or the public key are not on the curve, or
   * if S is not in [0, SUB_ORDER). Returns false instead of throwing.
   */
  verifyPoseidon(msg: bigint, sig: Signature): boolean {
    if (typeof msg !== 'bigint' || !inField(msg)) return false;
    if (!(sig?.r8 instanceof Point) || typeof sig.s !== 'bigint') return false;
    if (!sig.r8.inCurve() || !this.p.inCurve()) return false;
    if (sig.s < 0n || sig.s >= SUB_ORDER) return false;

    // hm = H(R8.x, R8.y, A.x, A.y, msg)
    const hm = poseidon.hash([sig.r8.x, sig.r8.y, this.p.x, this.p.y, msg]);

    const left = B8.mul(sig.s); // s * B8
    const right = sig.r8.add(this.p.mul(8n * hm)); // R8 + 8 * hm * A
    return left.equals(right);
  }
}

/** An EdDSA private key, which is a 32 byte buffer. */
export class PrivateKey {
  private readonly sk: Uint8Array;

  constructor(buf: Uint8Array) {
    if (buf.length !== 32) {
      throw new Error('buf must be 32 bytes');
    }
    this.sk = Uint8Array.from(buf);
  }

  static random(): PrivateKey {
    return new PrivateKey(getRandomBytes(32));
  }

  /** The scalar s of the EdDSA standard, using blake-512. */
  scalar(): bigint {
    return utils.leBuff2int(pruneBuffer(blake512(this.sk).slice(0, 32))) >> 3n;
  }

  public(): PublicKey {
    return new PublicKey(B8.mul(this.scalar()));
  }

  hex(): string {
    return Hex.encodeString(this.sk);
  }

  /**
   * Signs a message in [0, Q), using blake-512 for buffer hashing and Poseidon
   * for field hashing. The signature is deterministic.
   */
  signPoseidon(msg: bigint): Signature {
    if (typeof msg !== 'bigint' || !inField(msg)) {
      throw new Error('message not inside Finite Field');
    }
    const h1 = blake512(this.sk);
    const s = utils.leBuff2int(pruneBuffer(h1.slice(0, 32))) >> 3n;
    const a = B8.mul(s);

    // r = H(H_{32..63}(k), msg) mod SUB_ORDER
    const rBuf = new Uint8Array(64);
    rBuf.set(h1.slice(32, 64), 0);
    rBuf.set(utils.leInt2Buff(msg, 32), 32);
    const r = utils.leBuff2int(blake512(rBuf)) % SUB_ORDER;
    const r8 = B8.mul(r);

    // hm = H(R8.x, R8.y, A.x, A.y, msg)
    const hm = poseidon.hash([r8.x, r8.y, a.x, a.y, msg]);

    // S = r + hm * 8 * s
    const S = (r + hm * 8n * s) % SUB_ORDER;
    return new Signature(r8, S);
  }
}
