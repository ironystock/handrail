# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). 0.1.0 is the first release.

## [Unreleased]

### Added

- 76 conformance cases (spec §20), so there are 101: what a control is and which are listed (§5.1, §5.2); labels, rows,
  sections and descriptions (§5.3, §5.4, §5.6); naming a control (§6); `busy` (§10.5); and the header on every method
  (§12). Each was also run against a copy of the client with its rule broken, and failed.
  `spec/conformance/CHECKED.md` says what was broken.
- 223 more conformance cases, so there are 324 in 59 files: refs across swaps (§5.5); the page tools, their input and
  their results (§4.5, §7, §11); each verb and its refusals (§8); when a step is done, how each outcome shows, late
  requests, timeouts and navigation (§9); hidden and secret marks (§10.1, §10.2); asking a person, holds, native actions
  and the backstop (§10.3); `allow` and `'approve'` (§10.4); the order of checks (§4.6, §10.5); and publishing and named
  tools against the stand-in `document.modelContext` (§13, §14). They use the format as it was. Each was also run
  against a copy of the client with its rule broken, and failed; the pages in `spec/conformance/checked/` say what was
  broken, and what no copy reached.
- The format `handrail-conformance/1` grew, by addition only: a call that must reject, the registered tools,
  `unpublish`, registrations that stay pending, listeners that cancel or change an htmx event, allow rules that decide by
  request, wait, throw or never settle, generated input, `$lacks`, and the requirements `slow` and
  `navigation-source`. `FORMAT.md` says how it may grow, and `FUNCTIONS.md` is new.

### Changed

- The spec says four things the client already did, as the maintainer decided: a control with `aria-hidden="true"` on
  itself isn't listed (§5.2); an htmx element is an action only if a click on it triggers it, so not with
  `click from:#other` (§5.1); a ref given as a `label` is `not-found`, also for `expect` with `absent` (§5.5); and
  `absent` with a `value` is a `bad-call` (§8.7).
- The spec says three more things that the new cases rest on: `tools` lists the three page tools first, in the order
  of §7, then the named tools (§4.5); a `publish` that answered `{ supported: false }` answers the same way again
  (§13.1); and pressing a submit button whose form the browser would submit into another tab or a frame fails as
  `needs-person`, as `submit` does (§8.1).
- `FORMAT.md` says that a route's body may load the runner's scripts, to be a second page of a case.
- The conformance runner checks every step, tag and action when it loads a case, and has `--skip-slow`.

### Fixed

- The conformance runner no longer hangs when the browser is missing or a page is stuck in a navigation. Both are errors.

### Removed

- 32 client tests that a case now covers whole, in `act-order`, `act-results`, `describe`, `kinds`, `labels`,
  `resolve` and `visible`.
- 81 more client tests that a case now covers whole, each checked by a review against its case, in `act-allow`,
  `act-confirm`, `act-entries`, `act-fields`, `act-hold`, `act-limits`, `act-native`, `act-navigation`, `act-order`,
  `act-outcomes`, `act-results`, `act-verbs`, `act-waiting`, `api`, `guard-native`, `marks`, `publish`,
  `publish-calls`, `refs` and `secrets`.

## [0.1.2] - 2026-12-21

### Added

- `spec/conformance/`, the first conformance fixtures (spec §20): cases in the format `handrail-conformance/1` for
  Levels 1 and 2, one for each rule on §20's MUST list, and more for the same sections. A case is data: a page, the
  server's answers, steps that use only the public API and a person's input, and what each must give. Page behaviour
  comes from shared scripts in `spec/conformance/scripts/`, among them a stand-in `document.modelContext`. A runner
  in `spec/conformance/runner/`, on Node 22 and `playwright-core`, takes the path of any client file and of htmx, and
  reports a case it can't meet as skipped. Each MUST case was also run against a copy of the client with that rule
  broken, and failed.
- `npm test` in `client/` runs every case, one test each, from `client/test/conformance-*.test.mjs`.
- `client/package.json` names the htmx it needs as an optional peer dependency, `htmx.org` `>=4.0.2 <5`, the range spec
  §4.2 gives. The package is still private and not on npm.
- The README has the vibehyper badge.

### Changed

