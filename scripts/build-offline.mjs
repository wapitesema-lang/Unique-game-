import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function safeJsonForScript(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function parseBallAudioPaths(ballAudioMapSrc) {
  const entries = {};
  const re = /^\s*(\d+):\s*'([^']+)'/gm;
  let match;
  while ((match = re.exec(ballAudioMapSrc)) !== null) {
    entries[match[1]] = match[2];
  }
  return entries;
}

function main() {
  console.log('[offline] Building Vite offline bundle...');
  execSync('npx vite build --config vite.offline.config.ts', {
    cwd: rootDir,
    stdio: 'inherit',
  });

  const rawDir = path.join(rootDir, 'offline-dist', 'raw');
  const htmlPath = path.join(rawDir, 'offline.html');
  const jsPath = path.join(rawDir, 'bundle.js');

  if (!fs.existsSync(htmlPath) || !fs.existsSync(jsPath)) {
    throw new Error('Offline Vite build did not produce offline.html and bundle.js');
  }

  let html = fs.readFileSync(htmlPath, 'utf-8');
  const jsCode = fs.readFileSync(jsPath, 'utf-8');

  // Inline all CSS files emitted in offline-dist/raw
  const cssFiles = fs
    .readdirSync(rawDir)
    .filter((file) => file.endsWith('.css'))
    .sort();
  const cssCode = cssFiles
    .map((file) => fs.readFileSync(path.join(rawDir, file), 'utf-8'))
    .join('\n');

  // Embed all 75 ball MP3 files + winner MP3 as base64 data URIs
  const ballAudioMapSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'utils', 'ballAudioMap.ts'),
    'utf-8'
  );
  const ballAudioPaths = parseBallAudioPaths(ballAudioMapSrc);
  const audioDataMap = {};
  let embeddedAudioCount = 0;

  for (const [ballNum, publicRelPath] of Object.entries(ballAudioPaths)) {
    const filePath = path.join(rootDir, 'public', publicRelPath.replace(/^\/+/, ''));
    if (fs.existsSync(filePath)) {
      const b64 = fs.readFileSync(filePath).toString('base64');
      audioDataMap[ballNum] = `data:audio/mpeg;base64,${b64}`;
      embeddedAudioCount++;
    } else {
      console.warn(`[offline] Missing audio for ball ${ballNum}: ${filePath}`);
    }
  }

  const winnerPath = path.join(rootDir, 'public', 'assets', 'aistudio', '_______7f22c6ad.mp3');
  if (fs.existsSync(winnerPath)) {
    audioDataMap.winner = `data:audio/mpeg;base64,${fs.readFileSync(winnerPath).toString('base64')}`;
    embeddedAudioCount++;
  }

  // Embed default cartelas from sky-cartelas-seed.json
  const seedCartelasPath = path.join(rootDir, 'sky-cartelas-seed.json');
  let seedCartelas = [];
  if (fs.existsSync(seedCartelasPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(seedCartelasPath, 'utf-8'));
      if (Array.isArray(parsed)) {
        seedCartelas = parsed;
      }
    } catch (err) {
      console.warn('[offline] Failed to parse sky-cartelas-seed.json:', err);
    }
  }

  // Remove external script/stylesheet tags emitted by Vite so everything is strictly inline
  html = html.replace(/<script\b[^>]*src="[^"]*"[^>]*><\/script>\s*/gi, '');
  html = html.replace(/<link\b[^>]*rel="stylesheet"[^>]*>\s*/gi, '');
  html = html.replace(/<link\b[^>]*rel="modulepreload"[^>]*>\s*/gi, '');

  // Escape </style> and </script> defensively before inlining
  const safeCss = cssCode.replace(/<\/style/gi, '<\\/style');
  const safeJs = jsCode.replace(/<\/script/gi, '<\\/script');

  // Inject CSS into <head> using callback replacer to avoid special $-pattern substitution
  html = html.replace(
    /<\/head>/i,
    () => `<style>\n${safeCss}\n</style>\n</head>`
  );

  // Inject offline marker, seed placeholders (replaceable per-user or full-manager by server.ts), audio map, and app bundle
  const bootstrapScript = [
    '<script>',
    'window.__SKY1_OFFLINE_MODE__ = true;',
    '/*SKY1_FULL_MODE_START*/window.__SKY1_OFFLINE_FULL_MODE__ = false;/*SKY1_FULL_MODE_END*/',
    '/*SKY1_FULL_DATA_START*/window.__SKY1_OFFLINE_FULL_DATA__ = null;/*SKY1_FULL_DATA_END*/',
    `/*SKY1_PROFILE_START*/window.__SKY1_OFFLINE_PROFILE__ = ${safeJsonForScript({ username: 'sky1', displayName: 'SKY1', userId: 'SKY1OFFLINE1', balance: 100000, gamesCount: 0 })};/*SKY1_PROFILE_END*/`,
    `/*SKY1_CARTELAS_START*/window.__SKY1_OFFLINE_SEED_CARTELAS__ = ${safeJsonForScript(seedCartelas)};/*SKY1_CARTELAS_END*/`,
    `window.__SKY1_OFFLINE_AUDIO__ = ${safeJsonForScript(audioDataMap)};`,
    '</script>',
    `<script type="module">\n${safeJs}\n</script>`,
  ].join('\n');

  // Replace closing </body> cleanly
  const bodyCloseIdx = html.lastIndexOf('</body>');
  if (bodyCloseIdx !== -1) {
    html = `${html.slice(0, bodyCloseIdx)}${bootstrapScript}\n</body>${html.slice(bodyCloseIdx + 7)}`;
  } else {
    html += `\n${bootstrapScript}\n`;
  }

  const outPath = path.join(rootDir, 'offline-dist', 'SKY1-Bingo-Offline.html');
  fs.writeFileSync(outPath, html, 'utf-8');
  // Remove intermediate raw directory to keep workspace clean
  fs.rmSync(rawDir, { recursive: true, force: true });

  const stats = fs.statSync(outPath);
  const sizeMb = (stats.size / (1024 * 1024)).toFixed(2);
  console.log(
    `[offline] Created ${outPath} (${sizeMb} MB, ${embeddedAudioCount} audio clips, ${seedCartelas.length} cartelas)`
  );
}

main();
