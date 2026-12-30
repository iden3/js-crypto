import { describe, expect, it } from 'vitest';
import { poseidon, Q } from '../../src/bls12381';
import { bi, bis, v } from './vectors';

describe('bls12381 poseidon', () => {
  it('field is the BLS12-381 scalar field', () => {
    expect(Q).toBe(bi(v.q));
    expect(poseidon.F.p).toBe(Q);
  });

  it('matches the poseidon vectors', () => {
    expect(v.poseidon).toHaveLength(48);
    for (const tc of v.poseidon) {
      expect(poseidon.hash(bis(tc.inputs)).toString(), `${tc.inputs.length} inputs`).toBe(tc.out);
    }
  });

  it('matches the initState vectors', () => {
    expect(v.poseidonState.length).toBeGreaterThan(0);
    for (const tc of v.poseidonState) {
      expect(poseidon.hashWithState(bis(tc.inputs), bi(tc.initState)).toString()).toBe(tc.out);
    }
  });

  it('matches the multi-output vectors', () => {
    expect(v.poseidonMultiOut.length).toBeGreaterThan(0);
    for (const tc of v.poseidonMultiOut) {
      const hs = poseidon.hashEx(bis(tc.inputs), tc.nOut);
      expect(hs.map(String)).toEqual(tc.out);
      expect(poseidon.hashWithStateEx(bis(tc.inputs), 0n, tc.nOut)).toEqual(hs);
    }
  });

  it('hash is the first output of hashEx', () => {
    const input = [1n, 2n];
    expect(poseidon.hash(input)).toBe(poseidon.hashEx(input, 1)[0]);
  });

  it('does not modify its arguments', () => {
    const input = [1n, 2n];
    poseidon.hashWithState(input, 3n);
    expect(input).toEqual([1n, 2n]);
  });

  it('rejects invalid arguments', () => {
    expect(() => poseidon.hash([]), 'no inputs').toThrow();
    expect(() => poseidon.hash(new Array(17).fill(1n)), 'too many inputs').toThrow();
    expect(() => poseidon.hash([Q]), 'input == Q').toThrow();
    expect(() => poseidon.hash([Q + 1n]), 'input > Q').toThrow();
    expect(() => poseidon.hash([-1n]), 'negative input').toThrow();
    expect(() => poseidon.hash([Q - 1n]), 'Q-1 is the largest valid input').not.toThrow();
    expect(() => poseidon.hash(new Array(16).fill(1n)), '16 inputs').not.toThrow();

    expect(() => poseidon.hashWithState([1n], Q), 'initState == Q').toThrow();
    expect(() => poseidon.hashWithState([1n], -1n), 'negative initState').toThrow();

    expect(() => poseidon.hashEx([1n], 0), 'nOuts < 1').toThrow();
    expect(() => poseidon.hashEx([1n], 3), 'nOuts > t').toThrow();
    expect(() => poseidon.hashEx([1n], 2), 'nOuts == t').not.toThrow();
  });
});
