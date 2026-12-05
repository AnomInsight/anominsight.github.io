// Turns a checked dist/ into dist-github-pages/, a copy that GitHub Pages can serve if the
// site ever has to leave Cloudflare. The four page URLs stay the same, so bookmarks, search
// results and browsers that cached / -> /hu/ keep working. GitHub Pages ignores _redirects,
// so / and the retired URLs become small pages that forward at once. It also knows only one
// 404.html: that page sends missing addresses under /en/ on to the English one.
// No dependencies. Usage: node tools/build-site.mjs && node tools/check-site.mjs && node tools/build-rollback.mjs
// How it is published: docs/deployment.md, "Rollback".

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'dist-github-pages');
const SITE = 'https://anominsight.com';

// The query is kept because the Hungarian page opens the English one for ?lang=en.
const forward = (to) => `<!DOCTYPE html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <title>AnomInsight</title>
    <link rel="canonical" href="${SITE}${to}" />
    <script>location.replace('${to}' + location.search + location.hash);</script>
    <meta http-equiv="refresh" content="0; url=${to}" />
  </head>
  <body>
    <p><a href="${to}">AnomInsight</a></p>
  </body>
</html>
`;

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(DIST, OUT, { recursive: true });
const rules = fs.readFileSync(path.join(DIST, '_redirects'), 'utf8').split('\n').filter((l) => l.startsWith('/')).map((l) => l.split(' '));
for (const name of ['_redirects', '_headers']) fs.rmSync(path.join(OUT, name));
fs.writeFileSync(path.join(OUT, 'CNAME'), `${new URL(SITE).hostname}\n`);
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
fs.mkdirSync(path.join(OUT, 'en/404'));
fs.renameSync(path.join(OUT, 'en/404.html'), path.join(OUT, 'en/404/index.html'));
const notFound = fs.readFileSync(path.join(OUT, '404.html'), 'utf8');
const toEnglish = "<script>if (location.pathname.startsWith('/en/')) location.replace('/en/404/');</script>";
fs.writeFileSync(path.join(OUT, '404.html'), notFound.replace('</title>', `</title>\n    ${toEnglish}`));

// GitHub Pages serves /x/index.html at /x/ and /x.html at /x, so the .html form of each
// rule covers its other spellings. Pages that exist already are left alone.
let stubs = 0;
for (const [from, to] of rules) {
  const target = path.join(OUT, from);
  if (fs.existsSync(target) && fs.statSync(target).isFile()) continue;
  if (from.endsWith('.html')) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, forward(to));
    stubs += 1;
  } else if (/\.\w+$/.test(from)) {
    fs.copyFileSync(path.join(OUT, to), target);
  }
}
console.log(`build-rollback: dist/ + ${stubs} forwarding pages -> dist-github-pages/`);
