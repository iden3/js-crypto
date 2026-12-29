import { exit } from 'node:process';
import { build } from 'esbuild';

const entries = [
  { entry: 'src/index.ts', name: 'index', globalName: 'IdenJsCrypto' },
  { entry: 'src/bls12381/index.ts', name: 'bls12381', globalName: 'IdenJsCryptoBls12381' }
];

for (const { entry, name, globalName } of entries) {
  const baseConfig = {
    dropLabels: ['NODE'],
    entryPoints: [entry],
    bundle: true,
    minify: true,
    sourcemap: true,
    platform: 'browser',
    target: 'es2022',
    outfile: `dist/browser/esm/${name}.js`,
    format: 'esm'
  };

  build({
    ...baseConfig
  }).catch(() => exit(1));

  build({
    ...baseConfig,
    format: 'iife',
    outfile: `dist/browser/umd/${name}.js`,
    globalName
  }).catch(() => exit(1));
}
