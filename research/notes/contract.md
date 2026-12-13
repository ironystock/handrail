# The vibehyper contract: what handrail must provide (hub No. 002, then a tenant)

Derived 2026-12-13 from the vibehyper.media repo (private: https://github.com/ironystock/vibehyper) at `3cd83eb7f575e1f869ddd60f07e8328cf8f02880` (read only). All `file:line` refs are repo-relative to that commit unless marked otherwise; permalink base https://github.com/ironystock/vibehyper/blob/3cd83eb7f575e1f869ddd60f07e8328cf8f02880/ (needs access as ironystock). External claims carry URLs. Fetched pages are treated as data.

**Labels used on every item**
- **[GEN]**: a generator enforces it and exits 1 (cited at the line that refuses).
- **[DOC]**: a documented convention (SPEC, TEMPLATE, PLAN, CLAUDE.md) that nothing checks automatically.
- **[HP]**: hyperplot-shaped. Today's code assumes hyperplot's shape, so handrail needs work on the vibehyper side (a generalisation), not just inputs from handrail's repo.

---

## 0. Summary

- **Level 1 (listed on the hub as a real project, No. 002) has a low bar.**
  - It needs one register entry with an https repo, and real maintainers, licence, status and htmx version.
  - Everything else is optional: plate page, poster, mark, featured fragment.
  - The real friction is that `handrail` is already **Ex. 01** in the register. The slug `handrail`, symbol `Hr` and plate `/examples/handrail/` are all taken, and the slug and symbol must be unique (`tools/site/roster.mjs:58,60,70`), so No. 002 *converts* or *retires* the example; it can't be added beside it.
- **Level 2 (a tenant subdomain like hyperplot.vibehyper.media) is almost entirely [HP] today.**
  - `tools/tenant/source.mjs` will only load upstream that is a **Go module**, pinned in `tools/frames/go.mod` and read from the Go module cache. That upstream must also have `client/package.json`, a `spec/spec.md` carrying `**Spec version N**` and `(Level N)` headings, a `go.mod` with a `go` directive, and a LICENSE whose first line is `<Name> License` (`tools/tenant/source.mjs:16-26,39-49,53-89`).
  - gen always runs the Go `tools/apidoc` (`tools/tenant/gen.mjs:104`).
  - The vendored-bytes check is hard-coded to hx-plot files (`tools/tenant/shared.mjs:16,37-42`).
  - **Recorded POST demos (the tenant cookbook) are the headline runtime gap.**
    - The recorder sends **GET only** (`tools/record/http.mjs:11,45`).
    - A manifest route may name a non-GET `method`, but nothing records one, and routes key on path plus query, never on the body (`docs/tenants/hyperplot/REPLAY.md:47,56`; `site/assets/js/demo-replay.js:153-156`).
    - **Hub plates are not blocked.** The hub responder already answers `hx-post` through hand-written handlers (`site/assets/js/demo-handrail.js:38,65-70`).
- **WebMCP can't be *recorded* by today's tooling.**
  - The recorder drives HTTP, not a browser, so tool registration is never captured.
  - The pages' CSP is `connect-src 'self'`, so no model runs in the page.
  - Inference, untested: the responder sits under htmx, so a visitor's WebMCP-enabled Chrome could call real tools that fire requests the responder answers.
  - Chrome's docs say the API is in an origin trial from Chrome 149 and behind a local flag. Only a secondary, unverified source says no other browser ships it (§3 gap 4, §5).
- **There is a second, unbuilt contract.** `docs/live-demos.md` designs a per-project `handler.js` bundle (`handle(Request) → Promise<Response>`, §2a below). It would run a project's real server code in the page, and could sidestep the record-and-replay POST gap (inference).

---

## 1. Level 1: listed on the hub as a real project (No. 002)

### 1.1 Register entry (`site-data/projects.json`), validated by `tools/site/roster.mjs`

Shape example: `site-data/projects.json:4-37` (hyperplot). The handrail placeholder sits at `site-data/projects.json:38-60`.

| Field | Rule | Where |
|---|---|---|
| `slug` | `^[a-z0-9]+(-[a-z0-9]+)*$`, unique | [GEN] roster.mjs:60 |
| `placeholder` | `false` (boolean required) | [GEN] roster.mjs:88 |
| `no` | three-digit string, unique; numbers are never reused; next is `002` (gen prints `next-no`) | [GEN] roster.mjs:63-65; tools/site/gen.mjs:105; CLAUDE.md Honesty rule |
| `ex` | must be absent on a real project | [GEN] roster.mjs:65 |
| `symbol` | `^[A-Z][a-z]?$`, unique (`Hr` is held by Ex. 01) | [GEN] roster.mjs:70 |
| `name` | non-empty; every char must be in the Verdana table (printable ASCII + middle dot) or the badge stops gen | [GEN] roster.mjs:71; tools/site/badge.mjs:132-133; tools/site/verdana.mjs:5-7 |
| `tagline` | ≤120 chars | [GEN] roster.mjs:72 |
| `lang` (≤16 chars), `language` | required | [GEN] roster.mjs:73-74 |
| `kind` | one of `KINDS` (`extension`, …); a new kind is a deliberate edit to roster.mjs | [GEN] roster.mjs:34-35,75 |
| `htmxVersion`, `status`, `license` | non-empty strings | [GEN] roster.mjs:76 |
| `class` / `crossFiled` | home `extensions`\|`servers`\|`instruments`\|`curiosities`; crossFiled an array, no repeat of home (the example is `extensions` + `curiosities`, which fits "agents" in Class IV's caption) | [GEN] roster.mjs:22-32,77-84 |
| `accessioned` | real ISO date | [GEN] roster.mjs:85 |
| `maintainers` | non-empty list of real handles | [GEN] roster.mjs:86 |
| `accent` | non-empty; if `site/assets/css/skin-<slug>.css` exists, its `--skin-accent` must equal it (the current skin-handrail.css says `oklch(0.86 0.19 128)`, line 7) | [GEN] roster.mjs:87,104-109 |
| `repo` | `https://…` required for a real project | [GEN] roster.mjs:92 |
| `plate` | optional; a folder URL whose `site/<folder>/index.html` exists, and **never under `/examples/`** for a real project | [GEN] roster.mjs:10,94-97 |
| `poster` | optional repo-relative path that exists | [GEN] roster.mjs:98 |
| `note` | string or null (only hyperplot's "First tenant" note is special) | [GEN] roster.mjs:99; tools/site/hub.mjs:16 |
| `mark` | optional, real only (§1.3) | [GEN] roster.mjs:101-102; tools/site/marks.mjs:32-43 |
| `facts` | optional; the sheet shows the first 4 | [DOC] tools/site/sheets.mjs:15-16 |
| `skinNotes` | optional prose on the sheet | tools/site/sheets.mjs:22 |
| No `stars`, `downloads`, `lastCommit` anywhere on the hub | the refusal is coded for placeholders; for real projects it is policy | [GEN] roster.mjs:91 (placeholders); [DOC] SPEC §6 `riffs/specimen-v2/SPEC.md:155-159` |

After an edit, run `node tools/site/gen.mjs`. It must exit 0 and its output is committed (CLAUDE.md Layout; tools/site/gen.mjs:47-51). Effects:
- It writes `site/badge/handrail.svg` and prints the README snippet (`tools/site/gen.mjs:107`).
- `site/assets/data/roster.json` carries `placeholder:false`, so `/demo/status/handrail` starts refusing (`tools/site/gen.mjs:85-88`; `site/assets/js/demo-server.js` header comment).
- The counts line switches from the one-project form to "N real projects · L languages · M maintainers" (`tools/site/hub.mjs:21-24`).
- The example note above the grid changes (`tools/site/hub.mjs:42-47`).

### 1.2 What handrail's repo must have for Level 1

- [GEN] A public **https repository** (roster.mjs:92). The sheet's footer links it (`tools/site/sheets.mjs:19-21`).
- [DOC] A real **licence** (the register value is shown on the sheet and plate), real **maintainer handles**, an honest **status** ("experimental", "pre-release · 0.x"), and the **htmx version** it targets (hyperplot's entry says `4.0.2`, `site-data/projects.json:20`).
- [DOC] **Facts** for the sheet, taken from its README or GitHub (the register note says hyperplot's came "from its README and GitHub", `site-data/projects.json:2`).
- Nothing else is strictly required: no tag, no release, no demo.

### 1.3 Brand inputs (all optional for Level 1; each is checked if given)

- **Mark** [GEN], `tools/site/marks.mjs`:
  - Place it at `site/assets/marks/handrail/<file>.svg`, or at `site-data/marks/handrail/<file>.svg`, which gen copies over (marks.mjs:35-36, 82-89).
  - It must be a safe SVG: root `<svg>`, no script, foreignObject or handlers, only `#fragment` refs (`tools/site/svgsafe.mjs`; PLAN.md:68). It must also have a **square viewBox** and be **≤16,384 bytes** (marks.mjs:22-29). It is designed for dark grounds and drawn 32-128 px.
  - The folder may hold `favicon.svg` (the ≤24 px re-cut, which the badge inlines at 14 px, `tools/site/badge.mjs:121-125`).
  - With a plate it **must** also hold `favicon-32.png` and `apple-touch-180.png` (marks.mjs:18,41).
  - Once a mark exists, the hand-written plate chip must show `<img src="/assets/marks/handrail/…">`, the plate `<head>` must link all three icons, and any Featured head must show the mark (marks.mjs:66-75).
  - The badge must fit **≤8,192 bytes** (badge.mjs:21,136).
- **Accent** [GEN]: one `oklch()` value, equal in the register and the skin (roster.mjs:104-109).
- **Skin** [DOC]:
  - Write it as `site/assets/css/skin-handrail.css`, shaped `@layer skin { @scope ([data-skin="handrail"]) {…} }`.
  - It must set `--skin-accent`, `--skin-bg` and `--skin-ink`, and may add at most one webfont.
  - It must work in stages 260-1200 px wide.
  - It may not use `:root`/`html`/`body`, `position: fixed`, `!important` or `z-index`, may not restyle the stage box, may not set a `view-transition-name` outside `sk-handrail-`, and may not put `transition:true` on polling (SPEC.md:102-132).
  - A skin already exists from the example (terminal green, with the notes at `site-data/projects.json:58`). Whether the maintainer keeps it is a brand decision.
- **Poster** [DOC]: SPEC says every submission ships one, "an SVG frame or a frozen `posters/<slug>.html` copied from the demo's own output" (SPEC.md:135-145; TEMPLATE.md:79-81).
  - gen sanitises it: ids are prefixed; hx request attributes, `tabindex` and `data-hp*` are stripped; `<button>` becomes `<span>`. **The `hx-tool` attribute survives** (`tools/site/posters.mjs:22-34`).
  - Without one, gen draws the fallback (posters.mjs:53-56).
  - `site-data/posters/handrail.html` exists today, but it is an example's poster, invented content.

### 1.4 The plate (`/handrail/`), optional but expected

[DOC] It follows TEMPLATE.md sections 1-7 (`riffs/specimen-v2/TEMPLATE.md:22-75`) and SPEC §7 (SPEC.md:161-178):
- rail, sheet with chip, `Plate 002`, h1, tagline;
- `figure.exhibit` with a **live demo** in `div.exhibit__stage[data-skin="handrail"]`, A-D pins and notes;
- a six-cell `dl.spec`;
- §1 Description;
- §2 Source with Maintainers, Repository, **Docs** (only once it has its own site) and an install label-card;
- optionally a plate supplement and the `xref`.

Converting the example page (`site/examples/handrail/index.html`) means removing:
- the `aside.plate__example` (line 53);
- the "Example page" `<title>`, rail and `plate__no` (lines 6, 44, 57);
- `robots noindex` (line 9);
- the made-up maintainers and "Repository: None" (lines 110-112);
- the "Example" stamp (line 126);
- the invented install lines (lines 121-123, which name a `/js/handrail.js` that doesn't exist);
- the fake-agent demo's invented issues (`site/assets/js/demo-handrail.js:7-17`).

Real projects show **no status widget, stars or activity numbers** (TEMPLATE.md:59-60; SPEC.md:155-159).

**Pages that link `/examples/handrail/` today**, which a conversion must update:
- by hand: `site/hyperplot/index.html` and `site/examples/glyphfield/index.html` (See also chips);
- by gen, which rewrites them from the register: `site/fragments/class/{all,curiosities,extensions}.html`, `site/fragments/rows/{all,curiosities,extensions}.html` and `site/fragments/sheet/handrail.html`.

Retiring the example rather than converting it would also orphan `site/assets/js/demo-handrail.js`, `site/assets/css/skin-handrail.css` and `site-data/posters/handrail.html`. The house rule is to move them, not delete them (CLAUDE.md "Deletion is opt-in and previewed").

Demo constraints on the hub [DOC]:
- real htmx 4 markup;
- `/demo/…` answered by `demo-server.js` (`vhDemo.route(prefix, handler)`; site/assets/js/demo-server.js header);
- whole-second polling with `data-live`;
- no `transition:true` on polls (TEMPLATE.md:87-96; SPEC.md:225);
- external scripts only (hub CSP `script-src 'self' https://challenges.cloudflare.com`, `site/_headers:8`; CLAUDE.md "Don't add inline `<script>` or `hx-on`").

For a real project the honesty rule means the demo's answers must come from the project's own code or a recording, not from invented data. hyperplot's plate plays frames rendered by its real Go library (`tools/frames/README.md:3-5,13`, `site/assets/js/demo-hyperplot.js:32`). [DOC, by precedent]

### 1.5 Featured rotation (optional)

[GEN] A hand-written `site/featured/handrail.html` puts it in the weekly rotation (`tools/site/hub.mjs:31-35`). With a mark, its `header.featured__head` must show it (marks.mjs:73-75). The slot height is fixed: 14rem on phones, 21-22rem wider, so key UI must sit in the top 14rem of a 260 px stage (SPEC.md:147-149).

### 1.6 What stays on the vibehyper side (Level 1)

The register edit, plate HTML, skin CSS, demo responder JS, poster, featured fragment, running `tools/site/gen.mjs`, and the commit and push (which deploys the hub, CLAUDE.md "Pushing to `master` deploys"). From its own repo handrail supplies only facts, a licence, a repo URL and (optionally) the mark SVG and brand colour. Then it **pastes the badge snippet** into its README, as hyperplot did (upstream brief U5, `docs/tenants/hyperplot/PLAN.md:140`).

---

## 2. Level 2: a tenant subdomain (handrail.vibehyper.media)

### 2.1 What gen requires today, and what is [HP]

**Entry and manifest** (`node tools/tenant/gen.mjs handrail`):
- [GEN] `site-data/tenants/handrail/tenant.json` with the keys `slug, origin, hub, stamps, pages, shared, own, links, headers, shell` and a boolean `index` (gen.mjs:75-77). The project must be real (gen.mjs:82). Shape: `site-data/tenants/hyperplot/tenant.json:1-110`.
- [GEN] `stamps`: `{ module, pin (7 hex), release (tag or null) }`, checked against `tools/frames/go.mod` (source.mjs:53-59). **[HP]**
  - There is **one** `tools/frames/go.mod`, and it requires only hyperplot (`tools/frames/go.mod`: `require github.com/ironystock/hyperplot v0.13.0`).
  - So a second tenant needs either a per-tenant pin file or a non-Go loader.

**Upstream loader** `loadSource` (source.mjs:53-89) **[HP]**:
- It reads the module from the Go module cache via `go list -m -json`, offline (source.mjs:39-49).
- It fails unless these exist at the pin:
  - `client/package.json` (`name` and `version` become npmName and extVersion; source.mjs:67,88);
  - `LICENSE` with a first line matching `^(\w+) License\s*$` (source.mjs:68-69);
  - `spec/spec.md` with `**Spec version N**` and `## n. … (Level N)` headings (source.mjs:70-71);
  - `go.mod` with a `go` directive (source.mjs:72);
  - `README.md` (source.mjs:86).
- **A JS-only handrail repo can't satisfy this as it stands.**

**Go API docs** **[HP]**:
- `goApi(source)` always runs (gen.mjs:104). It drives `tools/apidoc` (Go, `go/doc`) and writes `site-data/tenants/<slug>/api.json` (gen.mjs:134,156).
- The docs modules include `godoc.mjs` and `/reference/go/` (PLAN.md:52).

**Shared assets** [GEN] (`tools/tenant/shared.mjs`):
- Files listed in `shared` are copied from the hub's `site/assets/` and hashed into `shared-lock.json`. `--check` fails on drift (shared.mjs:27-30,57-80).
- `own` files come from `site-data/tenants/<slug>/assets/` (shared.mjs:32).
- **[HP]**: `VENDORED = ['hx-plot.js','hx-plot-brush.js','hx-plot.css']` is checked byte-for-byte against upstream `client/` on every tenant run (shared.mjs:16,37-42).

**Headers** [GEN] (`tools/tenant/headers.mjs:16-23`):
- The CSP must have `script-src 'self'` alone, no `unsafe-eval` or `wasm-unsafe-eval`, and `default-src`, `object-src`, `base-uri`, `form-action` and `frame-ancestors` present.
- hyperplot's policy also sets `connect-src 'self'; worker-src 'none'` (tenant.json:94).

**Links** [GEN]: every external URL must be listed in `tenant.json` `links` (gen.mjs:113-114; tenant.json:77-87).

**Deploy** [DOC]:
- A Pages project per tenant (hyperplot's is `hyperplot-vibehyper`), with root `tenants/<slug>`, output `site`, watch paths `tenants/<slug>/**`, a custom domain, and the hub excluding `tenants/**` (PLAN.md:40).
- Creating it is a Cloudflare/DNS action, which the maintainer does themselves (their standing rule: agents may push once work is reviewed and verified, but never make Cloudflare or DNS changes).

The [HP] coupling is broad: 69 files under `tools/tenant` and `tools/record` mention `hyperplot`, `hx-plot`, `go.mod` or `apidoc` (grep, this session). They include charts/, surface/, docs/godoc, the measurers, home/ and skill/. The generalisation is a real vibehyper project, not a config change.

### 2.2 Upstream artifacts a tenant draws on (the checklist handrail can satisfy from its repo)

These are what hyperplot provides and the tenant consumes. Items marked **(G)** are general (any project would need them). Items marked **(H)** exist only because hyperplot has them.

1. **Tagged releases (G).**
   - The pin is a release tag, and pages say "vX.Y.Z (sha7)". GitHub links pin to the commit, never the tag (PLAN.md:10; tenant.json:2 `stamps`).
   - Re-pins are routine (hyperplot had 16 releases in 13 days, PLAN.md:10).
   - Tag annotated releases, and create a GitHub release for each (`repo.mjs` reports which tags have releases, PLAN.md:86,92).
2. **CHANGELOG.md in Keep-a-Changelog form (G).**
   - A `# ` title heading, then one `## [x.y.z] - YYYY-MM-DD` per version (as hyperplot writes it; the code checks the title heading, `tools/tenant/data/changelog.mjs:29-30`, and that each `.
   - Breaking items open with `**Breaking:**` (changelog.mjs:7,11).
   - The headings must pair one-to-one with `data/repo.json` versions (changelog.mjs:19-23).
3. **LICENSE (G, with an H-shaped parser).** The first line is `<Name> License` (source.mjs:68-69). It is served verbatim at `/license.txt` and in the skill (PLAN.md:59; skill.mjs:55).
4. **README (G).**
   - The homepage takes the one-line pitch from it, plus install lines and status (REDESIGN.md:41-45).
   - Docs pages are **excerpts of upstream Markdown by heading** (`{ from: 'docs/x.md#heading' }`, `tools/tenant/docs/README.md` Module API). So write the README and `docs/*.md` with stable, task-shaped `##` headings, using only the strict Markdown subset the renderer accepts (unknown constructs throw: PLAN.md:155).
   - Keep the README's status lines true at each tag, because stale wording becomes a drift note (PLAN.md:143).
5. **Client files that can be vendored with hashes (G).**
   - Every third-party file the site serves is recorded in `site-data/vendor.json` with path, source, licence, bytes, sha256, sha384 (SRI form), `upstream_pins` and `checked` (vendor.json:2-12).
   - The tenant's recorded pages may only load CDN scripts that are vendored and whose `integrity` matches the vendored sha384 (`tools/tenant/frames/rewrite.mjs:40-42,74-76`). So if handrail's examples load `handrail.js` from a CDN, they should carry `integrity` + `crossorigin`. Unpinned CDN URLs can't run under `script-src 'self'`.
   - The scripts need no `defer` races: hyperplot documents its load order, and the skill gotchas quote it (gotchas.json `no-defer-htmx`).
   - The files must have **no inline scripts and no `hx-on`**: gen fails on a recorded page with either (RUNTIME.md:49; CLAUDE.md).
6. **A size budget and a build script (H, generalisable).**
   - `measure/weight.mjs` runs terser with exactly the arguments at `client/build.mjs:36` and cross-checks upstream's own `node client/build.mjs` (PLAN.md:82; measure README:44-50).
   - For handrail this means a deterministic build/minify script and a stated budget (gated in CI), or no Weight section.
7. **Tests and benchmarks (H, Go-shaped).**
   - `bench.mjs` runs `go test -bench`, and `quality.mjs` runs `go test -cover` (PLAN.md:83-84).
   - A JS project would need a JS equivalent, such as `node --test` coverage. That is vibehyper-side measurer work, and the repo must have a runnable, offline test command.
8. **A spec document (H).**
   - `spec/spec.md` with a version line and levels is required by source.mjs:70-71.
   - Conformance fixtures under `spec/conformance/` feed `/reference/conformance/` (PLAN.md:50,90).
   - For handrail this is optional. A short spec is valuable, though (the tool-schema derivation rules: which attributes become name, description and inputSchema).
9. **A runnable example server, for recorded demos (G for "real demos", H in detail).**
   - The recorder builds the real program at the pin and records byte-exact exchanges (`tools/record/README.md:3-5`). gen never runs it.
   - Today's launchers are `go` (built from `tools/frames`), `python` and `tutorial` (`tools/record/README.md:27-28,56`).
   - Deterministic clock flags:
     - a program that defines `-utc` must be run with `clock: { now, utc: true }`;
     - `-speed` is optional;
     - `-addr` takes a free port 4900-4999, and a hard-coded port is allowed only if the program really hard-codes it (`tools/record/README.md:41-48`; RUNTIME.md:11,20-21).
   - `-now` starts a running clock, so recordings aren't byte-identical. **`-out DIR` exports must be byte-identical across ≥2 runs** (`tools/record/README.md:62`; RUNTIME.md:21-22).
   - For handrail:
     - an example server (any language the launchers support, or a new launcher) with `-addr`;
     - fixed seeds for any "issue tracker"-style state;
     - `-now`/`-utc` if it tells time;
     - ideally `-out` for static exports.
   - Without these the tenant has no live examples.
10. **Examples quoted by gotchas (G).**
    - Skill gotchas are data in `site-data/tenants/<slug>/skill/gotchas.json`. Each upstream item cites `{path, quote}`, and gen exits 1 if the quote is gone at the pin (gotchas.json:2).
    - So handrail's docs should state its rules in quotable sentences. Examples: "Load X without `defer`", "a tool name must match /…/", "tool calls fire the element's own request".
11. **Agent surface (G, and especially apt for handrail).** `/llms.txt`, `/llms-full.txt`, `.md` twins and the Agent Skill at `/skill/<slug>/` are generated from the same parsed sources (PLAN.md:17,57-58).
    - The skill frontmatter is checked against the Agent Skills rules: name = folder, description ≤1024 chars (`tools/tenant/skill/skillmd.mjs:1-2,48`).
    - The skill is published via `/.well-known/agent-skills/index.json` with a byte-reproducible `.tar.gz` (CLAUDE.md; skill.mjs:64-67).
    - **[HP]**: skill references are built from `surface.json` and `api.json`, with the Go API pages (skill.mjs:43-55).
12. **A repo snapshot (G).** `repo.mjs` reads the repo through `gh api`: licence, tags, releases, CI, stars and forks, shown only on `/data/#repository` with source and as-of date (PLAN.md:86; SPEC.md:155-159).
13. **Thumbnails (G, vibehyper side).** `tools/tenant/thumbs.mjs` shoots each built entry's `run/` page in headless Chrome. The output is committed, and gen fails if one is missing or stale (`tools/tenant/thumbs.mjs:1-12`).

### 2a. The other contract: in-page handler bundles (`docs/live-demos.md`), designed but not built

`docs/live-demos.md` describes a different way a project supplies a demo: run its real server code in the page instead of replaying recordings. **Its own "Tier A/B" are isolation tiers (live-demos.md:46-53), not this note's Levels 1 and 2.**

- **What the project's CI publishes** (live-demos.md:24-32):
  - `handler.js`, exporting `handle(Request) → Promise<Response>`;
  - an optional hashed `.wasm`;
  - a placeholder SVG;
  - a manifest entry.
- **Rules for the handler:**
  - return a full page when `HX-Request` is absent;
  - make SSE a `text/event-stream` ReadableStream that resumes from `Last-Event-ID`;
  - keep state in the clock or in IndexedDB `vh:<project>` (workers respawn);
  - escape echoed input;
  - accept per-instance ids.
- **Deploy:** bundles are versioned at `/demo-assets/<project>/<version>/`, and a hand-run script vendors them (live-demos.md:36).
- **Runtime:** one module Worker per tenant, and a router that wraps `fetch` for `/demo/<project>/` (live-demos.md:7-17). Its CSP is `script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'` (live-demos.md:20).
- **Status:** the Worker and MessagePort design is untested (live-demos.md:59-61).
- **Conflicts with what is built today:**
  - tenant `worker-src 'none'` (tenant.json:94);
  - headers.mjs refuses any `wasm-unsafe-eval` "until the wasm renderer (v1.1)" (`tools/tenant/headers.mjs:20`).
- **Why it matters for handrail (inference).** A pure-JS `handle(Request)` needs no wasm. It receives a real `Request`, so POST bodies and tool-call arguments arrive natively, and state can be seeded. For handrail that may beat extending the GET-only recorder. On the handrail side it means shipping a small, deterministic example server written as a fetch handler, either importable in the browser or bundled by its CI.

### 2b. README sections the tenant actually quotes (for hyperplot, as a model)

The guide modules excerpt these upstream headings by id (grep `from: '…README.md#…'` over `tools/tenant`):
- `README.md#why-server-rendered-charts-with-htmx`, `#quick-start-the-extension`, `#reference-server-go`, `#status`;
- `client/README.md#installing`, `#how-it-works`, `#keyboard-and-accessibility`;
- plus `spec/conformance/README.md`, `spec/hpcheck/README.md` and `docs/brand/README.md`.

A handrail analogue would be:
- Why (the pitch);
- Quick start;
- Installing (load order, `defer` rules);
- How it works (attribute → tool schema → request);
- Accessibility and human parity;
- Security (which elements may become tools, confirmation);
- Status;
- a brand README if it has a mark.

Heading ids are GitHub's slugs, so renaming a heading breaks the excerpt and gen fails, which is useful drift detection.

### 2.3 What stays on the vibehyper side (Level 2)

Everything under `site-data/tenants/<slug>/` (tenant.json, request scripts, recordings, data JSON, gotchas, thumbs, own CSS and JS) and `tenants/<slug>/site/` (committed gen output only), the generators, the measurers, the recorder, the Pages project, the Cloudflare DNS and the hub plate's Docs row (PLAN.md:22-37,62). handrail's repo provides only upstream content at tagged commits.

---

## 3. The replay runtime: what it is, and what an agent-first project breaks

**How demos run with no server**
- `demo-server.js` hooks `htmx:before:request` and sets `ctx.fetch` for same-origin `/demo/*`. It also wraps global `fetch` for `/demo/*` (hx-sse reconnects).
- On the global-fetch path, handlers receive `ctx.request = { action, method, headers, signal }`, with no body field (`site/assets/js/demo-server.js:69,76-77`). On the htmx path, the handler gets htmx's own request context (`demo-server.js:88-91`). Whether that context carries the POST body is **unverified**: htmx.js was not read this session.
- Hub example plates use hand-written handlers (`demo-handrail.js:65-70`).
- Tenant cookbook entries use recorded frames: a `vh-replay/1` manifest at `/assets/frames/<rev>/<slug>/manifest.json`, with one file per distinct body named `<sha12>.(svg|html|txt)` and a `<meta name="vh-replay">` in `<head>` (REPLAY.md:7-10,15-24).
- The route kinds are `static`, `seq`, `ptag-seq`, `sse`, `follow` and `table` (REPLAY.md:47-56).

**Gaps for handrail** (each from the repo, not speculation)

1. **POST and bodies (tenant recordings only; hub hand-written handlers already answer POST, `demo-handrail.js:66-67`).**
   - The recorder's HTTP client issues `method: 'GET'` only (`tools/record/http.mjs:11,45`). Request scripts have `get:` steps only (`tools/record/README.md:61`).
   - A route spec has one `method`, default GET. Any other method gets the "not recorded" note (REPLAY.md:47; demo-replay.js:153-156).
   - `table` keys come from query rules (REPLAY.md:56).
   - Tool calls that fire `hx-post` with form-encoded or JSON args therefore can't be recorded or replayed today. Needed:
     - recorder POST steps with bodies;
     - a responder `ctx.request.body` (htmx's request context has one, **unverified**: not read in this session);
     - a body-keyed `table`.
2. **The agent is not an HTTP exchange.**
   - The recorder talks to the server over raw `node:http`. It never runs a browser, so it never sees tool registration through either WebMCP API (Imperative JS or Declarative form annotations; method names not verified here), tool schemas, or the agent's choice of tool.
   - A faithful demo needs a new recording kind: a **tool-call transcript** (tool list as the page registered it, then call → request → response → swap). It could be captured by driving the example page in headless Chrome, as `thumbs.mjs` already does for screenshots (thumbs.mjs:1-12).
   - Whether headless Chrome exposes WebMCP is **unverified**. Chrome's page says the API is "primarily designed for local browser workflows with a human in the loop" (https://developer.chrome.com/docs/ai/webmcp, "Limitations", last updated 2026-10-07).
3. **No model in the page.**
   - Tenant and hub CSPs are `connect-src 'self'` and `script-src 'self'` (tenant.json:94; site/_headers:8; headers.mjs:19). A live LLM agent would need a Pages Function proxy holding a key (functions/ is allowed, CLAUDE.md Stack), with cost and abuse exposure.
   - Otherwise the "agent" is a **replayed transcript**. Under the honesty rule it must be labelled as recorded or scripted (what model, when, at what pin), as speed-scaled recordings are (PLAN.md:152,156).
4. **Browser support.**
   - WebMCP is available "from Chrome 149" via an origin trial, or locally via `chrome://flags/#enable-webmcp-testing`, with two APIs: Imperative (JS) and Declarative (annotated HTML forms) (https://developer.chrome.com/docs/ai/webmcp, "Get started", "Use WebMCP APIs").
   - A secondary source says only Gemini in Chrome consumes the tools and no other browser ships it (https://www.scalekit.com/blog/webmcp-implementation-guide; secondary, unverified).
   - So most visitors' browsers have no `navigator.modelContext`. The demo must feature-detect it and show the simulated panel by default.
   - Using the real API on `handrail.vibehyper.media` would need an origin-trial token for that origin. Typically that is a `<meta http-equiv="origin-trial">` tag or an `Origin-Trial` header (https://developer.chrome.com/docs/web-platform/origin-trials, not fetched this session: **unverified detail**). Registering it is a maintainer-side, per-origin action.
5. **Permissions-Policy and iframes.**
   - Both WebMCP APIs are gated by the `tools` permissions policy, which defaults to `self`, so same-origin frames are allowed and cross-origin iframes need `allow="tools"` (https://developer.chrome.com/docs/ai/webmcp, "Permissions policy").
   - Tenant cookbook entries run in **same-origin** `run/` iframes (PLAN.md:74), so the default would allow registration inside them.
   - The hub and tenant `Permissions-Policy` headers don't mention `tools` (site/_headers:11; tenant.json:98), so it stays at the default.
   - Several stages on one page would each register tools into one top-level context. How a frame's tools are scoped is **unverified**.
6. **Determinism.** Tool-call demos mutate state, such as labelling or closing an issue. Recordings need seeded state and a reset per run (cf. `-now`/fixed seeds; tools/frames/README.md:13).
7. **The poster sanitiser keeps `hx-tool`** (`tools/site/posters.mjs:7`, "classes and hx-tool kept"; the button-to-span rewrite is at :34). The hub already anticipates the attribute, but it is the example's invented one. Whatever attribute handrail really uses should be added there if posters should keep it.

---

## 4. General vs hyperplot-specific: a quick table

| Contract item | General | hyperplot-specific today |
|---|---|---|
| Register fields, numbering, honesty, badge, mark rules | yes | the `note: "First tenant"` lede |
| Plate template, skin contract, Featured | yes | the `--hp-*` skin hooks and the `.hp-tip` portal exception (SPEC.md:118,151-153) |
| Tagged pin, stamps, "vX (sha7)" | idea general | Go-module pin in `tools/frames/go.mod`, cache `.info` (source.mjs:16-49) |
| Upstream file set | README, LICENSE, CHANGELOG | `client/package.json`, `spec/spec.md` markers, `go.mod` (source.mjs:67-72) |
| Docs by excerpt, llms, `.md` twins | yes | Go reference (`tools/apidoc`, godoc pages), surface.json from hx-plot |
| Agent Skill + well-known | yes | refs built from surface/api/spec; gotchas tag "htmx 4.0.2" check against surface.json (gotchas.json:2) |
| Shared hub assets + lock | yes | `VENDORED` hx-plot byte check (shared.mjs:16) |
| Recorder | idea general | Go launcher, `CLOCKED` list, GET-only, hx-plot `hp-*` params and widths (`tools/record/README.md:41-48,66,98`) |
| Replay `vh-replay/1` | GET/SSE/ptag general | a route may name a method, but nothing records non-GET and nothing keys on the body; no tool-call kind |
| Measurers | provenance format general (measure README:24-40) | terser args from `client/build.mjs:36`, `go test` bench/cover |
| Thumbs | yes | targets per entry (`thumbs/targets.mjs`) |

---

## 5. External facts used (all re-checkable)

- WebMCP: proposed standard; Imperative and Declarative APIs; origin trial from Chrome 149; local flag `chrome://flags/#enable-webmcp-testing`; `tools` permissions policy defaulting to `self`, with `allow="tools"` for cross-origin iframes; headless is not the design target. Source: https://developer.chrome.com/docs/ai/webmcp (published 2026-05-18, last updated 2026-10-07; fetched 2026-12-13).
- Explainer and Community Group: https://github.com/webmachinelearning/webmcp (linked from the page above; not read this session).
- "Only Gemini in Chrome consumes the tools; no other browser ships it": https://www.scalekit.com/blog/webmcp-implementation-guide (secondary, search snippet only, **unverified**).
- No method signatures of `navigator.modelContext` are asserted here. The hub example's JSON panel (`demo-handrail.js:42-44`, `{name, description, inputSchema}`) is invented display, not a verified API shape.
