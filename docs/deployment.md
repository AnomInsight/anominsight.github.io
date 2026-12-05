# Launch deployment – Version D at anominsight.com on Cloudflare Workers

Updated 2026-12-04. Replaces the Cloudflare Pages plan of 2026-12-02. **Status:** the owner has done
sections 4 and 5 (Worker, token, GitHub secrets). The first `test` run uploaded the site, but 24 of 311
checks failed because of a Wrangler bug (section 6); the corrected workflow still needs its first real `test`
run. Nothing is live on Cloudflare, DNS is unchanged and production is still the Coming Soon page on
GitHub Pages. Every step in a dashboard is the owner's to take. Never put a token or password in this
repository, in an issue or in a chat.

**How it fits together**

- `tools/build-site.mjs` builds the public site into `dist/`; `tools/check-site.mjs` refuses anything
  that should not be public or would hurt search.
- `wrangler.jsonc` describes one Cloudflare Worker, `anominsight`, that serves `dist/` and nothing
  else (Workers Static Assets). There is no Worker code, database or storage, so every visit is a
  free static request.
- `.github/workflows/deploy-site.yml` runs the build, the checks and, only when asked, the upload.
- The domain is connected by hand in the dashboard, so the deploy token never needs DNS access.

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

The build writes these to `dist/_redirects` (56 exact-path rules, all `301`, one hop each, query
string kept).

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
| The four pages without the slash, with `/index.html` or with `/index` | the page itself | Workers would answer with a temporary 307 |

The old paths also have those variants, because Cloudflare matches the exact path. Unusual spellings
(`/hu.html`, `/hu//`) get one 307 to the page; its canonical tag covers them. Upper case (`/HU/`) is
a 404. `/services/` has no rule: it never existed on the live site or in git history. Add it to
`RETIRED` in `tools/build-site.mjs` if it turns out it was shared.

**Old `?lang=` links.** Versions A–D wrote `?lang=hu` / `?lang=en` into their URLs. `_redirects`
cannot match a query string, but Cloudflare keeps it on the redirect. So
`/src/frontend/versions/d/?lang=en` → `301` → `/hu/?lang=en`, and the page's own script then opens
`/en/` (`?lang=hu` is simply dropped). Trade-off: the second step needs JavaScript and the Hungarian
page can show for a moment; a crawler that does not run it sees the Hungarian page. If old English
links turn out to matter, two **Redirect Rules** in the dashboard (free plan: 10) do it on the server,
in this order, both `301` with "Preserve query string" off:

1. `(starts_with(http.request.uri.path, "/src/frontend/versions/") and http.request.uri.path contains "/services" and http.request.uri.query contains "lang=en")` → `https://anominsight.com/en/services/`
2. `(starts_with(http.request.uri.path, "/src/frontend/versions/") and http.request.uri.query contains "lang=en")` → `https://anominsight.com/en/`

## 3. Build, checks and the workflow

```
node tools/build-site.mjs
node tools/check-site.mjs
```

`dist/` (gitignored, 36 files, about 1.1 MB) holds the four pages, two 404 pages, `robots.txt`,
`sitemap.xml`, `_redirects`, `_headers`, `favicon.ico`, and the CSS, JS, images and fonts the pages
use. No Markdown, docs, other versions, `tools/`, configuration or dot-files: `check-site.mjs` fails
on anything outside that list.

`_headers` sets `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`
everywhere, and `X-Robots-Tag: noindex` on `*.workers.dev` only.

**Missing addresses.** Cloudflare answers with status `404` and the `404.html` of the closest folder:
`/en/404.html` (English) for everything under `/en/`, `/404.html` (Hungarian) for everything else. No
Worker code, no JavaScript. Both pages are `noindex`, not in the sitemap, and use only root-absolute
addresses, so they work at any depth. Their language switch links to `/404/` and `/en/404/`; opened
directly, these two addresses show the page with status `200` (`/404/` always did).

**Workflow "Build and deploy site"** (`.github/workflows/deploy-site.yml`). It never starts by itself:
GitHub → Actions → Build and deploy site → Run workflow, then choose the branch and the mode.

