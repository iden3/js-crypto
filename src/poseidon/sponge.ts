import { utils } from '../ff';

/**
 * Curve-agnostic Poseidon sponge constructions. They depend on the curve only
 * through the `hash` function they are given (BN254 or BLS12-381 Poseidon), so
 * both curves share this single implementation. This module must not import
 * from `../bls12381`: that entry point is kept out of the root bundle.
 */

/** Poseidon hash of 1 to 16 field elements. */
export type PoseidonHash = (inputs: bigint[]) => bigint;

/** Bytes packed into one field element. 31 bytes < 2^248, below both BN254 and BLS12-381 moduli. */
export const SPONGE_CHUNK_SIZE = 31;
/** Default frame size (number of field elements absorbed per permutation). */
export const SPONGE_INPUTS = 16;

/**
 * Sponge hash of `msg` split into big-endian chunks of `chunkSize` bytes, with
 * `frameSize` elements per permutation.
 *
 * Quirk kept for backwards compatibility: an empty `msg` performs no hash and
 * returns `undefined` (typed as bigint), on every curve.
 */
export function hashBytesX(
  hash: PoseidonHash,
  msg: Uint8Array,
  frameSize: number,
  chunkSize: number = SPONGE_CHUNK_SIZE
): bigint {
  const inputs: bigint[] = new Array(frameSize).fill(0n);
  let dirty = false;
  let result!: bigint;

  const fullChunks = Math.floor(msg.length / chunkSize);
  let k = 0;
  for (let i = 0; i < fullChunks; i += 1) {
    dirty = true;
    inputs[k] = utils.beBuff2int(msg.slice(chunkSize * i, chunkSize * (i + 1)));
    if (k === frameSize - 1) {
      result = hash(inputs);
      dirty = false;
      inputs.fill(0n);
      inputs[0] = result;
      k = 1;
    } else {
      k += 1;
    }
  }

  if (msg.length % chunkSize !== 0) {
    // zero-pad the tail on the right up to a full chunk
    const buff = new Uint8Array(chunkSize);
    buff.set(msg.slice(fullChunks * chunkSize));
    inputs[k] = utils.beBuff2int(buff);
    dirty = true;
  }

  if (dirty) {
    // something was not hashed in the main loop
    result = hash(inputs);
  }

  return result;
}

/** Sponge hash of field elements `inputs` with `frameSize` (2..16) elements per permutation. */
export function spongeHashX(hash: PoseidonHash, inputs: bigint[], frameSize: number): bigint {
  if (frameSize < 2 || frameSize > 16) {
    throw new Error('incorrect frame size');
  }

  // unused frame slots default to zero
  let frame: bigint[] = new Array(frameSize).fill(0n);

  let dirty = false;
  let result!: bigint;

  let k = 0;
  for (const input of inputs) {
    dirty = true;
    frame[k] = input;
    if (k === frameSize - 1) {
      result = hash(frame);
      dirty = false;
      frame = new Array(frameSize).fill(0n);
      frame[0] = result;
      k = 1;
    } else {
      k++;
    }
  }

  if (dirty) {
    result = hash(frame);
  }

  if (!result) {
    throw new Error('hash is undefined');
  }

  return result;
}
