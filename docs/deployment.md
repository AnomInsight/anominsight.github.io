# Launch deployment – Version D at anominsight.com on Cloudflare Pages

Updated 2026-12-02. Replaces the GitHub Pages plan of 2026-11-20. Nothing here has been run:
no Cloudflare project exists as far as this repository knows, DNS is unchanged and production is
still the Coming Soon page on GitHub Pages. Every step below is the owner's to take, in order.

## 1. Final URLs

| URL | Page | Language | In the sitemap |
|---|---|---|---|
| `https://anominsight.com/hu/` | Homepage (default, `x-default`) | hu | yes |
| `https://anominsight.com/hu/szolgaltatasok/` | Services (`x-default` for services) | hu | yes |
| `https://anominsight.com/en/` | Homepage | en | yes |
| `https://anominsight.com/en/services/` | Services | en | yes |

HTTPS, apex domain, lowercase, trailing slash. There is no page at `/`; it redirects to `/hu/`.
Language never depends on the browser, location or a stored preference.

## 2. Redirects

The build writes these to `dist/_redirects` (44 exact-path rules, all `301`, one hop each).

| Old path | New URL | Why |
|---|---|---|
| `/`, `/index.html` | `/hu/` | Live today (Coming Soon page) |
| `/szolgaltatasok/` | `/hu/szolgaltatasok/` | Never live; planned address of the earlier build |
| `/src/frontend/versions/d/`, `…/d/index.html` | `/hu/` | Live today, shared for review |
| `/src/frontend/versions/d/services.html` | `/hu/szolgaltatasok/` | Live today, shared for review |
| `/src/frontend/versions/a/`, `…/a/index.html` | `/hu/` | Live today |
| `/src/frontend/versions/a/services.html` | `/hu/szolgaltatasok/` | Live today |
| `/src/frontend/versions/` (comparison index), `…/b/`, `…/c/`, `…/original/` | `/hu/` | Live today; `original` has no `noindex`, so it may be indexed |
| `/index01.html`, `/src/frontend/index01.html`, `/src/frontend/`, `/src/frontend/index.html` | `/hu/` | Served in the past (git history), 404 today |
| `/images/Logo_small_2.png` | `/images/favicon-circle-512.png` | Share image of the Coming Soon page |

Each also has its variants (no trailing slash, `/index.html`, `/index`, without `.html`), because
Cloudflare matches the exact path. `/services/` has no rule: it never existed on the live site or
in git history. Add it to `RETIRED` in `tools/build-site.mjs` if it turns out it was shared.

**Old `?lang=` links.** Versions A–D wrote `?lang=hu` / `?lang=en` into their URLs. `_redirects`
cannot match a query string, but Cloudflare keeps it on the redirect. So
`/src/frontend/versions/d/?lang=en` → `301` → `/hu/?lang=en`, and the page's own script then opens
`/en/` (`?lang=hu` is simply dropped). It needs no edge function and no dependency. Trade-off: the
second step needs JavaScript and the Hungarian page can show for a moment; a crawler that does
not run it sees the Hungarian page. If old English links turn out to matter, two **Redirect Rules**
in the Cloudflare dashboard (free plan: 10) do it on the server, in this order, both `301` with
"Preserve query string" off:

1. `(starts_with(http.request.uri.path, "/src/frontend/versions/") and http.request.uri.path contains "/services" and http.request.uri.query contains "lang=en")` → `https://anominsight.com/en/services/`
2. `(starts_with(http.request.uri.path, "/src/frontend/versions/") and http.request.uri.query contains "lang=en")` → `https://anominsight.com/en/`

## 3. Build

```
node tools/build-site.mjs
node tools/check-site.mjs
```

`dist/` (gitignored, 34 files, about 1.1 MB) holds the four pages, `404.html`, `robots.txt`,
`sitemap.xml`, `_redirects`, `_headers`, `favicon.ico`, and the CSS, JS, images and fonts the pages
use. No Markdown, docs, other versions, `tools/` or dot-files. `check-site.mjs` fails on anything
outside that list, on canonical / hreflang / sitemap mismatches, on a redirect that is not a
single `301` to a final URL, and on links to redirecting URLs.

`_headers` adds `X-Robots-Tag: noindex` on `*.pages.dev` (production alias and previews) only.

`.github/workflows/deploy-pages.yml` ("Build site") does the same on GitHub, by hand only, and
keeps `dist/` as a downloadable zip. **It no longer deploys to GitHub Pages:** GitHub Pages ignores
`_redirects`, so `/` would be a 404 there. The domain must not point at this build before it is
served by Cloudflare.

## 4. Before touching DNS

1. **Commit and merge** (see the order in `CLAUDE.md`, Priorities). Pushing to `main` still publishes
   the repository root on GitHub Pages; the Coming Soon page stays at `/`.
