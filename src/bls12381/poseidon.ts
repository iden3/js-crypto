import { F1Field, utils } from '../ff';
import { N_ROUNDS_P, type PoseidonConstants, poseidonPermutation } from '../poseidon/poseidon-core';
import { hashBytesX, SPONGE_INPUTS, spongeHashX } from '../poseidon/sponge';
import op from './poseidon-constants-opt.json';

/** Modulus of the BLS12-381 scalar field. */
export const Q = 52435875175126190479447740508185965837690552500527637822603658699938581184513n;

const F = new F1Field(Q);

const constants = utils.unStringifyBigInts(op) as PoseidonConstants;

// Pair the table with the field it was generated for: one entry per state
// width, and S holds 2t-1 values per partial round.
for (const k of ['C', 'S', 'M', 'P'] as const) {
  if (constants[k].length !== N_ROUNDS_P.length) {
    throw new Error('poseidon constants have an unexpected number of widths');
  }
}
N_ROUNDS_P.forEach((rp, i) => {
  const t = i + 2;
  if (constants.S[i].length !== (2 * t - 1) * rp) {
    throw new Error(
      `poseidon constants S for t=${t} have ${constants.S[i].length} values, want ${(2 * t - 1) * rp}`
    );
  }
});

const inField = (...vs: bigint[]): boolean => vs.every((v) => v >= 0n && v < Q);

/** Poseidon over the BLS12-381 scalar field. */
// biome-ignore lint/complexity/noStaticOnlyClass: util class
export class Poseidon {
  static F = F;

  /** Poseidon hash of `inputs` (1 to 16 field elements). */
  static hash(inputs: bigint[]): bigint {
    return Poseidon.hashWithState(inputs, 0n);
  }

  /** Like `hash`, returning the first `nOuts` elements of the final state. */
  static hashEx(inputs: bigint[], nOuts: number): bigint[] {
    return Poseidon.hashWithStateEx(inputs, 0n, nOuts);
  }

  /** Like `hash`, with a custom initial value for the capacity element. */
  static hashWithState(inputs: bigint[], initState: bigint): bigint {
    return Poseidon.hashWithStateEx(inputs, initState, 1)[0];
  }

  /** Poseidon permutation of `[initState, ...inputs]`, first `nOuts` elements. */
  static hashWithStateEx(inputs: bigint[], initState: bigint, nOuts: number): bigint[] {
    const t = inputs.length + 1;
    if (inputs.length === 0 || inputs.length > N_ROUNDS_P.length) {
      throw new Error(`invalid inputs length ${inputs.length}, max ${N_ROUNDS_P.length}`);
    }
    if (!inField(...inputs)) {
      throw new Error('inputs values not inside Finite Field');
    }
    if (!Number.isInteger(nOuts) || nOuts < 1 || nOuts > t) {
      throw new Error(`invalid nOuts ${nOuts}, min 1, max ${t}`);
    }
    if (!inField(initState)) {
      throw new Error('initState values not inside Finite Field');
    }
    return poseidonPermutation(F, constants, inputs, initState, nOuts);
  }

  /**
   * Sponge hash of `msg` split into blocks of 31 bytes, 16 elements per
   * permutation. Same construction as BN254 `Poseidon.hashBytes`. 31 bytes
   * (< 2^248) always fit in the BLS12-381 field, so no reduction is needed.
   *
   * Empty input: like BN254, no hash is performed and `undefined` is returned
   * (typed as bigint), for consistency across curves.
   */
  static hashBytes(msg: Uint8Array): bigint {
    return Poseidon.hashBytesX(msg, SPONGE_INPUTS);
  }

  /** Like `hashBytes`, with a configurable frame size. Empty input returns `undefined`. */
  static hashBytesX(msg: Uint8Array, frameSize: number): bigint {
    return hashBytesX(Poseidon.hash, msg, frameSize);
  }

  /** Sponge hash of field elements with a configurable frame size (2..16). */
  static spongeHashX(inputs: bigint[], frameSize: number): bigint {
    return spongeHashX(Poseidon.hash, inputs, frameSize);
  }
}

export const poseidon = Poseidon;
