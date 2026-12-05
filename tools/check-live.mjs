// Checks a running copy of the site over HTTP against the local dist/ folder: every file
// is served byte for byte (so nothing on the way rewrites the HTML or robots.txt), every
// redirect is one 301 that keeps the query string, unknown and internal paths are real
// 404s with the page in the right language, the security headers are there, and noindex is on workers.dev and nowhere else.
// Build dist/ from the deployed commit first. No dependencies. Exits 1 on any failure.
// Usage: node tools/check-live.mjs https://test-anominsight.<account>.workers.dev
//        node tools/check-live.mjs https://anominsight.com   (also checks http:// and www.)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PRODUCTION = 'anominsight.com';
const MISSING = ['/no-such-page/', '/_redirects', '/_headers', '/CLAUDE.md', '/docs/deployment.md', '/wrangler.jsonc', '/tools/build-site.mjs', '/src/frontend/versions/a/style.css', '/hu/no-such-page/', '/hu/no/such/page'];
const MISSING_EN = ['/en/no-such-page/', '/en/no/such/page', '/en/services/no-such-page/'];

if (!process.argv[2] || !fs.existsSync(DIST)) {
  console.error('Usage: node tools/check-live.mjs <address>   (needs dist/, see tools/build-site.mjs)');
  process.exit(1);
}
const base = new URL(process.argv[2]);
const temporary = base.hostname.endsWith('.workers.dev');

const failures = [];
let count = 0;
const check = (ok, msg) => {
  count += 1;
  if (!ok) failures.push(msg);
};
// workers.dev rejects the default user agents of HTTP libraries.
const get = (url) =>
  fetch(new URL(url, base), { redirect: 'manual', headers: { 'user-agent': 'site-check/1.0' }, signal: AbortSignal.timeout(20000) });
const body = async (res) => Buffer.from(await res.arrayBuffer());
const read = (rel) => fs.readFileSync(path.join(DIST, rel));
const checkHeaders = (res, where) => {
  const h = (name) => res.headers.get(name) || '';
  check(h('x-content-type-options') === 'nosniff', `${where}: X-Content-Type-Options is "${h('x-content-type-options')}"`);
  check(h('referrer-policy') === 'strict-origin-when-cross-origin', `${where}: Referrer-Policy is "${h('referrer-policy')}"`);
  check(/noindex/.test(h('x-robots-tag')) === temporary, `${where}: X-Robots-Tag is "${h('x-robots-tag')}" on ${base.hostname}`);
};

// A new deployment can take a few seconds to reach every Cloudflare location.
const first = read('hu/index.html');
for (let attempt = 1; ; attempt += 1) {
  const res = await get('/hu/').catch((e) => ({ status: e.cause?.code || e.name }));
  if (/cloudflareaccess\.com/.test(res.headers?.get('location') || '')) {
    console.error('check-live: this address is behind Cloudflare Access; check it in a signed-in browser instead');
    process.exit(1);
  }
  if (res.status === 200 && (await body(res)).equals(first)) break;
  if (attempt === 10) {
    console.error(`check-live: ${base.origin}/hu/ does not serve this build (last status: ${res.status})`);
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 3000));
}

// 1. Every published file, at its public URL.
const files = fs
  .readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => path.relative(DIST, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
for (const file of files.filter((f) => !/^(_redirects|_headers|(en\/)?404\.html)$/.test(f))) {
  const url = `/${file.replace(/(^|\/)index\.html$/, '$1')}`;
  const res = await get(url);
  check(res.status === 200, `${url}: status ${res.status}`);
  check((await body(res)).equals(read(file)), `${url}: differs from dist/${file}`);
  if (file.endsWith('.html')) check(/^text\/html/.test(res.headers.get('content-type') || ''), `${url}: content type`);
  checkHeaders(res, url);
}

// 2. Every redirect, plain and with an old ?lang= link. check-site.mjs proves that each
// target is a final URL, so one 301 here means one hop.
const rules = read('_redirects').toString().split(/\r?\n/).filter((l) => l.startsWith('/')).map((l) => l.split(' '));
for (const [from, to] of rules) {
  for (const query of ['', '?lang=en']) {
    const res = await get(from + query);
    const location = new URL(res.headers.get('location') || '/none', base);
    check(res.status === 301 && location.href === new URL(to + query, base).href, `${from}${query}: ${res.status} -> ${res.headers.get('location')}`);
  }
}

// 3. Unknown and internal paths: a real 404 with the page of the nearest folder. The last two
// are the addresses behind the 404 pages' language switch.
const notFound = [...MISSING.map((url) => [url, '404.html', 404]), ...MISSING_EN.map((url) => [url, 'en/404.html', 404])];
for (const [url, file, status] of [...notFound, ['/404/', '404.html', 200], ['/en/404/', 'en/404.html', 200]]) {
  const res = await get(url);
  check(res.status === status, `${url}: status ${res.status}, expected ${status}`);
  check((await body(res)).equals(read(file)), `${url}: not dist/${file}`);
  checkHeaders(res, url);
}

// 4. Production only: http:// and www. end on the canonical address.
if (base.hostname === PRODUCTION) {
  for (const start of [`http://${PRODUCTION}/en/`, `https://www.${PRODUCTION}/en/`, `http://www.${PRODUCTION}/en/`]) {
    let url = start;
    let hops = 0;
    for (; hops < 4; hops += 1) {
      const res = await get(url).catch(() => null); // unreachable: reported as a failed check
      if (res?.status !== 301 && res?.status !== 308) break;
      url = new URL(res.headers.get('location'), url).href;
    }
    check(url === `https://${PRODUCTION}/en/` && hops >= 1 && hops <= 2, `${start}: ended at ${url} after ${hops} permanent redirect(s)`);
  }
}

if (failures.length) {
  console.error(`check-live: ${failures.length} of ${count} checks failed on ${base.origin}\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`check-live: OK - ${count} checks on ${base.origin} (${rules.length} redirects, noindex ${temporary ? 'on' : 'off'})`);