- The README says handrail is listed on [vibehyper.media](https://vibehyper.media/handrail/) as project No. 002.
- Spec §20 describes the fixtures that exist, and says that a bound on work, such as how many refs a client keeps, is
  a client test, not a fixture.
- The client's publishing tests load the stand-in `document.modelContext` from `spec/conformance/scripts/`, so there
  is one copy.

### Removed

- Client tests that a case now covers whole: in `act-causes`, the back/forward cache, `close` and `toggle` on a
  removed element, the WebMCP call winning, settings that aren't finite, and pressing keeping the focus; the delayed
  validation in `act-fields`; the server's own result in `act-results`; `limit` in `api`; a `pageshow` that isn't
  persisted in `act-navigation`; and refs on 2,000 rows in `refs`. The bounds on refs kept and on comparisons stay.

## [0.1.1] - 2026-12-16

### Added

- `examples/issues` takes `-base`, such as `-base /demo/handrail`: every page, fragment, asset and `/demo/reset` is
  served under that path, and every URL the server writes starts with it. The page gives `app.js` and `demo-agent.js`
  the base in `<html data-base>`. Without `-base` nothing changes. `-test-reset`'s `/test/reset` stays at the root.
- `examples/issues/recording/demo.json`, a recording of the demo run on the real server under `-base /demo/handrail`,
  once with the person approving the delete and once declining it, with Reset before and after, for a site that
  answers the demo with no server. It is a list of states, each with the answers to its reads and the writes that
  lead on, so it doesn't depend on how often the page polls. `npm run record` in `client/` makes it again, byte for
  byte, and `npm run record:check` only compares. Its format, `handrail-demo/1`, is described in the README beside
  it, with `player.mjs`, a reference player.
- Client tests: one records the demo again and fails if `demo.json` differs. One replays both runs, and a second run
  after Reset, with no server on a made-up https origin, and fails on any request the recording can't answer, any
  write out of order, or any request outside the base.

## [0.1.0] - 2026-12-15

### Added

- `client/hx-handrail.js`, an htmx 4 extension for Level 1 of `spec/spec.md`, with browser tests. `htmx.handrail` has
  `snapshot`, `query`, `act`, `call`, `tools` and `use`. It covers the marks `hx-handrail:confirm`, `hx-handrail:hidden`
  and `hx-handrail:secret`, waiting for htmx requests, holding a request while a person decides, an `allow` rule, the
  `HX-Handrail` request header and the `htmx:handrail:*` events.
- `client/hx-handrail.min.js`, the same script minified by esbuild, a dev dependency, with the same banner. Load
  either file; the build checks both, and the tests can run against either.
- `htmx.handrail.publish`, which registers the three page tools with WebMCP through `document.modelContext`
  (`spec/spec.md` §13), all or none, with the hints of §13.3. It requires an `allow` rule; a call through WebMCP must
  pass both that rule and the page's, and `'approve'` answers no confirm for it. Without `document.modelContext` it
  resolves `{ supported: false }`. Tested against a stand-in, and in Edge 158 and Chromium 160 with a WebMCP flag,
  which is not browser support.
- Named tools (`spec/spec.md` §14): `hx-handrail:tool` and `hx-handrail:description` on a form or an htmx element give
  a tool with its own input schema, worked out from the live page. `tools` and `call` include them, and `publish`
  registers them, keeping them in step with the page after each htmx response. A call runs as an `act`, so every rule
  applies, and `allow` is told the tool's name.
- `spec/spec.md`, the specification, a working draft.
- `hx`, a Go package for the server contract in `spec/spec.md` §15: `ClaimsAgent` reads `HX-Handrail`, `SetResult`
  writes `HX-Handrail-Result`, `RefuseAgent` and `Refuse` answer 403 without changing the page, and `AddVary` adds
  `Vary: HX-Handrail`. Standard library only, Go 1.24 or later.
- `examples/issues`, an issue tracker with made-up data, its own confirm dialog, and an action the server refuses to
  agents. The dialog shows the new value when an agent wants to set a marked field that sends nothing.
- In `examples/issues`: the named tools `create_issue` (the New issue form) and `close_issue` (each open issue's Close
  button), and `publish` where the page has `document.modelContext`, with a rule that refuses an ownership transfer and
  any delete that wouldn't ask a person. A demo page, `/demo`, loads the W3C WebMCP polyfill 0.2.2 (vendored, Apache-2.0)
  and runs a scripted agent, labelled as a fixed script and not a model, that calls the tools handrail registered when a
  person presses Run: the person approves or declines its delete in the real dialog, and the rule refuses its transfer.
  It can be reset to the seed data. The polyfill is not browser support.
- `docs/htmx.md`, a guide for page authors.
- The MIT licence.

### Security

Fixes from a fourth review of WebMCP publishing and named tools, made before this release:

- A queued call of a named tool works out its tool, row and steps when it starts, and each value it sets must still
  belong to the tool's form. `busy` and `aborted` come before the tool is looked up.
- `publish` waits for the named tools' registration, and a publish that fails or throws leaves nothing registered, so a
  later one works. Each rule of a WebMCP call gets its own options.
- Only plain objects count as a call's input.
- A named tool's input has the limits of `act`, a list with holes is `bad-call`, and a checkbox group no longer trips
  the limit on steps.
- `handrail_snapshot` checks its input as §7.1 says, and a `signal` that throws is `bad-call`.
- What a `js:` action or an `hx-ws:send` form adds with `hx-vals` is shown to the person and to `allow`.
- A link that swaps or targets something doesn't count as only opening a page, so a form's mark covers it.
- A tool in `<math>` or SVG no longer breaks `publish` or `tools`.
- A named tool's hints come from every request it can make: a submitter's own, `hx-config`, ancestors and `from:`
  listeners.
- A tool in a secret region or of a secret form isn't published, and no warning names it.
- A required hidden or secret field, named or not, stops a tool without a warning. A hidden radio button doesn't stop
  its group. Options under a hidden `<optgroup>` are left out, and an option once secret stays secret.
- Checkboxes that share a name and a value aren't published as a tool.
- A disabled option no longer makes an enabled option's value ambiguous.
- An inert required field stops a tool, a tool that htmx hasn't initialized isn't published, a choice with nothing to
  choose is left out, and `min` and `max` count only when they are numbers. Unlabelled groups get no `"null"` description.
- Documented: a page script that changes a tool without htmx leaves its registration stale until the next htmx response,
  and a form that polls itself can send an agent's value before a delayed question opens.

[Unreleased]: https://github.com/ironystock/handrail/compare/v0.1.2...HEAD
[0.1.2]: https://github.com/ironystock/handrail/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/ironystock/handrail/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/ironystock/handrail/releases/tag/v0.1.0
