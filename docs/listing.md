# Listing handrail on vibehyper.media

**Listed.** handrail is project No. 002, added 2026-12-18 from `v0.1.1`: https://vibehyper.media/handrail/. The register uses the
tagline and the seven facts below; its `lang` is `JS + Go`, not the value proposed here. The rest of this page is as
written before the listing. At `v0.1.2` the values still hold, except that fact 4 becomes "Experimental 0.1.2".

**2026-12-16.** These values are drawn from the tag `v0.1.1` (on `368ff3b`). Whatever tag is listed, re-check every
value and every source below against that tag first. This repo never edits vibehyper: a vibehyper session, held with
the maintainer, enters them. The rules for each field are in [`VIBEHYPER-CONTRACT.md`](../VIBEHYPER-CONTRACT.md) §1.1
and §1.2, and what is done and what waits is in [`VIBEHYPER-PLAN.md`](../VIBEHYPER-PLAN.md) §1.

Text marked [inf] is inference. Nothing here has been checked against vibehyper's own files: the contract describes
vibehyper at `3cd83eb`, and the session checks first.

## Values this repo supplies

These are the register fields whose "Who" is Repo in the contract's §1.1 table. Each value is plain text: printable
ASCII, plus the middle dot (`·`), which is all the badge's font table allows. The contract states that rule for
`name`; the others keep to it too.

```json
{
  "name": "handrail",
  "tagline": "An agent-first extension for htmx 4: lets agents read and drive the same page a person uses.",
  "lang": "JavaScript, Go",
  "language": "JavaScript and Go",
  "htmxVersion": "4.0.2",
  "status": "experimental · 0.x",
  "license": "MIT",
  "maintainers": ["ironystock"],
  "repo": "https://github.com/ironystock/handrail",
  "facts": [
    "A page bridge for htmx 4: agents list, search and act on the controls a person can see and use",
    "Asks a person to approve what the page marks; an agent gets no action that a person lacks",
    "Publishes its tools to WebMCP; run only on a stand-in, flagged builds and the W3C polyfill, not browser support",
    "Experimental 0.1.1; the spec is a working draft; MIT; nothing on npm",
    "Every htmx request an agent causes carries HX-Handrail: agent, a claim the server can refuse, never authentication",
    "One plain script, loaded after htmx 4: no build step, no dependencies, runs under script-src 'self'",
    "Go helpers for servers (package hx, standard library only) and an example issue tracker with made-up data"
  ]
}
```

| Field | Source at `v0.1.1` | Note |
|---|---|---|
| `name` | `README.md:1`; [ADR 0002](adr/0002-names.md) | all printable ASCII |
| `tagline` | `README.md:3`, the README's first line | 92 characters; the limit is 120 |
| `lang`, `language` | the client is JavaScript (`client/`), the server helpers and the example are Go (`go.mod`, `hx/`, `examples/issues/`) | [inf], see below |
| `htmxVersion` | `README.md:7` and `:48`; `client/package.json` has `htmx.org` 4.0.2 as a dev dependency | |
| `status` | `README.md:87`, "0.1.1, experimental" | the form is the session's choice, see below |
| `license` | `LICENSE:1`, "MIT License"; `README.md:7` | |
| `maintainers` | `README.md:7`, "maintained by `ironystock`" | a real handle |
| `repo` | the public repo | https, public since 2026-12-13 |

**`lang` and `language`.** The contract says both are required and that `lang` is at most 16 characters. What each
field means, and how they differ, is not known here: vibehyper's `roster.mjs` and the sheet decide that, and hyperplot's
own values for them aren't in this repo. The plan's §1.1 proposes JavaScript and Go. So, as a proposal [inf]: `lang` is
`JavaScript, Go` (14 characters; `JavaScript and Go` is 17, one too many), and `language` is `JavaScript and Go`. If
one field turns out to name a single language, `JavaScript` fits there, because the extension itself is the browser
script in `client/`. The hub counts languages across projects ("L languages", raw notes §1.1, citing vibehyper's
`tools/site/hub.mjs:21-24`), so the session should check which field that count reads before entering a two-language
value [inf].

**`status`.** Proposed: `experimental · 0.x`, the form of the contract's example, which stays true for any 0.x tag. The
README's own form is `0.1.1, experimental`; it names the release, but has to change at each one. The fourth fact names
the version either way.

### Facts, in order

