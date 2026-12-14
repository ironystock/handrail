# Raw research notes (2026-12-13)

These are the working notes from the research passes behind [`../../RESEARCH.md`](../../RESEARCH.md) and
[`../../VIBEHYPER-CONTRACT.md`](../../VIBEHYPER-CONTRACT.md), all written on 2026-12-13. They hold more detail
than the digests, but they are a snapshot: **where a note and RESEARCH.md (or the contract) differ, the digest
wins.** The digests were fact-checked afterwards; the notes were not brought up to date with those
corrections. They were edited only for portability and privacy when this repo went public (machine-local paths
replaced with pinned public URLs, the maintainer's name replaced, two `main` links pinned).

| File | What it is |
|---|---|
| `uisdk-docs.md` | Vercel's UI SDK from its docs, README, npm and launch posts (identity, dates, positioning, the agent docs). |
| `uisdk-source.md` | UI SDK's source at `123792385d262fed6243714fc47d47025ed40097`: the agent bridge, registry, marks, benchmark harness, and what an htmx equivalent would need. |
| `webmcp.md` | The WebMCP spec at `1fb314bc5a3c1acdacc9ee43791354432b897941`, Chrome's change log, browser support, polyfills, and other ways to make a page agent-operable. |
| `htmx-prior.md` | The htmx 4.0.2 extension API read from source, hyperplot as a repo model, and prior art (htmx essays, other frameworks). |
| `contract.md` | The first draft of the vibehyper contract, read from the vibehyper repo at `3cd83eb7f575e1f869ddd60f07e8328cf8f02880`. |
| `factcheck-review.md` | The fact-check of the first drafts of HANDOFF.md, RESEARCH.md and VIBEHYPER-CONTRACT.md; its fixes are already applied there. |
| `htmx-live-tests.md` | Browser tests of the spec's htmx and WebMCP assumptions (Edge 158, htmx 4.0.2): what held, what was refuted, and the gaps found. Later than the digests, and run rather than read, so here the note wins. |

Known differences and caveats:

- `contract.md` uses **`navigator.modelContext`** wording (its §3 support notes). That is outdated: the spec and Chrome use `document.modelContext`, and Chrome removed `navigator.modelContext` in 152
  (RESEARCH.md §2.1).
- `contract.md`'s Level 2 and replay findings were tightened in the contract (e.g. the apidoc `-module` gap and
  how POST bodies reach a hub responder); use VIBEHYPER-CONTRACT.md.
- Line refs to vibehyper files are relative to the **private** repo https://github.com/ironystock/vibehyper at
  `3cd83eb7f575e1f869ddd60f07e8328cf8f02880`; they open only with access as `ironystock`. A bare `CLAUDE.md`,
  `SPEC`, `TEMPLATE` or `PLAN` in `contract.md` means vibehyper's file of that name, not this repo's.
- htmx refs (`htmx.js:<line>`) are to the 4.0.2 dist, identical to
  https://github.com/bigskysoftware/htmx/blob/b3ad39a947fe6ee48dd5e9958959e24964dac430/dist/htmx.js .
- hyperplot refs are at v0.13.0 (`cfb822630d8ef7f02070e9ababb6070ad1f8c978`) or at `ba2d323` (two README
  commits later); both are public on https://github.com/ironystock/hyperplot . The notes were written against a
  local checkout of hyperplot; any mention of that checkout means hyperplot's GitHub repo at
  those commits.
- The notes mention clones and scratch files in a session scratch directory on the machine where they were
  written. Those are not included in this repo; the pinned GitHub commits above are the
  equivalent.
