import { build } from 'esbuild'; import fs from 'node:fs';
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist/assets', { recursive: true });
await build({ entryPoints: ['src/server.js'], outfile: 'dist/server.mjs', bundle: true, platform: 'node', target: 'node22', format: 'esm', legalComments: 'linked', banner: { js: "import{createRequire as __r}from'node:module';const require=__r(import.meta.url);" } });
await build({ entryPoints: ['src/client.js'], outfile: 'dist/assets/client.js', minify: true, target: 'es2020' });
await build({ entryPoints: ['src/style.css'], outfile: 'dist/assets/style.css', minify: true });
await build({ entryPoints: ['src/home.js'], outfile: 'dist/assets/home.js', bundle: true, format: 'iife', minify: true, target: 'es2020' });
for (const f of fs.readdirSync('src/pictures')) fs.copyFileSync('src/pictures/' + f, 'dist/assets/' + f);
const n = 'node_modules/';
for (const [a, b] of [['src/icon.svg', 'icon.svg'], [n + 'mermaid/dist/mermaid.min.js', 'mermaid.js'], [n + '@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2', 'grotesk.woff2'],
  [n + '@fontsource/commit-mono/files/commit-mono-latin-400-normal.woff2', 'mono.woff2'], [n + '@fontsource/commit-mono/files/commit-mono-latin-700-normal.woff2', 'mono-bold.woff2'],
  [n + '@fontsource/commit-mono/LICENSE', 'mono-LICENSE.txt'], [n + '@fontsource-variable/schibsted-grotesk/LICENSE', 'grotesk-LICENSE.txt'], [n + 'mermaid/LICENSE', 'mermaid-LICENSE.txt']]) fs.copyFileSync(a, 'dist/assets/' + b);