The sheet shows only the first 4 facts. That comes from the raw notes ([`research/notes/contract.md`](../research/notes/contract.md)
§1.1, citing vibehyper's `tools/site/sheets.mjs:15-16` at `3cd83eb`, a [DOC] rule); the session re-checks it. So the
first four are what handrail is, what keeps a person in charge, how far WebMCP has been tested, and how ready it is.
Each one is a single claim, true at `v0.1.1`. Nothing unbuilt is in them. Line numbers are in `README.md` at the tag
(`git show v0.1.1:README.md`).

| # | Fact | Where to check it at `v0.1.1` |
|---|---|---|
| 1 | A page bridge for htmx 4: agents list, search and act on the controls a person can see and use | README "How it works", lines 58-61; "Status", line 90 |
| 2 | Asks a person to approve what the page marks; an agent gets no action that a person lacks | README "Status", lines 90-91; "Accessibility and human parity", line 70 |
| 3 | Publishes its tools to WebMCP; run only on a stand-in, flagged builds and the W3C polyfill, not browser support | README "How it works", lines 63-64; "Status", lines 92-94; `client/README.md`, "Publishing to WebMCP" and "Build and test" |
| 4 | Experimental 0.1.1; the spec is a working draft; MIT; nothing on npm | README lines 7, 87-88 and 96; `LICENSE:1` |
| 5 | Every htmx request an agent causes carries HX-Handrail: agent, a claim the server can refuse, never authentication | README "How it works", line 62; "Security", line 82 |
| 6 | One plain script, loaded after htmx 4: no build step, no dependencies, runs under script-src 'self' | README "Installing", lines 39-40 and 48-52; "one plain script" is `client/README.md:3` |
| 7 | Go helpers for servers (package hx, standard library only) and an example issue tracker with made-up data | README "Installing", line 54; "Status", lines 90-91; "What's here", line 105 |

Notes on what the facts don't say:

- **WebMCP.** Fact 3 says how publishing was tested and nothing more. Which browsers have WebMCP is in
  [`RESEARCH.md`](../RESEARCH.md) §2.5, dated 2026-12-13; no fact claims support anywhere.
- **Fact 2** follows the README's "Status" wording. The README's "Security" section adds the exceptions: without a
  confirm handler agents are refused a marked control, and a page may opt in to let its own rule approve for its own
  agents, never through WebMCP (lines 77-79).
- **Left out:** conformance fixtures (only the cases for its MUST list exist, `spec/spec.md` §20), browser version
  numbers (they are in `client/README.md`, not the README), the size of the minified file, and any count of stars or
  downloads, which the hub never shows.
- No length limit for a fact is known here; each is under 115 characters.

## Fields the maintainer or vibehyper sets

This repo supplies no value for these. "Plan" is what [`VIBEHYPER-PLAN.md`](../VIBEHYPER-PLAN.md) §1.2 already
proposes; where it proposes nothing, nothing is proposed here.

| Field | Who decides | Plan's proposal |
|---|---|---|
| `symbol` | the maintainer; VH enters it | none fixed: keep `Hr`, the example's, or choose another. It must be unique |
| `accent` | the maintainer (brand); VH enters it | none fixed: keep the example's green or choose another. It must equal `--skin-accent` in the skin file, if that exists |
| `slug` | VH | no value stated; the plan says to convert the existing entry, because slug and symbol must be unique |
| `no` | VH | `"002"`, after checking that the generator's `next-no` is still 002 |
| `kind` | VH | `extension` |
| `class` | VH | `extensions` |
| `crossFiled` | VH | none |
| `accessioned` | VH | the listing day |
| `plate` | VH | `/handrail/`, never under `/examples/` |
| `poster` | VH (the contract: "Repo supplies, VH enters"; see below) | none; it must come from the demo's real output, and the example's poster can't be reused |
| `mark` | the contract: "Repo supplies, VH enters"; the plan: this repo hosts the art, VH copies it. Who draws it is open [inf] | none; no mark art (no SVG) is in this repo |
| `skinNotes` | the contract: "Repo supplies, VH enters". The maintainer chooses the skin (plan §5), so they likely shape these [inf] | none |
| `note` | the contract: "Repo supplies, VH enters" | none |

The contract's §1.1 table also has `placeholder: false` and no `ex` for a real project; VH sets both. It groups
`poster`, `mark`, `facts`, `skinNotes` and `note` as "Repo supplies, VH enters". Of those, this repo supplies only the
facts today: a poster comes from the demo on the hub, and no mark or skin notes have been made.

## After listing

The badge in [`README.md`](../README.md) was this repo's last Level 1 step (contract §1.2). It sits above the title
because vibehyper's docs generator accepts an image only before the first heading.
