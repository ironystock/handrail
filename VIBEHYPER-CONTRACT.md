# handrail and vibehyper: the contract

What handrail must provide to be listed on vibehyper.media as a real project (No. 002), and later to get its
own tenant subdomain like https://hyperplot.vibehyper.media. Derived 2026-12-13 from the vibehyper.media repo
at `3cd83eb7f575e1f869ddd60f07e8328cf8f02880` (read only). `file:line` refs are relative to that commit;
permalink base `https://github.com/ironystock/vibehyper/blob/3cd83eb7f575e1f869ddd60f07e8328cf8f02880/` (append `<path>#L<a>-L<b>`).

> **Access note.** https://github.com/ironystock/vibehyper is a **private** repo. Its links here and in
> HANDOFF.md open only for an account with access, i.e. as `ironystock` (for example after `gh auth login` with
> that account; `gh api repos/ironystock/vibehyper/contents/<path>?ref=3cd83eb7f575e1f869ddd60f07e8328cf8f02880`).
> You shouldn't need them: this file quotes or states in words the vibehyper rules handrail depends on, and the
> refs are there so a session with access can re-check them.

**vibehyper rules that bind handrail, in words** (from vibehyper's `CLAUDE.md` and `riffs/specimen-v2/SPEC.md`
at that commit):
- **Honesty rule.** Never present placeholder-derived numbers, people or stats as real. Only projects with
  `placeholder: false` are real. Examples are marked "Example", use `example-maintainer`-style handles, carry no
  stars, downloads, commit times or status widgets, are numbered **Ex. 01…** and never take a register **No.**
  (the next real project is No. 002). Every count the site states counts real projects only. One carve-out: a
  real project's own subdomain may show real fetched repo numbers (stars, forks, releases, latest commit) on its
  Data page only, each with source and as-of date; never on the hub, never as a hero.
- **House style.** "Signal" (Instrument Serif + IBM Plex Mono, black/cream/red, brutalist editorial) is the frame;
  each project's skin owns only its exhibit stage.
- **Pages.** Static HTML/CSS/JS, no build step at deploy, no framework; htmx 4.0.2 vendored, not from a CDN;
  scripts external only (CSP `script-src 'self'`; no inline `<script>`, no `hx-on`); polling in whole seconds
  only (`every 2s`); every URL root-absolute.
- **Deletion is opt-in and previewed**: anything that deletes lists what it would remove and needs an explicit
  flag; retired files are moved, not deleted.
- **Generated output is committed**: `node tools/site/gen.mjs` (hub) and `node tools/tenant/gen.mjs <slug>`
  (tenant) must exit 0, and their output is committed. Pushing vibehyper's `master` deploys (Cloudflare Pages).

**Labels**
- **[GEN]**: a generator refuses it and exits 1 (cited where it refuses).
- **[DOC]**: a written convention that nothing checks.
- **[HP]**: today's code assumes hyperplot's shape. handrail needs vibehyper-side work, not only repo inputs.
- **Repo** = handrail's repo provides it. **VH** = vibehyper does it (in the vibehyper repo, with the maintainer).

