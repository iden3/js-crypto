# circuits_vectors.json

Reference vectors for Poseidon, the Jubjub curve and EdDSA-Poseidon over the
BLS12-381 scalar field. They are the contract this package must satisfy.

The algorithms are those of [circomlibjs](https://github.com/iden3/circomlibjs),
parameterized for BLS12-381 rather than BN254. The circom side they have to
agree with is the `circomlib_buses_bls12381` branch of
[circomlib](https://github.com/iden3/circomlib/tree/circomlib_buses_bls12381)
(commit `7bfbeba`): `poseidon.circom` with `poseidon_constants_bls12381.circom`,
`eddsaposeidon.circom` and `babyjub.circom`.

Poseidon here is the optimized construction, the one `poseidon.circom`
implements with the C, S, M and P constant tables. The classic construction the
same branch keeps as `poseidon_old.circom`, with
`poseidon_constants_old_bls12381.circom`, is not implemented in this package.

The file is vendored rather than generated at test time, so the vectors stay
fixed while the code under them changes.

Contents:
- `q`                 BLS12-381 scalar field modulus
- `poseidon`          48 digests: for n = 1..16, the inputs [1..n], n zeros, n copies of q-1
- `poseidonState`     digests with a non-zero initial state
- `poseidonMultiOut`  multi-output digests (nOut > 1)
- `jubjub`            a, d, generator, Base8, order, subOrder
- `mul`               Base8 * k for 10 scalars, with the circomlib-packed point
- `add`               point additions
- `eddsa`             4 keys x 5 messages: public key, R8, S, packed signature