| Mode | Branch | What it does |
|---|---|---|
| `build-only` (default) | any | Builds and checks. Uploads nothing, uses no secret |
| `test` | any | The same, then uploads `dist/` as a version that is never deployed (`wrangler versions upload`) and runs `tools/check-live.mjs` on its own `noindex` address, which is in the run summary. Production is not touched |
| `live` | `main` only | The same, then replaces the production version. From any other branch the run stops before the build |

- The upload uses the exact files that passed the checks, handed over as an artifact kept for 1 day.
- The Cloudflare token reaches only the two Wrangler steps, never the build or the checks.
- Actions are GitHub's own and pinned to full commit SHAs. Wrangler is pinned to 4.168.0 with a
  lockfile in `tools/deploy/` and installed without running package install scripts.
- The file must be on `main` before GitHub shows the Run button.
- To update Wrangler later: `npm install wrangler@<version> --save-exact --package-lock-only` in
  `tools/deploy/`, then run `test` before `live`. Choose a release that is at least a week old.

## 4. Cloudflare setup (no effect on the live site)

1. **Account.** Workers Free plan. Turn on two-factor authentication. No payment method is needed;
   without one nothing can be billed.
2. **workers.dev subdomain.** Workers & Pages asks for it once per account. It becomes part of the
   test address, so choose something neutral.
3. **Create the Worker.** Workers & Pages → Create → the "Hello World" starter → name it exactly
   `anominsight` → Deploy. It has to exist first, because a token limited to one Worker cannot create it.
