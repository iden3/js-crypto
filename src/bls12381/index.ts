/**
 * The primitives that iden3 uses over the BLS12-381 scalar field: the
 * Poseidon hash, the Jubjub twisted Edwards curve and EdDSA-Poseidon
 * signatures on it.
 *
 * It is the counterpart of the root entry's `poseidon` and `babyjub` exports,
 * which work over BN254.
 *
 * This is a separate entry point (`@iden3/js-crypto/bls12381`) so the 1.1 MB
 * Poseidon constants table stays out of the root bundle. Names such as
 * `PrivateKey`, `PublicKey` and `Signature` also exist in the root entry for
 * BabyJubJub; import them from one entry or the other, not both.
 */
export { PrivateKey, PublicKey, Signature } from './eddsa';
export {
  A,
  B8,
  D,
  DecompressError,
  type DecompressErrorCode,
  ORDER,
  Point,
  packSignY,
  pointCoordSign,
  pointFromSignAndY,
  SUB_ORDER,
  unpackSignY
} from './jubjub';
export * from './poseidon';