2. **Create a Pages project with Direct Upload** (Workers & Pages → Create → Pages → drag and drop
   `dist/` or the zip). This keeps every deployment a manual decision. A Direct Upload project cannot
   be switched to Git integration later. Cloudflare now recommends Workers Static Assets for new static
   projects; Pages is still supported and is what this build was checked against.
3. **Check the `*.pages.dev` address**: the 4 pages, `/` → `/hu/` (301), one old URL, an unknown URL
   (404 page with status 404), and `X-Robots-Tag: noindex` in the response headers. This is the first
   test on real Cloudflare; the local checks used an imitation of its rules.
4. Optional: restrict preview deployments with Cloudflare Access (project → Settings → General).

## 5. Moving the domain

An apex domain on Pages requires the DNS zone to be on Cloudflare (nameserver change).

1. Add `anominsight.com` as a zone. Compare the imported records with the current DNS **before** changing
   nameservers. These must survive or email breaks: `MX` (Google), the SPF `TXT`, the DKIM record
   `google._domainkey`, and the `google-site-verification` `TXT`. Check for any other record in use.
   There is no DMARC record today; that is unrelated to this move.
2. Save a copy of the current records (GitHub Pages `A` records and the `www` `CNAME`) for rollback.
3. Change the nameservers at the registrar. DNSSEC is off today, so nothing has to be removed first.
   The imported records keep the current site running meanwhile.
4. Pages project → Custom domains → add `anominsight.com`. Cloudflare replaces the apex record.
5. **`www` → apex:** Bulk Redirect `www.anominsight.com` → `https://anominsight.com`, `301`, with
   "Preserve query string", "Subpath matching" and "Preserve path suffix" on, plus a proxied `A` record
   `www` → `192.0.2.1`. `_redirects` cannot do this.
6. **Zone settings to check:**
   - SSL/TLS → Edge Certificates → Always Use HTTPS: on.
   - Email Address Obfuscation: **off**. It is on by default and rewrites the contact address in the HTML.
   - Managed robots.txt / AI crawler settings: nothing that blocks or edits `robots.txt`. It must stay
     as built (everything allowed, `OAI-SearchBot` named, no separate `GPTBot` rule).
   - No custom cache rules for the site; they can interfere with Pages redirects.
   - Bot protection must not challenge Googlebot, Bingbot or OAI-SearchBot.

## 6. Verify production

- The 4 final URLs: 200, right language, canonical and hreflang in view-source, no `X-Robots-Tag`.
- `/` → `/hu/` with one 301. From `http://` or `www.` one or two more hops come first
  (to `https://`, to the apex); there must be no loop.
- Every row of the redirect table, plus `…/d/index.html?lang=en` → `/en/`.
- `/CLAUDE.md`, `/docs/deployment.md`, `/src/frontend/versions/a/style.css` → 404.
- `/robots.txt` and `/sitemap.xml` are the generated files.
- Send one real enquiry through the form, open the calendar link, and send and receive an email.

## 7. Search engines

The domain does not change, so **do not use Search Console's Change of Address tool**.

1. Google Search Console, Domain property `anominsight.com` (a verification `TXT` record already exists;
   only the owner can see whether the property is set up). Before launch, export Pages → Indexed and
   Links → External links, and compare them with the redirect table.
2. After launch: Sitemaps → submit `https://anominsight.com/sitemap.xml`.
3. URL Inspection on each of the 4 URLs: Test live URL, check "User-declared canonical" and that the
   page is indexable, then Request indexing. Inspect `https://anominsight.com/` as well: it should
   report a redirect to `/hu/`.
4. Rich Results Test and Schema.org validator on `/hu/` and `/en/services/`.
5. Bing Webmaster Tools: import from Search Console, submit the same sitemap.
6. Over the next weeks: Pages report (old URLs as "Page with redirect" is right), 404s, and whether
   both languages are indexed. Keep the redirects for at least a year.

The verification meta tags are only needed without DNS verification: set `GOOGLE_SITE_VERIFICATION` /
`BING_SITE_VERIFICATION` when building.

## 8. Updates and rollback

- **Update:** build, check, upload the new `dist/` to the same project.
- **Bad content:** Pages project → Deployments → an earlier deployment → Rollback.
- **Leave Cloudflare Pages:** remove the custom domain and restore the saved GitHub Pages `A` / `CNAME`
  records. The Coming Soon page returns, as long as the GitHub Pages setting and `CNAME` file stay. Keep
  them until the new site has run without trouble for a few weeks. Browsers that have cached
  `/` → `/hu/` would then get a 404 on `/hu/`, so this is a last resort.

## Local preview

`.claude/launch.json` (gitignored) has `static-site` (repo root, :4173) and `dist-site` (`dist/`, :4174).
For `dist/`, `.claude/serve.mjs` imitates Cloudflare: `_redirects`, `_headers`, clean-URL 308s and the
404 page. Rebuild `dist/` after any source change.
