import type { F1Field } from '../ff';

export type PoseidonConstants = {
  C: bigint[][];
  S: bigint[][];
  M: bigint[][][];
  P: bigint[][][];
};

export const N_ROUNDS_F = 8;
export const N_ROUNDS_P = [56, 57, 56, 60, 60, 63, 64, 63, 60, 66, 60, 65, 70, 60, 64, 68];

/**
 * Poseidon permutation over the field `F` with the constants table `c`.
 * The state is `[initState, ...inputs]`. Returns the first `nOuts` elements of
 * the final state, already normalized. Arguments are not validated.
 */
export function poseidonPermutation(
  F: F1Field,
  c: PoseidonConstants,
  inputs: bigint[],
  initState: bigint,
  nOuts: number
): bigint[] {
  const pow5 = (a: bigint): bigint => F.mul(a, F.square(F.square(a)));

  const t = inputs.length + 1;
  const nRoundsF = N_ROUNDS_F;
  const nRoundsP = N_ROUNDS_P[t - 2];
  const C = c.C[t - 2];
  const S = c.S[t - 2];
  const M = c.M[t - 2];
  const P = c.P[t - 2];

  let state: bigint[] = [F.e(initState), ...inputs.map((a) => F.e(a))];

  state = state.map((a, i) => F.add(a, C[i]));

  for (let r = 0; r < nRoundsF / 2 - 1; r++) {
    state = state.map((a) => pow5(a));
    state = state.map((a, i) => F.add(a, C[(r + 1) * t + i]));
    state = state.map((_, i) => state.reduce((acc, a, j) => F.add(acc, F.mul(M[j][i], a)), F.zero));
  }
  state = state.map((a) => pow5(a));
  state = state.map((a, i) => F.add(a, C[(nRoundsF / 2 - 1 + 1) * t + i]));
  state = state.map((_, i) => state.reduce((acc, a, j) => F.add(acc, F.mul(P[j][i], a)), F.zero));
  for (let r = 0; r < nRoundsP; r++) {
    state[0] = pow5(state[0]);
    state[0] = F.add(state[0], C[(nRoundsF / 2 + 1) * t + r]);

    const s0 = state.reduce((acc, a, j) => {
      return F.add(acc, F.mul(S[(t * 2 - 1) * r + j], a));
    }, F.zero);
    for (let k = 1; k < t; k++) {
      state[k] = F.add(state[k], F.mul(state[0], S[(t * 2 - 1) * r + t + k - 1]));
    }
    state[0] = s0;
  }
  for (let r = 0; r < nRoundsF / 2 - 1; r++) {
    state = state.map((a) => pow5(a));
    state = state.map((a, i) => F.add(a, C[(nRoundsF / 2 + 1) * t + nRoundsP + r * t + i]));
    state = state.map((_, i) => state.reduce((acc, a, j) => F.add(acc, F.mul(M[j][i], a)), F.zero));
  }
  state = state.map((a) => pow5(a));
  state = state.map((_, i) => state.reduce((acc, a, j) => F.add(acc, F.mul(M[j][i], a)), F.zero));

  return state.slice(0, nOuts).map((a) => F.normalize(a));
}
