# handrail and vibehyper: the plan

This maps every requirement in [`VIBEHYPER-CONTRACT.md`](VIBEHYPER-CONTRACT.md) to a file here or to a task for a later
vibehyper session. `C §n` means a section of that contract. Written 2026-12-13.
**Done since:** listed as No. 002 (2026-12-18) and the docs site is up (https://handrail.vibehyper.media/); the tables below keep the
states from before that, except the badge row. §6 is current.

**What was checked.** The states of files in this repo were last checked on 2026-12-15, for the `v0.1.0` tag (branch
`release/v0.1.0`, from `main` at `f233db7`), §3's answers and §4.1 row 1 on 2026-12-16 (`build/recording`), and §1's
listing rows on 2026-12-16 against `v0.1.1` (`docs/listing`). They were first written from branch `build/bridge` at
`ee8e16d`, on 2026-12-13. The private vibehyper repo was not opened. Everything about it comes from the contract, which
describes commit `3cd83eb` plus one later change (the "coming soon" entry), so a vibehyper session must check first.

**States.** *Exists*: in the tree on that branch, or recorded as done in this repo's docs. *In part*: some of it exists,
as the row says. *Planned*: not started. *Blocked*: waits for something named in the row.

**Who.** *Repo* is this repo. *VH* is a vibehyper session, held with the maintainer. *Maintainer* is a decision or an
action that only they take. This repo never edits vibehyper. Text marked [inf] is inference, not from the contract.

## 1. Level 1: listing as No. 002

Decided: handrail is listed at its first tagged release, and the maintainer still confirms first. That gate is the
maintainer's decision. The contract itself doesn't require a tag, a release, npm or a demo (C §1.2).

### 1.1 What this repo supplies

| Requirement | C § | Who | File or task | State |
|---|---|---|---|---|
| Public https repo URL | 1.1, 1.2 | Repo | https://github.com/ironystock/handrail | exists |
| Licence | 1.1, 1.2 | Repo | `LICENSE` (MIT) | exists |
| Honest status, e.g. "experimental · 0.x" | 1.1, 1.2 | Repo | `README.md`, Status: "0.1.2, experimental" | exists |
| Real maintainer handle; htmx version | 1.1, 1.2 | Repo | `ironystock` and `4.0.2`, both stated in `README.md` | exists |
| Name, in the badge's characters | 1.1 | Repo | `handrail` (ADR 0002) | exists |
| Tagline, 120 characters or fewer | 1.1 | Repo | proposal (92), the first line of `README.md`: "An agent-first extension for htmx 4: lets agents read and drive the same page a person uses." | exists |
| `lang` (16 or fewer), `language` | 1.1 | Repo | [`docs/listing.md`](docs/listing.md): `JavaScript, Go` and `JavaScript and Go` [inf]; VH checks how the two fields differ | proposed; the maintainer confirms |
| Facts: short, true, checkable in the repo | 1.2 | Repo | [`docs/listing.md`](docs/listing.md): seven, from `README.md` at `v0.1.1`, each with its source. Nothing unbuilt, and no browser support beyond RESEARCH.md §2.5 | proposed; the maintainer confirms |
| First tagged release (the maintainer's gate) | 1.2 | Repo, once the maintainer agrees | `CHANGELOG.md`, an annotated tag and a GitHub release | done at `v0.1.0`: an annotated tag and a GitHub release, made once the maintainer agreed |
| Badge snippet in the README | 1.2 | Repo | `README.md`, above the title: the tenant's generator refuses an image after the first heading | exists |
| Mark: safe square SVG, 16,384 bytes or fewer | 1.3 | Repo hosts the art, VH copies it | optional; not in the approved layout. With a plate, a mark also needs `favicon-32.png` and `apple-touch-180.png` | planned |

### 1.2 What a vibehyper session does

| Requirement | C § | Who | Task | State |
|---|---|---|---|---|
| `slug`, `placeholder: false`, `no: "002"`, no `ex` | 1.1 | VH | convert the existing entry, because slug and symbol must be unique. Check that `next-no` is still 002 | blocked: needs the maintainer's yes, then a vibehyper session |
| `kind`, `class`, `crossFiled`, `accessioned` | 1.1 | VH | propose `extension` and `extensions`; the date is the listing day | blocked: as above |
| `symbol`; `accent` equal to `--skin-accent` | 1.1, 1.3 | Maintainer, then VH | keep `Hr` and the example's green, or choose others | planned |
| `repo`, `license`, `status`, `htmxVersion`, `maintainers`, `tagline`, `lang`, `language` | 1.1 | VH | enter the values in [`docs/listing.md`](docs/listing.md), re-checked at the listed tag | blocked: as above |
| `plate` not under `/examples/`; optional `poster`, `mark`, `facts`, `skinNotes`, `note` | 1.1 | VH | `plate` is `/handrail/` | blocked: as above |
| No stars, downloads or commit dates on the hub | 1.1 | VH | leave them out | planned |
| Generator exits 0 and its output is committed | 1.1 | VH | `node tools/site/gen.mjs`. It writes the badge, changes the hub counts and makes `/demo/status/handrail` refuse | blocked: as above |
| Skin rules | 1.3 | VH | review `skin-handrail.css` against C §1.3 | planned |
| Poster from the demo's real output | 1.3 | VH | the old poster is invented and can't be reused; the generator won't catch that | blocked: needs the demo |
| Plate page | 1.4 | VH | `/handrail/`, "Plate 002", per C §1.4; see §2 below | blocked: needs the demo on the hub and the maintainer's yes |
| Featured slot | 1.5 | VH | optional; not proposed for the first listing | planned |

## 2. What the "coming soon" entry becomes

The contract records that the hub now has an honest "coming soon" entry: concept-neutral copy, with a status panel where
the demo was. It doesn't say which register fields that entry uses or where its page lives. Check both first.

| Now, per the contract | At listing | C § |
|---|---|---|
| An entry that isn't a real numbered project | a real project: `placeholder: false`, `no: "002"`, no `Ex.` number | 1.1 |
| "Coming soon" copy | the status, facts and install lines of the tagged release | 1.2, 1.4 |
| Status panel | a live demo with the scripted-agent label (§3). Real projects show no status widget | 1.4 |
| Its page, at a path to be checked | `site/handrail/index.html`, moved rather than edited in place if it is under `/examples/` | 1.4 |
| Canonical link, the `/demo/handrail/*` redirect and cache rule, as found | canonical `/handrail/`, redirect to `/handrail/`, and a `no-cache` rule for `/handrail/` | 1.4 |
| Links from the hyperplot and glyphfield pages | checked by hand; class, rows and sheets come from the generator | 1.4 |

**Example content to clear, if any is left:** the example aside, title, number and stamp, `robots noindex`, made-up
maintainers and issues, "Repository: None", and install lines naming `/js/handrail.js` (C §1.4). The real file is
`client/hx-handrail.js`, or `client/hx-handrail.min.js`, the same script minified. Retired files are moved, not deleted.

**Stale copy.** The contract lists these at `3cd83eb`. The "coming soon" change may have removed them, so search the hub's
pages, scripts, posters and generated fragments for each string before editing.

| Stale | Correct now | Why |
|---|---|---|
| `navigator.modelContext` (page, demo script, poster, generated fragment) | `document.modelContext` | Chrome removed the old one in 152; the spec forbids falling back to it (spec §13.2) |
| "The server can't tell, and doesn't need to" | an agent's htmx requests carry `HX-Handrail: agent`. It is a claim, not proof | ADR 0002, spec §12 and §15.1 |
| bare `hx-tool` | `hx-handrail:tool` | ADR 0002, spec §4.3 |
| one tool per `hx-post` as the whole idea | three page tools, with named tools as an option | ADR 0001 |

Fix the poster's source and run the generator. Don't edit the generated fragment.

## 3. The demo

**Decided:** handrail's real code, driven by a scripted agent that is labelled as scripted, over the W3C WebMCP polyfill
(C §3.3 option 2).

| Requirement | C § | Who | File or task | State |
|---|---|---|---|---|
| The real extension, with publishing (spec Level 2) | 3.3 | Repo | `client/hx-handrail.js`, joined from `client/src/` | exists: the bridge (Level 1), publishing and named tools (Level 2) |
| A page and answers from handrail's own code | 1.4, 3.3 | Repo | `examples/issues/`, with seeded state | exists |
| Answers for the hub's responder | 1.4, 3.1 | Repo and VH | `examples/issues/recording/`: `demo.json`, a recorded real run under `-base /demo/handrail`, and `player.mjs`, a reference player; see below | in part: the recording and player exist, tested with no server; the hub's responder is VH |
| Polyfill copied into vibehyper, not from a CDN | 3.3 | VH | `@w3c/webmcp-polyfill` `dist/polyfill.js`; 0.2.2 is the version tested. Confirm its licence first | planned |
| Scripted agent in an external file | 3.3 | VH | calls `document.modelContext.getTools()` and `executeTool()` on the tools handrail registered | planned; `examples/issues/static/demo-agent.js` is one to start from |
| Honest label; hub demo rules | 1.4, 3.3 | VH | "scripted agent, real registration", and say the polyfill isn't browser support. External scripts only, no `hx-on`, whole-second polling, `/demo/…` routes | planned |
| Works without native WebMCP | 3.2 item 4 | Repo and VH | handrail tests for `document.modelContext` (spec §13.2); the polyfill supplies it | in part: the example's `/demo` does this; the hub's page is VH |

**What the polyfill test showed.** It loaded from a plain script tag under `script-src 'self'`, and it accepted the three
tool definitions ([live tests §10](research/notes/htmx-live-tests.md)). That was a local page in headless Edge with a
throwaway stand-in for handrail. Since then the example's `/demo` page has run the real client over the vendored
polyfill 0.2.2, under `script-src 'self'`, in its tests in Edge and Playwright's Chromium. It has **not** been tried on the hub, whose policy also allows one Cloudflare origin.

**Decided: the hub's answers are a recording** (C §1.4), not a JavaScript port. `npm run record` in `client/` runs the
demo in a browser on the Go server under `-base /demo/handrail`, approving and declining the delete, into
`examples/issues/recording/`. Tests play it with `player.mjs` and no server. Only the scripted run is in it. Reset is a
native form POST, unseen by a responder hooking only htmx and `fetch` [inf]. WebMCP confirms need a person (spec §13.1).

**To test in the vibehyper session:** reading `POST` arguments in a hub handler, untested end to end (C §3.1); that
handrail's check of the approved request and the hub's responder both work on `htmx:before:request` [inf]; and the shared
tool namespace, if two stages on one page register tools (C §3.2 item 5).

## 4. Level 2: handrail.vibehyper.media

### 4.1 What this repo supplies (C §2.2)

| # | Requirement | File or task | State |
|---|---|---|---|
| 1 | Annotated tags, each with a GitHub release | release step | exists: `v0.1.0`, an annotated tag with a GitHub release |
| 2 | Keep a Changelog; one dated heading per released version; breaking items start `**Breaking:**` | `CHANGELOG.md`. VH checks whether the parser accepts an "Unreleased" heading | exists; `0.1.0`, `0.1.1` and `0.1.2` are dated and tagged |
| 3 | A licence with a `<Name> License` line | `LICENSE`, first line `MIT License` | exists |
| 4 | README and docs in the strict Markdown subset, with stable headings | `README.md` (§4.2), `docs/htmx.md` | exists |
| 5 | Client files that can be copied; no inline script or `hx-on` in examples; `integrity` and `crossorigin` on CDN scripts | `client/hx-handrail.js`, `client/hx-handrail.min.js`, `examples/issues/`. Commit the built files, because vibehyper reads the repo at the tag [inf] | exists |
| 6 | Size budget and repeatable build (negotiable) | the client's build script; a budget only if a Weight section is wanted | in part: `client/build.mjs` writes both files with LF from LF sources, and `--check` fails if either is stale; run on Windows only so far, and CI's Linux `--check` is the first test across platforms; no budget |
| 7 | Tests that run offline (negotiable) | client and Go tests, run by `.github/workflows/ci.yml` | exists; npm downloads the test driver first |
| 8 | Spec with `**Spec version N**` and `(Level N)` headings | `spec/spec.md` | exists |
| 8 | Conformance fixtures | `spec/conformance/` | in part: cases for spec §20's MUST list, Levels 1 and 2, and a runner; the rest of §20 is planned. The client also has browser tests of its own |
| 9 | Example server: `-addr`, fixed seeds, ideally a byte-identical `-out DIR`; `-now`/`-utc` only if it tells time | `examples/issues/`. It shows no times, so the clock flags aren't needed [inf] | in part: `-addr` and the fixed seed exist, `-out` doesn't |
| 10 | Rules that can be quoted, one sentence each | `spec/spec.md`, `docs/htmx.md`, `README.md`; don't reword them casually later | planned |
| 11 | Agent surface: `llms.txt`, `.md` copies, Agent Skill | VH generates it. handrail's own skill comes after v0 (ADR 0001) | planned |
| 12 | Repo snapshot | nothing to do here; VH reads the public repo | planned |

The loader also needs these at the tag (C §2.1), and all of them exist: `go.mod` with a `go` directive, `client/package.json`
with a name and version (`0.1.2`), and `README.md`. `hx/` gives the Go API step something to read.

### 4.2 README headings

C §2.2 item 4 suggests these. Renaming one later breaks the tenant's build. All seven are in `README.md` at `v0.1.0`.

| Heading | Draws on | State |
|---|---|---|
| Why | the README introduction, ADR 0001 | exists |
| Quick start | `examples/issues/` | exists |
| Installing (load order, no `defer`) | spec §4.2, `docs/htmx.md` | exists: copy the file from the repo at the tag; not on npm |
| How it works | spec §5 to §9 | exists |
| Accessibility and human parity | spec §17 | exists |
| Security (what an agent may do, confirmation) | spec §10 and §16 | exists |
| Status | "0.1.2, experimental" | exists |

Images, raw HTML (except above the first heading), footnotes, indented code and setext headings make the generator fail.

### 4.3 Generator, measurer and recorder work (all VH, all planned)

| Requirement | C § | Task |
|---|---|---|
| Tenant config | 2.1 | `site-data/tenants/handrail/`, with `tenant.json`; the project must already be real, so listing comes first |
| Pin and source loader | 2.1 | add a `require` line for handrail, or a pin per tenant. The loader reads a Go module, so handrail's shape fits; check it against the first tag |
| Go API docs | 2.1 | pass `-module`, so the output names handrail and not hyperplot |
| Copied client files | 2.1 | make the byte-checked list per tenant (it blocks any second tenant today), and record the files in `site-data/vendor.json` (C §2.2 item 5) |
| Measurers | 2.1, 2.2 items 6, 7 | take the slug as input and write to handrail's folder; add a JavaScript measurer for client tests |
| Recorder clock list | 2.1 | make it per tenant, if the example takes `-utc` |
| CSP and external links | 2.1 | `script-src 'self'` alone, the other required directives, and every outside URL listed |
| Recorder requests | 3.2 item 1, 3.3 option 3 | send `POST` and the other methods, and match routes on the body. To show a server refusing an agent, routes must also match `HX-Handrail` [inf]; option 3 doesn't mention this |
| Agent steps | 3.2 item 2 | not captured by the recorder. Use the scripted agent again, or build transcripts (option 4, high cost) |
| Repeatable runs | 3.2 item 6 | seeded state, and a reset for each run |
| Skill references | 2.2 item 11 | accept more than Go API data |
| Output | 2.3 | `tenants/handrail/site/` and thumbnails, generated and committed |

**Tenant demo path.** Option 3 looks best [inf]. Option 5 (the server running in the page) suits a JavaScript handler.
handrail's example is in Go, so it would need a port or WebAssembly, which the tenant's rules don't allow. Options 6 and 7
(a live model, a real browser agent) aren't needed for launch, and the sites' policies allow no outside model calls (C §3.2 item 3).

## 5. Only the maintainer

- Confirm the listing. This plan suggests asking before the first tag too, because the tag triggers it.
- Done 2026-12-15: settled the names ADR 0002 still marked Proposed, as proposed (the file, the npm package,
  `htmx.handrail`, `ruleApproval` and `'approve'`), and chose 0.1.0 as the first version.
- Choose the symbol, accent and skin.
- Set up the tenant's Cloudflare Pages project, custom domain and DNS (C §2.1).
- Register any origin trial. It is needed only for the browser's real API, not the polyfill demo. How the token is used is unverified (C §3.2 item 4).
- Approve any npm publish. Neither level needs one.

## 6. Checklist, in order

1. [x] Repo: finish the review of the bridge on `build/bridge`; the maintainer reviews the pull request. (Merged as PR #1.)
2. [x] Repo: build publishing (spec Level 2), which the demo needs. (PR #2, and named tools in PR #3.)
3. [x] Repo and maintainer: decide how the example's answers reach the hub (§3), then add that to `examples/issues/`. (A recording.)
4. [x] Maintainer: settle the Proposed names. (2026-12-15.)
5. [x] Repo: rewrite `README.md` with the §4.2 headings, handle, htmx version and status; write the tagline and facts. Re-check RESEARCH.md §2.5 before any support claim.
   (README for 0.1.0; values and facts in `docs/listing.md`, from `v0.1.1`.)
6. [x] Maintainer: agree to the first tag. Repo: set versions, date `CHANGELOG.md`, tag and release. (`v0.1.0`, 2026-12-15.)
7. [x] Maintainer: confirm the listing, symbol, accent and skin. (Listed 2026-12-18.)
8. [x] VH: convert the "coming soon" entry, copy in the tagged client and the polyfill, and build the demo and the plate.
   (Reported in ironystock/vibehyper#1; the client, demo and polyfill files served equal the tag's, checked 2026-12-21.)
9. [x] Repo: add the badge snippet to `README.md`.
10. [x] VH and maintainer: the docs site, https://handrail.vibehyper.media/, at `v0.1.1`.
11. [ ] VH, later: a frozen poster for the hub tile and a Featured fragment, from the real demo (vibehyper#1).
12. [ ] Maintainer, later: an origin trial, if wanted.
