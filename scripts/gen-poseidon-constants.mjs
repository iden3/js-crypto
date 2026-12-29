// Generates a Poseidon constants JSON from a Go constants table.
//
// The source is mdehoog/poseidon, pinned by commit and checked by sha256.
// Generating the table from a pinned upstream file, rather than pasting it in,
// is what makes the constants reproducible and auditable.
//
//   node scripts/gen-poseidon-constants.mjs bls12381 > src/bls12381/poseidon-constants-opt.json
//
// Pass a local copy as the second argument to skip the download:
//
//   node scripts/gen-poseidon-constants.mjs bls12381 ./bls12_381.go > out.json
//
// Output matches src/poseidon/poseidon-constants-opt.json: every field element
// is its minimal big-endian byte string in base64, which is what
// ff/utils.unStringifyBigInts reads.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { argv, exit, stderr, stdout } from 'node:process';

const SOURCES = {
  bls12381: {
    commit: 'ba6c393a580244523ff5738c05a522b9d464c64a',
    path: 'constants/bls12_381.go',
    sha256: '5209db6e25af4e4b4906adf5edcb41479b219bcf2f37bfe539c8886c9d607a16',
    // BLS12-381 scalar field modulus.
    modulus: 0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001n
  }
};

function rawURL({ commit, path }) {
  return `https://raw.githubusercontent.com/mdehoog/poseidon/${commit}/${path}`;
}

// parseGoLiteral reads the Go composite literal that starts at `from` and
// returns it as nested arrays of strings. Go's typed element prefixes
// ([][]string{...}) carry no information once the nesting is known, so the
// brace structure alone drives the parse.
function parseGoLiteral(src, from) {
  let i = src.indexOf('{', from);
  if (i < 0) throw new Error('no literal found');
  const stack = [];
  let current = null;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"') {
      const end = src.indexOf('"', i + 1);
      if (end < 0) throw new Error('unterminated string');
      if (current === null) throw new Error('string outside a literal');
      current.push(src.slice(i + 1, end));
      i = end;
    } else if (ch === '{') {
      const next = [];
      if (current !== null) current.push(next);
      stack.push(current);
      current = next;
    } else if (ch === '}') {
      const parent = stack.pop();
      if (parent === undefined) throw new Error('unbalanced braces');
      if (parent === null) return { value: current, end: i };
      current = parent;
    }
  }
  throw new Error('unbalanced braces');
}

// stringField reads one `Name: "..."` entry of the Go struct literal.
function stringField(src, name) {
  const m = new RegExp(`\\n\\t+${name}:[ \\t]*"([0-9a-fA-F]+)"`).exec(src);
  if (!m) throw new Error(`field ${name} not found`);
  return m[1];
}

// field reads one `Name: <literal>` entry of the Go struct literal.
function field(src, name) {
  const at = new RegExp(`\\n\\t+${name}:[ \\t]`).exec(src);
  if (!at) throw new Error(`field ${name} not found`);
  return parseGoLiteral(src, at.index).value;
}

// encode turns a base-16 field element into the minimal big-endian base64 that
// unStringifyBigInts decodes back to the same bigint.
function encode(hex, modulus) {
  const v = BigInt(`0x${hex}`);
  if (v < 0n || v >= modulus) throw new Error(`constant ${hex} is outside the field`);
  let h = v.toString(16);
  if (h.length % 2 === 1) h = `0${h}`;
  return Buffer.from(h, 'hex').toString('base64');
}

function encodeDeep(node, modulus) {
  return Array.isArray(node) ? node.map((n) => encodeDeep(n, modulus)) : encode(node, modulus);
}

const [, , curve, localPath] = argv;
const source = SOURCES[curve];
if (!source) {
  stderr.write(`usage: gen-poseidon-constants.mjs <${Object.keys(SOURCES).join('|')}> [file]\n`);
  exit(2);
}

const src = localPath
  ? await readFile(localPath, 'utf8')
  : await fetch(rawURL(source)).then((r) => {
      if (!r.ok) throw new Error(`${rawURL(source)}: HTTP ${r.status}`);
      return r.text();
    });

const digest = createHash('sha256').update(src, 'utf8').digest('hex');
if (digest !== source.sha256) {
  throw new Error(`source sha256 is ${digest}, want ${source.sha256}`);
}

const f = stringField(src, 'F');
if (BigInt(`0x${f}`) !== source.modulus) {
  throw new Error(`constants are for field ${f}, not ${curve}`);
}

const out = {};
for (const name of ['C', 'M', 'P', 'S']) {
  out[name] = encodeDeep(field(src, name), source.modulus);
}
stdout.write(JSON.stringify(out));
stderr.write(`ok: ${curve} constants from ${rawURL(source)} (sha256 ${digest})\n`);
