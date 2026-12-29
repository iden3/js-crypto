import { F1Field, Scalar, utils } from '../ff';
import op from './poseidon-constants-opt.json';
import { N_ROUNDS_P, type PoseidonConstants, poseidonPermutation } from './poseidon-core';

export const OPT = utils.unStringifyBigInts(op) as PoseidonConstants;

const SPONGE_INPUTS = 16;
const SPONGE_CHUNK_SIZE = 31;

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
    const inputs = new Array(frameSize).fill(BigInt(0));
    let dirty = false;
    let hash!: bigint;

    let k = 0;
    for (let i = 0; i < parseInt(`${msg.length / SPONGE_CHUNK_SIZE}`, 10); i += 1) {
      dirty = true;
      inputs[k] = utils.beBuff2int(msg.slice(SPONGE_CHUNK_SIZE * i, SPONGE_CHUNK_SIZE * (i + 1)));
      if (k === frameSize - 1) {
        hash = Poseidon.hash(inputs);
        dirty = false;
        inputs[0] = hash;
        inputs.fill(BigInt(0), 1, SPONGE_CHUNK_SIZE);
        for (let j = 1; j < frameSize; j += 1) {
          inputs[j] = BigInt(0);
        }
        k = 1;
      } else {
        k += 1;
      }
    }

    if (msg.length % SPONGE_CHUNK_SIZE !== 0) {
      const buff = new Uint8Array(SPONGE_CHUNK_SIZE);
      const slice = msg.slice(
        parseInt(`${msg.length / SPONGE_CHUNK_SIZE}`, 10) * SPONGE_CHUNK_SIZE
      );
      slice.forEach((v, idx) => {
        buff[idx] = v;
      });
      inputs[k] = utils.beBuff2int(buff);
      dirty = true;
    }

    if (dirty) {
      // we haven't hashed something in the main sponge loop and need to do hash here
      hash = Poseidon.hash(inputs);
    }

    return hash;
  }

  // SpongeHashX returns a sponge hash of inputs using Poseidon with configurable frame size
  static spongeHashX(inputs: bigint[], frameSize: number): bigint {
    if (frameSize < 2 || frameSize > 16) {
      throw new Error('incorrect frame size');
    }

    // not used frame default to zero
    let frame = new Array(frameSize).fill(BigInt(0));

    let dirty = false;
    let hash!: bigint;

    let k = 0;
    for (let i = 0; i < inputs.length; i++) {
      dirty = true;
      frame[k] = inputs[i];
      if (k === frameSize - 1) {
        hash = Poseidon.hash(frame);
        dirty = false;
        frame = new Array(frameSize).fill(BigInt(0));
        frame[0] = hash;
        k = 1;
      } else {
        k++;
      }
    }

    if (dirty) {
      // we haven't hashed something in the main sponge loop and need to do hash here
      hash = Poseidon.hash(frame);
    }

    if (!hash) {
      throw new Error('hash is undefined');
    }

    return hash;
  }
}
export const poseidon = Poseidon;
