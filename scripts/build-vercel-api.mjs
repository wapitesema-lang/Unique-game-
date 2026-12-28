import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const apiDir = path.join(rootDir, 'api');
const outFile = path.join(apiDir, 'index.js');

await fs.mkdir(apiDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(rootDir, 'scripts', 'vercel-api.ts')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  banner: {
    js: "process.env.VERCEL = process.env.VERCEL || '1';",
  },
  logLevel: 'info',
});

console.log('Built Vercel serverless function:', path.relative(rootDir, outFile));
