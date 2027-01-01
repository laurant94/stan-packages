// Builds the widget: ESM (index.js, auto.js), IIFE for <script> (global StanCreditCommerce, auto-registers the
// element), type declarations; then prints the min+gzip sizes and enforces the size budget.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const BUDGET_GZIP = 18 * 1024; // bytes, IIFE bundle (everything included: element, 5 languages, QR encoder)
const root = new URL('..', import.meta.url);
rmSync(new URL('dist', root), { recursive: true, force: true });

// Minifies the CSS template literal of src/styles.ts (esbuild does not touch string contents).
const minifyCss = {
  name: 'minify-css',
  setup(b) {
    b.onLoad({ filter: /styles\.ts$/ }, (args) => {
      const src = readFileSync(args.path, 'utf8');
      const out = src.replace(/`([\s\S]*?)`/, (_, css) => '`' + css.replace(/\s+/g, ' ').replace(/\s*([{};:,>])\s*/g, '$1').replace(/;}/g, '}').trim() + '`');
      return { contents: out, loader: 'ts' };
    });
  },
};

const common = { plugins: [minifyCss], bundle: true, minify: true, sourcemap: true, target: ['es2020', 'chrome90', 'firefox90', 'safari14'], legalComments: 'none', logLevel: 'warning' };
await build({ ...common, entryPoints: { index: 'src/index.ts', auto: 'src/auto.ts' }, outdir: 'dist', format: 'esm', splitting: true, chunkNames: 'chunks/[name]-[hash]' });
await build({ ...common, entryPoints: ['src/auto.ts'], outfile: 'dist/stan-credit-offer.iife.js', format: 'iife', globalName: 'StanCreditCommerce' });
execFileSync(process.execPath, [new URL('node_modules/typescript/bin/tsc', root).pathname.replace(/^\/([A-Za-z]:)/, '$1'), '-p', 'tsconfig.json'], { stdio: 'inherit' });

const report = (file) => {
  const buf = readFileSync(new URL(file, root));
  const gz = gzipSync(buf, { level: 9 }).length;
  console.log(`${file.padEnd(34)} ${(buf.length / 1024).toFixed(1).padStart(6)} KiB min  ${(gz / 1024).toFixed(1).padStart(5)} KiB gzip`);
  return gz;
};
report('dist/index.js');
for (const f of readdirSync(new URL('dist/chunks', root)).filter((f) => f.endsWith('.js'))) report(`dist/chunks/${f}`);
const iife = report('dist/stan-credit-offer.iife.js');
if (iife > BUDGET_GZIP) {
  console.error(`Size budget exceeded: ${iife} > ${BUDGET_GZIP} bytes gzip`);
  process.exit(1);
}
console.log(`Budget: ${(BUDGET_GZIP / 1024).toFixed(0)} KiB gzip for the IIFE bundle — OK`);
