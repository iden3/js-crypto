import { exit } from 'node:process';
import { build } from 'esbuild';

import pkg from '../package.json' with { type: 'json' };

const external = [
  ...Object.keys(pkg.dependencies || {}),
  ...Object.keys(pkg.peerDependencies || {})
];

const entries = [
  { entry: 'src/index.ts', name: 'index' },
  { entry: 'src/bls12381/index.ts', name: 'bls12381' }
];

for (const { entry, name } of entries) {
  const baseConfig = {
    entryPoints: [entry],
    bundle: true,
    minify: false,
    sourcemap: true,
    platform: 'node',
    target: 'es2022',
    outfile: `dist/node/esm/${name}.js`,
    format: 'esm',
    external
  };

  build({
    ...baseConfig
  }).catch(() => exit(1));

  build({
    ...baseConfig,
    format: 'cjs',
    outfile: `dist/node/cjs/${name}.cjs`
  }).catch(() => exit(1));
}