This repo (https://github.com/ironystock/handrail) never edits vibehyper. Everything marked VH is a plan for a
vibehyper session.

---

## 0. Summary

- **No. 002 has a low bar.** One register entry, an https repo URL, a licence, real maintainer handles, an
  honest status and the htmx version. Plate, poster, mark and Featured slot are optional but checked if present.
- **The name is taken.** `handrail` is already **Ex. 01**, an invented example: slug `handrail`, symbol `Hr`,
  plate `/examples/handrail/` (`site-data/projects.json:38-60`). Slug and symbol must be unique
  (`tools/site/roster.mjs:58,60,70`). So No. 002 **converts** or **retires** the example. It can't sit beside it.
  **Landed (2026-12-13):** in the private vibehyper repo, the hub's handrail entry is an honest
  "coming soon" entry with concept-neutral copy and a status panel instead of the demo.
  Everything below about Ex. 01 describes `3cd83eb`; check the current state first.
- **A tenant is almost all [HP] today.** The tenant generator loads upstream only as a Go module with
  hyperplot's file set, always runs a Go API doc step, byte-checks hx-plot files, and its measurers and
  recorder default to hyperplot. A second tenant needs vibehyper to generalise in every case; a Go-shaped
  handrail only spares the loader and pin parts (§2.1).
- **The demo gap.** Hub plates answer POST through hand-written responders, so a hub plate is unblocked. The
  tenant recorder is GET-only and can't capture an agent at all. §3 lists the options.

---

## 1. To be listed as No. 002 (Level 1)

### 1.1 Register entry: `site-data/projects.json`, checked by `tools/site/roster.mjs`

| Field | Rule | Check | Who |
|---|---|---|---|
| `slug` | `^[a-z0-9]+(-[a-z0-9]+)*$`, unique | [GEN] roster.mjs:60 | VH |
| `placeholder` | `false` | [GEN] roster.mjs:88 | VH |
| `no` | `"002"`; numbers are never reused (gen prints `next-no`) | [GEN] roster.mjs:63-65; tools/site/gen.mjs:105 | VH |
| `ex` | absent on a real project | [GEN] roster.mjs:65 | VH |
| `symbol` | `^[A-Z][a-z]?$`, unique; `Hr` is held by Ex. 01 | [GEN] roster.mjs:70 | VH, the maintainer decides |
| `name` | every character in the badge's Verdana table (printable ASCII + middle dot) | [GEN] roster.mjs:71; tools/site/badge.mjs:132-133 | Repo (the name) |
| `tagline` | ≤120 chars | [GEN] roster.mjs:72 | Repo supplies, VH enters |
| `lang` (≤16), `language` | required | [GEN] roster.mjs:73-74 | Repo |
| `kind` | one of `KINDS` (`extension`, …) | [GEN] roster.mjs:34-35,75 | VH |
| `htmxVersion`, `status`, `license` | non-empty | [GEN] roster.mjs:76 | Repo |
| `class` / `crossFiled` | home `extensions`\|`servers`\|`instruments`\|`curiosities`; no repeat | [GEN] roster.mjs:22-32,77-84 | VH |
| `accessioned` | real ISO date | [GEN] roster.mjs:85 | VH |
| `maintainers` | non-empty list of strings; **real** handles | [GEN] non-empty list, roster.mjs:86; [DOC] real handles (gen refuses non-fictional handles only on placeholders, roster.mjs:90) | Repo |
| `accent` | equals `--skin-accent` in `site/assets/css/skin-handrail.css` if that file exists (today `oklch(0.86 0.19 128)`, line 7) | [GEN] roster.mjs:87,104-109 | The maintainer (brand) |
| `repo` | `https://…` | [GEN] roster.mjs:92 | Repo |
| `plate` | optional; **never under `/examples/`** for a real project | [GEN] roster.mjs:10,94-97 | VH |
| `poster`, `mark`, `facts`, `skinNotes`, `note` | optional | roster.mjs:98-102; tools/site/sheets.mjs:15-22 | Repo supplies, VH enters |
| stars, downloads, last commit | never on the hub | [GEN] for placeholders (roster.mjs:91); [DOC] for real projects (`riffs/specimen-v2/SPEC.md:155-159`) | — |

Then run `node tools/site/gen.mjs` (must exit 0, output committed). It writes `site/badge/handrail.svg` and
prints a README badge snippet (`tools/site/gen.mjs:107`), switches the hub counts to the multi-project form
(`tools/site/hub.mjs:21-24`), and makes `/demo/status/handrail` refuse (`tools/site/gen.mjs:85-88`).

### 1.2 What handrail's repo must provide for Level 1

- [GEN] An **https repo URL** (roster.mjs:92 checks only the scheme). The sheet links it
  (`tools/site/sheets.mjs:19-21`). [inf] A private repo would be a dead link for visitors. handrail's repo,
  https://github.com/ironystock/handrail, has been **public** since 2026-12-13, so this is met. Listing is
  planned for the first tagged release, confirmed with the maintainer first (HANDOFF.md §2, Q10).
- [DOC] A **LICENSE** (MIT, decided 2026-12-13, HANDOFF.md §2, Q9; the file is in the repo as `LICENSE`), **real maintainer handles**, an **honest status**
  (e.g. "experimental · 0.x"), the **htmx version** it targets (hyperplot says `4.0.2`), and a few **facts**
  for the sheet drawn from its README (`site-data/projects.json:2`): `facts` is a list of short plain-text
  strings, one claim each (hyperplot's has seven, e.g. "Language-neutral wire spec (version 1) in three levels,
  with conformance fixtures" and "Pre-release: extension 0.13.0, spec 1; … nothing on npm yet"), every one
  true and checkable in the repo.
- [DOC] After listing: paste the printed badge snippet into the README, as hyperplot did
  (`docs/tenants/hyperplot/PLAN.md:140`).
- Not required: tags, releases, npm, a demo.

### 1.3 Brand inputs (optional, checked if present)

- **Mark** [GEN] (`tools/site/marks.mjs`): a safe SVG (root `<svg>`, no script, foreignObject or handlers, only
  `#fragment` refs; `tools/site/svgsafe.mjs`), square viewBox, ≤16,384 bytes, drawn for dark grounds at
  32-128 px (marks.mjs:22-29). Optional `favicon.svg` re-cut; with a plate, also `favicon-32.png` and
  `apple-touch-180.png` (marks.mjs:18,41). The badge must stay ≤8,192 bytes (badge.mjs:21,136). Repo may host
  the source art (hyperplot keeps `docs/brand/`); VH copies it into `site/assets/marks/handrail/` or
  `site-data/marks/handrail/`.
- **Skin** [DOC] (`riffs/specimen-v2/SPEC.md:102-132`): `@layer skin { @scope ([data-skin="handrail"]) {…} }`,
  sets `--skin-accent`, `--skin-bg`, `--skin-ink`, at most one webfont, works 260-1200 px, no `:root`/`html`/
  `body`, `position: fixed`, `!important`, `z-index`, no `transition:true` on polling. The example's terminal-
  green skin exists; keeping it is the maintainer's call. VH.
- **Poster** [DOC] (SPEC.md:135-145): an SVG frame or frozen HTML copied from the demo's real output. gen
  sanitises it by stripping a fixed list of request attributes (`HX_STRIP`, `tools/site/posters.mjs:22`:
  `hx-get`, `-post`, `-put`, `-patch`, `-delete`, `-trigger`, `-target`, `-swap`, `-push-url`, with or without
  `data-`). Any other attribute passes unchanged, so `hx-tool` or an
  `hx-handrail:tool` is kept with no sanitiser change. The existing `site-data/posters/handrail.html` is
  invented example content and can't be reused as a real poster. **Gen won't catch that**: for a poster it only
  checks the file exists (roster.mjs:98), so this rule rests on the [DOC] label alone.

### 1.4 The plate `/handrail/` (optional, expected)

[DOC] Follows `riffs/specimen-v2/TEMPLATE.md:22-75` and SPEC §7 (SPEC.md:161-178): rail, sheet with chip,
`Plate 002`, live demo in `div.exhibit__stage[data-skin="handrail"]` with A-D notes, a six-cell `dl.spec`, §1
Description, §2 Source (maintainers, repo, install card), xref. Real projects show no status widget, stars or
activity numbers (TEMPLATE.md:59-60).

**Landed (2026-12-13):** vibehyper replaced Ex. 01 with a "coming soon" entry (concept-neutral copy, a
status panel instead of the demo), so some of what follows may already be done or moot there. The line refs
below are valid only at `3cd83eb`.

**Converting Ex. 01** means **moving** the page to `site/handrail/index.html`, not editing it in place: gen
refuses a real project's plate under `/examples/` (roster.mjs:96). From the moved page, remove the example aside
(line 53), "Example page" title, rail and number (lines 6, 44, 57), `robots noindex` (line 9), made-up
maintainers and "Repository: None" (lines 110-112), invented install lines naming a nonexistent
`/js/handrail.js` (lines 121-123), the "Example" stamp (line 126), and the invented issues in
`site/assets/js/demo-handrail.js:7-17`. Also:
- the canonical link (line 8) points at `https://vibehyper.media/examples/handrail/`; change it to `/handrail/`;
- `site/_redirects:7` sends `/demo/handrail/*` to `/examples/handrail/`; point it at `/handrail/`;
- `site/_headers` has no-cache rules only for `/hyperplot/` (line 18) and `/examples/*` (line 22), so
  `/handrail/` needs its own `Cache-Control: no-cache` rule.

It also means fixing stale copy:
- `navigator.modelContext` at index.html lines 96 and 101, demo-handrail.js line 57, and the poster
  `site-data/posters/handrail.html:19` (gen copies it into `site/fragments/sheet/handrail.html:23`). The spec
  and Chrome use `document.modelContext`; Chrome removed `navigator.modelContext` in 152
  (https://developer.chrome.com/docs/ai/webmcp/updates).
- "The server can't tell, and doesn't need to" (index.html line 84), if handrail adopts an agent header.
- The bare `hx-tool` attribute, if handrail namespaces it.

Links to update: `site/hyperplot/index.html` and `site/examples/glyphfield/index.html` by hand; the class, rows
and sheet fragments by gen. **Retiring** instead orphans `demo-handrail.js` and
`site-data/posters/handrail.html`. `skin-handrail.css` is not quite orphaned: the hub links it by hand at
`site/index.html:46` (outside any `gen:` region), so that line needs a hand edit too. House rule is to move
retired files, not delete them (vibehyper's `CLAUDE.md`, "Deletion is opt-in and previewed").

Hub demo rules [DOC]: real htmx 4 markup; `/demo/…` answered by `site/assets/js/demo-server.js`
(`vhDemo.route(prefix, handler)`); whole-second polling only; no `transition:true` on polls; external scripts
only (hub CSP `script-src 'self' https://challenges.cloudflare.com`, `site/_headers:8`; no inline script, no
`hx-on`). **Honesty**: a real project's demo answers must come from its own code or a recording, not invented
data (precedent: hyperplot plays frames rendered by its Go library, `tools/frames/README.md:3-5,13`).

### 1.5 Featured slot (optional)

A hand-written `site/featured/handrail.html` joins the weekly rotation (`tools/site/hub.mjs:31-35`). Key UI must
fit the top 14rem of a 260 px stage (SPEC.md:147-149). VH.

### 1.6 Split for Level 1

- **Repo:** https URL (public since 2026-12-13), LICENSE, maintainers, status, htmx version, facts, tagline, optional mark art and
  brand colour, then the badge snippet in its README.
- **VH:** register edit, convert-or-retire Ex. 01, plate, skin, responder, poster, Featured, run gen, commit and
  push (pushing `master` deploys the hub).

---

## 2. To get a tenant (Level 2): handrail.vibehyper.media

### 2.1 What the tenant generator requires today

`node tools/tenant/gen.mjs handrail`:

- [GEN] `site-data/tenants/handrail/tenant.json` with `slug, origin, hub, stamps, pages, shared, own, links,
  headers, shell` and boolean `index` (gen.mjs:75-77); the project must be real (gen.mjs:82). VH.
- [GEN][HP] `stamps: { module, pin (7 hex), release }`, checked against the single `tools/frames/go.mod`, which
  requires only hyperplot today (source.mjs:53-59). `pinFromGoMod(module)` (source.mjs:16-25) matches any
  module, so a second `require` line would pin a Go-shaped handrail; one shared go.mod is coupling, not a hard
  block. A JS-first handrail needs a per-tenant pin or a non-Go loader. VH.
- [GEN][HP] `loadSource` (source.mjs:53-89) reads upstream from the Go module cache via `go list -m -json`,
  offline (source.mjs:39-49), and needs at the pin: `client/package.json` (`name`, `version`), a `LICENSE` with a
  line matching `/^(\w+) License\s*$/m` (the `m` flag means any line, not only the first; source.mjs:69),
  `spec/spec.md` with `**Spec version N**` and `## n. … (Level N)` headings (source.mjs:70-71), `go.mod` with a
  `go` directive, and `README.md`. **A JS-only repo fails this as written.**
- [GEN][HP] The Go API doc step always runs (`gen.mjs:104`, `tools/apidoc`). apidoc's `-module` flag defaults to
  `github.com/ironystock/hyperplot` (`tools/apidoc/main.go:19`) and the runner passes only `-mod-dir`,
  `-version` and `-sha` (`tools/apidoc/apidoc.mjs:12`), so `api.json` names hyperplot's module and `goApi`'s
  check against `source.module` fails for any other module (`tools/tenant/docs/godoc/api.mjs:17-22`). A Go-shaped
  handrail is blocked here too until the runner passes `-module` (a small fix). A JS-first handrail has no Go
  API for this step at all.
- [GEN][HP] `VENDORED = ['hx-plot.js','hx-plot-brush.js','hx-plot.css']` is byte-checked against upstream
  `client/` on every run (shared.mjs:16,37-42). This is a hard block for any second tenant, Go-shaped or not:
  `source.read('client/hx-plot.js')` fails on a handrail module.
- [HP] The measurers default to one slug: `SLUG = 'hyperplot'` (`tools/tenant/measure/provenance.mjs:13`; its
  helpers take a `slug` parameter defaulting to it, lines 14, 18, 92), and `bench.mjs`, `quality.mjs`,
  `repo.mjs` and `weight.mjs` write `site-data/tenants/hyperplot/data/` (their header comments).
- [HP] The recorder cross-checks hyperplot's 16 clocked programs (`CLOCKED`, `tools/record/launch-go.mjs:16-22`)
  and throws if a program's `-utc` flag disagrees with that list (line 30). A handrail example that tells time
  with `-utc` (as §2.2 item 9 suggests) would trip it until the list is per tenant.
- [GEN] CSP: `script-src 'self'` alone, no `unsafe-eval`/`wasm-unsafe-eval`, and `default-src`, `object-src`,
  `base-uri`, `form-action`, `frame-ancestors` present (headers.mjs:16-23). hyperplot also sets
  `connect-src 'self'; worker-src 'none'` (tenant.json:94).
- [GEN] Every external URL listed in `links` (gen.mjs:113-114).
- [DOC] A Cloudflare Pages project per tenant (root `tenants/<slug>`, output `site`), custom domain, DNS.
  **The maintainer does this themselves.**

The [HP] coupling is broad: 69 files under `tools/tenant` and `tools/record` mention hyperplot, hx-plot, go.mod
or apidoc. Generalising is a real vibehyper project.

**Decided 2026-12-13: Go-shaped (ADR 0001).** The reasoning: both repo shapes need vibehyper-side generalisation: the vendored check, the measurers'
slug and the recorder's `CLOCKED` list are per-hyperplot whatever handrail looks like. A Go-module-shaped
handrail (a `go.mod`, a Go reference server, `client/`, `spec/spec.md` with levels) only avoids the loader and
pin parts, and makes the apidoc fix small. A JS-first handrail needs those generalised too. So choose the shape for handrail's own
sake (a Go reference server would mirror hyperplot), not to make today's tenant tooling work.

### 2.2 What handrail's repo must provide for a tenant

(G) = any project would need it. (H) = only because hyperplot has it; negotiable.

1. **Tagged releases (G).** Annotated tags plus a GitHub release each. Pages say "vX.Y.Z (sha7)".
2. **CHANGELOG.md (G)**, Keep a Changelog: one `## [x.y.z] - YYYY-MM-DD` per version, breaking items start
   `**Breaking:**`, headings pair one-to-one with released versions (`tools/tenant/data/changelog.mjs:7-30`).
3. **LICENSE (G)** with a `<Name> License` line (by convention the first; the loader accepts any line,
   source.mjs:69); served at `/license.txt` and in the skill.
4. **README and docs (G)** with stable, task-shaped `##` headings in a strict Markdown subset (unknown constructs
   throw, PLAN.md:155). The subset, per `tools/tenant/md/block.mjs:1-8` and `md/inline.mjs:1-6`:
   ATX headings at column 0; paragraphs; `-`, `*`, `+` and `1.` lists (nesting and fences inside items allowed);
   blockquotes; GFM tables; ``` or ~~~ fences; `---` rules; reference definitions; a leading front-matter block
   of `key: value` lines; inline code, links, autolinks, bare URLs, emphasis and strong, backslash escapes.
   Gen throws on setext headings, indented code, lazy continuation lines in list items, tabs as indentation,
   images, footnotes, undefined reference links, and raw HTML anywhere except the README hero (HTML and
   badge-only paragraphs before the first heading, which is dropped). The tenant excerpts by heading id, so renaming a heading fails gen. Suggested headings,
   modelled on what hyperplot's tenant quotes: Why; Quick start; Installing (load order, no `defer`); How it
   works; Accessibility and human parity; Security (what an agent may do, confirmation); Status.
5. **Vendorable client files (G).** Recorded in vibehyper's `site-data/vendor.json` with sha256/sha384. Any CDN
   script in examples must carry `integrity` + `crossorigin` (`tools/tenant/frames/rewrite.mjs:40-42,74-76`).
   **No inline scripts and no `hx-on` in example pages**; gen fails on them.
6. **Size budget and deterministic build script (H)**, if handrail wants a Weight section
   (`tools/tenant/measure/weight.mjs` mirrors hyperplot's `client/build.mjs:36`).
7. **Runnable offline tests (H).** Today's measurers run `go test` bench and cover; a JS project needs a
   vibehyper-side JS measurer.
8. **A spec (H).** Required by the current loader; valuable anyway: the exact rules for which elements become
   tools, how names, descriptions and schemas are derived, the agent request header, result shape.
   Conformance fixtures would feed `/reference/conformance/`.
9. **A runnable example server (G for real demos).** The recorder builds it at the pin and records byte-exact
   exchanges (`tools/record/README.md:3-5`). Needs `-addr` (free port 4900-4999), fixed seeds for state,
   `-now`/`-utc` if it tells time, and ideally `-out DIR` exports byte-identical across runs
   (`tools/record/README.md:41-48,62`). Only the Go launcher works today: `launch-py.mjs` and
   `launch-tutorial.mjs` exist, but they fail with "not in M4" (`tools/record/README.md:28`). A Go example
   that takes `-utc` also needs adding to the recorder's `CLOCKED` list (§2.1).
10. **Quotable rules (G).** Skill gotchas cite `{path, quote}` from upstream and gen fails if the quote
    disappears (`site-data/tenants/hyperplot/skill/gotchas.json:2`). Write rules as single sentences.
11. **Agent surface (G).** The tenant generates `/llms.txt`, `/llms-full.txt`, `.md` twins and an Agent Skill
    at `/skill/<slug>/` plus `/.well-known/agent-skills/index.json`. Skill frontmatter: name = folder,
    description ≤1024 chars (`tools/tenant/skill/skillmd.mjs:1-2,48`). [HP] skill references are built from Go
    API data today.
12. **A repo snapshot (G).** `repo.mjs` reads the repo via `gh api`; numbers appear only on `/data/` with source
    and date.

### 2.3 Split for Level 2

- **Repo:** content at tagged commits (items 1-12).
- **VH:** `site-data/tenants/handrail/*`, `tenants/handrail/site/` (committed gen output), generator
  generalisation, measurers, recorder changes, thumbnails, and the Pages project and DNS (the maintainer).

---

## 3. The agent-demo replay gap

### 3.1 How demos run with no server today

- `site/assets/js/demo-server.js` hooks `htmx:before:request` and sets `ctx.fetch` for same-origin `/demo/*`
  (lines 83-92); it also wraps global `fetch` for `/demo/*` (lines 72-79).
- **POST bodies on the hub:** on the htmx path the handler receives htmx's own `ctx` (demo-server.js:88-91),
  hooked at `htmx:before:request` (lines 83-92). By then htmx 4.0.2 has rewritten `ctx.request.body`
  ([`htmx.js:515-541`](https://github.com/bigskysoftware/htmx/blob/b3ad39a947fe6ee48dd5e9958959e24964dac430/dist/htmx.js#L515-L541)
  in the 4.0.2 dist, identical to npm `htmx.org@4.0.2`):
  it is a FormData only up to and during `htmx:config:request`. A hub handler gets a `URLSearchParams` for
  POST/PUT/PATCH (unless the form is `multipart/form-data`, which stays FormData), and for GET and DELETE
  `body` is `null` and the values are in the URL query (`ctx.request.action`). So a hub handler can read
  tool-call arguments, from the body or the query depending on the method. Untested end to end. On the
  global-fetch path, handlers get no body (demo-server.js:69,76-77).
- Tenant cookbook entries replay recorded frames (`vh-replay/1`; `docs/tenants/hyperplot/REPLAY.md`).

### 3.2 What an agent-first project breaks

1. **POST on the tenant.** The recorder sends GET only (`tools/record/http.mjs:11,45`); request scripts have
   `get:` steps only. A route may name another method, but nothing records one, and routes key on path and
   query, never body (REPLAY.md:47,56; `site/assets/js/demo-replay.js:153-156`).
2. **The agent isn't an HTTP exchange.** The recorder never runs a browser, so tool registration, schemas and
   the agent's choices are never captured.
3. **No model in the page.** Hub and tenant CSPs are `connect-src 'self'`; `script-src` is `'self'` on the
   tenant and `'self' https://challenges.cloudflare.com` on the hub (§1.4; `site/_headers:8`). A live LLM needs
   a Pages Function proxy holding a key, with cost and abuse exposure.
4. **Browser support.** Use the dated table in RESEARCH.md §2.5, not a paraphrase. In short, from
   https://github.com/webmachinelearning/webmcp/blob/1fb314bc5a3c1acdacc9ee43791354432b897941/implementation-status.md:
   a Chrome origin trial from 149 (or a local flag), an Edge 150 origin trial, Opera's built-in AI (shipped
   2026-12-10), ChatGPT Desktop ("supported"), Brave Leo (expected 2027-01-05), Meta Ray-Ban Display ("coming
   soon"); no Firefox or Safari.
   Most visitors have no `document.modelContext`, so the demo must feature-detect and work without it. Using the
   real API on a vibehyper origin needs an origin-trial token for that origin, a maintainer-side registration (token
   mechanics unverified).
5. **Permissions-Policy.** The `tools` feature defaults to `'self'`; same-origin `run/` iframes are allowed;
   vibehyper's headers don't mention `tools` (`site/_headers:11`; tenant.json:98). How several stages on one page
   share one tool namespace is unverified; duplicate tool names reject with `InvalidStateError`.
6. **Determinism.** Tool calls mutate state. Recordings need seeded state and a reset per run.

### 3.3 Options

| # | Option | Honest label it needs | Suits | Cost | Status |
|---|---|---|---|---|---|
| 1 | **Scripted hub responder**, as Ex. 01 does today: real handrail JS on the page, a scripted "agent" calling it, server answers from handrail's own example handler logic | "the agent is scripted" | all concepts, hub plate | low | works today |
| 2 | **In-page caller over a vendored polyfill**: vendor `@w3c/webmcp-polyfill` `dist/polyfill.js`; a scripted agent uses `document.modelContext.getTools()`/`executeTool()` against the tools handrail really registered | "scripted agent, real registration" | A and B | low-medium | polyfill loads from `<script src>`; handrail's example runs it with the real client at `/demo` under `script-src 'self'`; under vibehyper CSP untested |
| 3 | **Recorder POST steps + body-keyed `table` routes** | "recorded at vX (sha7)" | any, tenant | medium, VH-side | unbuilt |
| 4 | **Tool-call transcript recording**: drive the example page in headless Chrome (as `thumbs.mjs` already does for screenshots), capture tool list → call → request → response → swap, replay as a new route kind | "recorded transcript: model, date, pin" | B best (few tools, batched steps) | high, VH-side | unbuilt; WebMCP under headless Chrome unverified |
| 5 | **In-page handler bundle** (`docs/live-demos.md`): project CI ships `handler.js` exporting `handle(Request) → Promise<Response>`; runs the real server code in the page, POST bodies native | "the server runs in your browser" | any | high | designed, untested; conflicts with tenant `worker-src 'none'` and the no-`wasm-unsafe-eval` rule (headers.mjs:20), though pure JS needs no wasm |
| 6 | **Live model via a Pages Function** | "live, model X" | any | ongoing cost, abuse risk | not recommended for launch |
| 7 | **Real browser agent**: visitors with Chrome/Edge (trial or flag) or Opera AI drive the real tools; responder answers the requests | "works in browsers with WebMCP" | A and B | low | needs origin-trial token; inference, untested |

[inf] Options 1 + 2 cover a hub plate now; 7 is a free bonus once a token exists; 3 or 5 are the tenant path.
Option 4 is the most faithful but the most work.

---

## 4. Checklist to hand vibehyper

- [ ] The maintainer: confirm the listing at the first tagged release. Already settled: Ex. 01 became a "coming soon"
      entry; the licence is MIT.
- [x] Repo: LICENSE, README (headings per §2.2 item 4), status, htmx version, maintainers, tagline ≤120 chars.
      README prepared for 0.1.0 on 2026-12-15; the facts for the sheet are proposed in `docs/listing.md` (from `v0.1.1`).
- [x] Repo: example server/handler with seeded state (§2.2 item 9 or §3.3 option 5): `examples/issues`, with `-addr`
      and a fixed seed; no `-out DIR` yet.
- [ ] VH: register entry → `node tools/site/gen.mjs` exits 0 → badge snippet into handrail README.
- [ ] VH: plate `/handrail/` (moved from `/examples/handrail/`, with canonical, `_redirects` and `_headers` updated,
      §1.4), demo per §3.3, stale copy fixed in page, script and poster (`document.modelContext`, attribute name,
      agent header wording).
- [ ] VH (later): tenant generalisation (needed whatever handrail's repo shape, §2.1); Pages project and DNS
      by the maintainer.
