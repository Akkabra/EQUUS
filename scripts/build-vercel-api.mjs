import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'api');
fs.mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [path.join(rootDir, 'src/server/vercelEntry.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  outfile: path.join(outDir, '_bundle.mjs'),
  banner: {
    js: '// Auto-generated single-file ESM bundle for Vercel Serverless Functions\n',
  },
});

console.log('Built api/_bundle.mjs for Vercel serverless runtime.');
