import vectors from './circuits_vectors.json';

export const v = vectors;
export const bi = (s: string): bigint => BigInt(s);
export const bis = (ss: string[]): bigint[] => ss.map(bi);