4. **Worker → Domains** (older screens: Settings → Domains & Routes): turn the production `workers.dev`
   address **off** and Preview URLs **on** (Cloudflare's docs now call them Version URLs). A `test` run only
   reads these settings. Every `live` run sets them to the values in `wrangler.jsonc`, which are the same.
5. **Token.** Manage Account → Account API Tokens → Create Token:

   | Field | Value |
   |---|---|
   | Type | Account-owned token (not a personal token) |
   | Scope | Specified Workers → `anominsight` |
   | Role | Editor (deploys versions; cannot create or delete Workers, cannot see other Workers) |
   | Zone, DNS, routes, billing, members | none |
   | Expiry | set one, for example 12 months; note the date |

   Cloudflare shows the token once. Paste it straight into GitHub (next section) and nowhere else. If
   a run reports an authentication or permission error, do not widen the token at once: check that it
   still exists, has not expired and covers `anominsight`. Editor is the role Cloudflare lists for both
   `wrangler versions upload` (`test`) and `wrangler deploy` (`live`).
6. **Account ID.** Workers & Pages → Account details → copy.

## 5. GitHub setup

Repository → Settings → Secrets and variables → Actions:

| Kind | Name | Value |
|---|---|---|
| Repository **secret** | `CLOUDFLARE_API_TOKEN` | the token from step 4.5 |
| Repository **secret** | `CLOUDFLARE_ACCOUNT_ID` | the account ID from step 4.6 |
| Variable, optional | `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION` | only if DNS verification is not used |

Recommended: Settings → Actions → General → allow actions created by GitHub only, require full-length
commit SHAs, and read-only workflow permissions. Required reviewers and environment secrets are not
available for private repositories on GitHub Free, so the manual start and the `main` check are the
protection. Anyone with write access can start the workflow or change it on a branch: keep write
access to people who may deploy. If a token may have leaked, delete it in Cloudflare first, then
replace the secret.

## 6. Preview

1. Actions → Build and deploy site → Run workflow → mode `test`.
2. Open the address from the run summary (`https://<8 characters>-anominsight.<subdomain>.workers.dev`,
   new for every run). `/` must open the Hungarian page. Look at all four pages on a computer and a phone.
3. The run is green only if `check-live.mjs` passed: every file byte for byte, all 56 redirects with and
   without `?lang=en`, real 404s with our own 404 page in the right language for unknown and internal paths, the security
   headers, and `noindex` on every page. The same checks run on production; there are no exceptions for tests.

The run uses `wrangler versions upload`: the same kind of upload as `live`, but the version is never deployed,
so it gets no production traffic. `noindex` comes from our own `_headers` rule for `*.workers.dev`. The version
also appears in the Worker's version list. Never deploy it from there; `live` is the only way to production.

**Why not `wrangler preview`.** The first real run (2026-12-04) used it, and 24 of 311 checks failed. For a site
without Worker code that beta command uploads a small placeholder script as well. Plain requests for a
missing file then get the script's bare `Not found` (still a 404, nothing internal was readable) instead of
our 404 page and security headers. Production was never affected, because `wrangler deploy` uploads no script.
It is an open Cloudflare bug ([issue 118](https://github.com/cloudflare/developer-platform/issues/118)), still in
Wrangler 4.171.0. Do not switch back before it is fixed and a `test` run passes with it.

**Old test addresses stay online.** They are public to anyone who has the link, with `noindex`. What you can and
cannot do about it:

| | |
|---|---|
| They do not expire soon | Cloudflare deletes a version after 30 days, but always keeps the 100 most recent ones |
| One address cannot be switched off | There is no Wrangler command to delete or hide a single version ([issue 66](https://github.com/cloudflare/developer-platform/issues/66)) |
| Turning Preview URLs off (section 4.4) | Closes all version addresses, according to Cloudflare. `test` then stops with a clear error. The next `live` run turns them **on** again, and the kept versions with them, unless `preview_urls` in `wrangler.jsonc` is `false` |
| The address of the first run, `https://test-anominsight.<subdomain>.workers.dev` | A named preview, not a version. The workflow no longer updates it, so it keeps showing the site of 2026-12-04. Such addresses have kept working after the preview was deleted **and** Preview URLs were off ([issue 73](https://github.com/cloudflare/developer-platform/issues/73)) |

So never count on a switch to take something back: open the address in a private window afterwards and
see whether it is gone. Do not upload anything in `test` mode that must not be public.

**Cloudflare Access (not used).** It could put a login in front of previews only (Worker → Access →
Protect this Worker behind Access → Previews only) and is free for this size. It is left out because it
needs a Zero Trust organization, whose setup asks for payment details, and it would lock out the
automatic check. The address is `noindex`, hard to guess and shows content that is about to be public.
Turn it on if a preview ever has to stay confidential; check that preview in a signed-in browser.

## 7. DNS inventory

Public lookup on 2026-12-03. **A lookup only finds names one already knows, so this is not the complete
list.** Before section 8, open the registrar's DNS page (Squarespace Domains; possibly reached through
Google Workspace billing), export or screenshot every record, and tick each one off here. A record that
is only at the registrar must be added to Cloudflare too.

| ☐ | Type | Name | Value | At Cloudflare |
|---|---|---|---|---|
| ☐ | A (4) | `@` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` | Import, **DNS only**; replaced in stage 3 |
| ☐ | CNAME | `www` | `anominsight.github.io` | Import, **DNS only**; replaced in stage 3 |
| ☐ | MX | `@` | `smtp.google.com`, priority 1 | Keep (email) |
| ☐ | TXT | `@` | `v=spf1 include:_spf.google.com ~all` | Keep (email) |
| ☐ | TXT | `google._domainkey` | DKIM key, 410 characters, starts `v=DKIM1; k=rsa; p=` | Keep (email). Copy it whole; a cut-off key breaks signing silently |
| ☐ | TXT | `@` | `google-site-verification=yonb…` (one record) | Keep (Workspace / Search Console) |
| ☐ | CNAME | `_domainconnect` | `_domainconnect.domains.squarespace.com` | Not needed |

Not found: AAAA, CAA, DMARC, wildcard, DNSSEC (`DS`). Nameservers today: `ns-cloud-e1` to `e4.googledomains.com`.
Ask specifically about: other verification TXT or CNAME records, a calendar or mail subdomain, newsletter or
CRM senders, a second DKIM selector.

## 8. Moving the domain

Do it on a quiet weekday, in three stages. Each can stop for days; the old site stays up until stage 3.

**Stage 1 – prepare the zone (nobody notices).**
1. Cloudflare → Add a domain → `anominsight.com` → Free plan → let it scan the records.
2. Compare with section 7 **and** the registrar's list. Add what is missing. Set the four `A` records and
   `www` to **DNS only** (grey cloud), so GitHub keeps serving the site with its own certificate.
3. If the setup asks about AI crawlers or `robots.txt`, change nothing: do not block, do not let Cloudflare manage it.
4. Check the new zone before anything uses it, with the nameserver Cloudflare assigned:

   ```powershell
   Resolve-DnsName anominsight.com -Type MX -Server <assigned nameserver>
   Resolve-DnsName anominsight.com -Type TXT -Server <assigned nameserver>
   Resolve-DnsName google._domainkey.anominsight.com -Type TXT -Server <assigned nameserver>
   ```

**Stage 2 – change the nameservers (website and email stay where they are).**
1. DNSSEC is off today; check that it still is. Save the old nameserver names and the record list.
2. At the registrar, replace the nameservers with the two from Cloudflare. It takes minutes to 48 hours.
   Do not delete the old records there: they come back if the nameservers are switched back.
3. Wait for the zone to be **Active** and for SSL/TLS → Edge Certificates to show an active certificate.
   Send and receive an email, and look at the received message's details: SPF and DKIM must pass.

**Stage 3 – go live.** The preview is approved (section 6) and the rollback branch exists (section 11).
1. Run the workflow from `main` with mode `live`. The Worker now holds the site but has no public address.
2. Worker → Domains → Add → Custom Domain → `anominsight.com`. Cloudflare should replace the
   GitHub `A` records. If it refuses because of them, delete the four `A` records and add the domain
   again at once (a short outage of minutes).
3. `www`: replace the `www` CNAME with a **proxied** `A` record `www` → `192.0.2.0`, then Rules → Redirect
   Rules → wildcard pattern `http*://www.*` → `https://${2}`, `301`, preserve query string on.
4. Zone settings:

   | Setting | Value | Why |
   |---|---|---|
   | SSL/TLS → Edge Certificates → Always Use HTTPS | on | `http://` → `https://` |
   | Scrape Shield → Email Address Obfuscation | **off** (default is on) | It rewrites the contact address in the HTML and adds a script |
   | Analytics → Web Analytics automatic setup | off | It adds a script to the pages |
   | Bot Fight Mode | off | It can challenge Googlebot, Bingbot or OAI-SearchBot |
   | AI crawler policies, managed `robots.txt`, bot preference sync | unchanged (allow / off) | `robots.txt` must stay as built; the AI-training choice is the owner's |
   | Cache rules, page rules, HTML rewriting | none | Workers already sends the right cache headers |
   | HSTS | off for the first weeks | It would make a rollback harder |

## 9. Verify production

From an up-to-date `main` (the same commit that was deployed):

```powershell
node tools/build-site.mjs; node tools/check-site.mjs; node tools/check-live.mjs https://anominsight.com
```

It checks everything from section 6 on the real domain, that there is **no** `noindex`, and that `http://`
and `www.` reach the HTTPS address. If a page "differs from dist", a zone setting is rewriting the HTML. Wait five
minutes after a deployment before trusting a failure. Then by hand:

- The four pages on a computer and a phone, language switch, menu, portfolio, calendar link.
- Send one real enquiry through the form. Send and receive an email.
- An old link with `?lang=en` (`/src/frontend/versions/d/index.html?lang=en`) ends on `/en/`.

## 10. Search engines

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

`robots.txt` allows everything and names `OAI-SearchBot`. There is no separate rule for AI-training
crawlers such as GPTBot; changing that is the owner's decision.

## 11. Rollback

**Prepare before stage 3.** GitHub Pages ignores `_redirects`, and browsers remember the `/` → `/hu/` `301`.
Going back to the Coming Soon page would therefore give returning visitors a 404 on `/hu/`. So keep a
copy of the new site that GitHub Pages can serve at the same four URLs, on its own branch:

```powershell
node tools/build-site.mjs; node tools/check-site.mjs; node tools/build-rollback.mjs
git -C dist-github-pages init -b github-pages-rollback
git -C dist-github-pages add -A
git -C dist-github-pages commit -m "Rollback copy of the site for GitHub Pages"
git -C dist-github-pages push --force https://github.com/AnomInsight/anominsight.github.io.git github-pages-rollback
```

The branch has no shared history with `main` and publishes nothing until it is selected. Repeat after
larger content changes. In it `/` and the old URLs are small pages that forward at once; only the headers
and the true `301`s are missing. GitHub Pages knows one 404 page only: the Hungarian one. In this copy it
forwards missing addresses under `/en/` to `/en/404/`; without JavaScript they stay Hungarian.

| Problem | Do this | Takes |
|---|---|---|
| Bad content or a broken page | Worker → Deployments → ⋯ on the last version that was live and good (not a `test` version) → Rollback. Then fix `main` | seconds |
| The Worker or custom domain fails, DNS works | 1. GitHub → Settings → Pages → branch `github-pages-rollback`, folder `/`. 2. Cloudflare: remove the Custom Domain, add the four GitHub `A` records and `www` CNAME from section 7 as **DNS only**, turn off the `www` rule | minutes; up to 24 h if GitHub has to renew its certificate |
| Cloudflare DNS or the account fails | Step 1 above, then set the old nameservers at the registrar. The old records there apply again, including email | minutes to 48 h |

GitHub renews its HTTPS certificate only while the domain points to it; the current one is valid until
2027-01-23. After that a rollback can show a certificate warning until GitHub has issued a new one.
Records added at Cloudflare after the move must be added at the registrar too before switching back.

**Keep the old hosting** (GitHub Pages setting, root `index.html`, `CNAME` file, registrar records) until the
new site has run without trouble for about four weeks.

## 12. Keeping it free

- **Cloudflare:** Workers Free, Free zone, no payment method. Static requests are free and unlimited, with
  no Worker code to meter. Do not add `main`, a database, R2 or Zero Trust, and decline plan upgrades.
  Cloudflare may change free services; the site is plain files and can move to any static host.
- **GitHub, public repository:** Actions minutes are free.
- **GitHub, private repository:** the Free plan includes monthly Actions usage far above this workflow's
  needs (a run takes a few minutes). To rule out charges: Settings → Billing → Budgets → Actions budget
  **$0** with "Stop usage when budget limit is reached". Without a payment method GitHub just stops at the limit.
- The workflow has no push, pull-request or schedule trigger. Jobs time out after 5 and 10 minutes, and
  the one artifact (about 1 MB) is deleted after a day. `build-only` stores none.

## 13. Making the repository private (later)

Not before the new site has run for about four weeks. On GitHub Free a private repository cannot use
GitHub Pages, so this **ends the GitHub rollback**. Order: confirm that no DNS record, at Cloudflare or at the
registrar, still points to GitHub (a leftover record could let someone else claim the domain) → Settings →
Pages → remove the custom domain and unpublish → change the visibility → run `build-only` once. Old
public copies and forks remain public, and links from the site to the separate portfolio repositories are not affected.

## 14. Tested locally, and what only a real deployment can show

Local results: `docs/qa-checklist.md` ("Cloudflare Workers"). They include Cloudflare's own runtime on this
computer (`wrangler dev`) and the workflow's commands against a fake Cloudflare API.

Shown by the first real runs (2026-12-04): the GitHub runner, the one-Worker Editor token (upload
accepted), all pages, redirects, security headers and `noindex` on Cloudflare's servers, and 404 for
every internal file.

Open until a real run: `wrangler versions upload` with this token and the 404 page on its address (the next
`test` run) · replacing the `A` records when the custom domain is added · certificates, `www` and `http://` redirects · zone features that rewrite HTML or
`robots.txt` · access for Googlebot, Bingbot and OAI-SearchBot · rollback in the dashboard and on GitHub Pages ·
email after the nameserver change · Safari, Firefox, real devices and screen readers · Rich Results Test and
Search Console.

## Local preview

`.claude/launch.json` (gitignored) has `static-site` (repo root, :4173) and `dist-site` (`dist/`, :4174).
For `dist/`, `.claude/serve.mjs` imitates Workers: `_redirects`, `_headers`, clean-URL 307s and the
404 pages. Rebuild `dist/` after any source change. The real runtime, without a login:
`npm ci --ignore-scripts` in `tools/deploy/`, then `tools/deploy/node_modules/.bin/wrangler dev`.
