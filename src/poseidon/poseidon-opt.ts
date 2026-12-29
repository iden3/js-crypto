import { F1Field, Scalar, utils } from '../ff';
import op from './poseidon-constants-opt.json';
import { N_ROUNDS_P, type PoseidonConstants, poseidonPermutation } from './poseidon-core';
import { hashBytesX, SPONGE_INPUTS, spongeHashX } from './sponge';

export const OPT = utils.unStringifyBigInts(op) as PoseidonConstants;

const F = new F1Field(
  Scalar.fromString('21888242871839275222246405745257275088548364400416034343698204186575808495617')
);

// circomlibjs Poseidon bn128
// biome-ignore lint/complexity/noStaticOnlyClass: util class
export class Poseidon {
  static F = F;

  static hash(inputs: bigint[]): bigint {
    if (!(inputs.length > 0 && inputs.length <= N_ROUNDS_P.length)) {
      throw new Error('Invalid inputs');
    }

    if (inputs.some((i) => i < 0 || i >= F.p)) {
      throw new Error(`One or more inputs are not in the field: ${F.p}`);
    }

    return poseidonPermutation(F, OPT, inputs, F.zero, 1)[0];
  }

  // HashBytes returns a sponge hash of a msg byte slice split into blocks of 31 bytes
  static hashBytes(msg: Uint8Array): bigint {
    return Poseidon.hashBytesX(msg, SPONGE_INPUTS);
  }

  // hashBytesX returns a sponge hash of a msg byte slice split into blocks of 31 bytes
  static hashBytesX(msg: Uint8Array, frameSize: number): bigint {
    return hashBytesX(Poseidon.hash, msg, frameSize);
  }

  // SpongeHashX returns a sponge hash of inputs using Poseidon with configurable frame size
  static spongeHashX(inputs: bigint[], frameSize: number): bigint {
    return spongeHashX(Poseidon.hash, inputs, frameSize);
  }
}
export const poseidon = Poseidon;
