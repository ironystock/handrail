# handrail conformance fixtures

Cases that check a client against [the spec](../spec.md), whoever wrote the client. Each case is data: a page, the
server's answers, an ordered list of steps, and what each step must give. A runner serves the page, drives a real
browser, and reports each case as passed, failed or skipped. This is §20 of the spec.

Format: **`handrail-conformance/1`**, described in [FORMAT.md](FORMAT.md). The cases cover Levels 1 and 2 (§3.1): the
client and publishing to WebMCP. Level 3, the server contract, has no cases yet.

## What is here

| Path | What it is |
|---|---|
| [`FORMAT.md`](FORMAT.md) | the case format: schema, routes, steps, matching |
| [`FUNCTIONS.md`](FUNCTIONS.md) | the rest of the format: tags, allow rules, confirm handlers, page actions, the stand-in |
| [`CHECKED.md`](CHECKED.md) | how each case was shown to fail when its rule is broken |
| [`checked/`](checked) | the rest of CHECKED.md, one page per group of case files |
| [`cases/`](cases) | the cases, 324 in 59 JSON files, one or more per area; each case names the sections it checks |
| [`scripts/`](scripts) | the page's side, served to the case pages: `functions.js`, `actions.js`, `harness.js`, `wiring.js`, `model-context.js` |
| [`runner/`](runner) | a runner in Node 22 or later with `playwright-core`: `cli.mjs`, and `node-test.mjs` for a test suite |

## Fixtures are data

A case never holds code for the runner or the page to evaluate. Every piece of page behaviour comes from the shared
scripts in [`scripts/`](scripts), loaded by name and configured by JSON in their tag's `data-setup`:

- `functions.js`, `actions.js` and `harness.js`, on every page, after htmx and before the client. The first gives the case
  the allow rules and confirm handlers it names, and the second carries out page actions (both in FUNCTIONS.md). The third
  records the client's `htmx:handrail:*` events, and is how the runner reaches the page.
- `wiring.js`: listeners that a page script would add, such as "on a click of `#go`, wait 30 ms, then trigger `boom`
  on `#d`". Its vocabulary is the page actions in FUNCTIONS.md.
- `model-context.js`: a stand-in for WebMCP's `document.modelContext`, loaded before htmx. It is not a browser's, and
  passing with it says nothing about what a browser supports. The client's own tests load the same file.

Pages are served under the CSP `script-src 'self'`, with only external scripts, as the spec requires of the client
(§4.2). A case fails if, by its end, the page broke that policy, threw, or logged an error, unless the case's
`tolerate` pattern matches the problem. Problems that the runner's own scripts report, which start with
`conformance:` or `server:`, are never tolerated.

## Running it

The runner takes the path of the client under test and of htmx, so it runs any implementation:

```sh
node spec/conformance/runner/cli.mjs --client client/hx-handrail.js --htmx client/node_modules/htmx.org/dist/htmx.js
```

- `--channel` is a Playwright channel: `msedge` (the default), `chrome`, or `chromium` for the browser that
  `npx playwright-core install chromium` installs.
- `--level` is the highest level the client claims (default `2`). A case that requires a higher one is skipped.
- `--skip-slow` skips the cases that have to wait for seconds.
- Case files can be named after the options; without any, every file in `cases/` runs.
- `playwright-core` is looked up from the current directory, then from the htmx file's.

It prints one line per case and a count, and exits with 1 if any case failed.

In a test suite, `runner/node-test.mjs` registers one `node:test` test per case. handrail's client does this in
`client/test/conformance-*.test.mjs`, each naming one or more case files, so `npm test` in `client/` runs every case.
There `HANDRAIL_FILE=min` tests `hx-handrail.min.js`, and `HANDRAIL_BROWSER` picks the browser, as for the client's own
tests.

```js
import { chromium } from 'playwright-core';
import { registerCases } from '../../spec/conformance/runner/node-test.mjs';
registerCases({ files: [caseFileUrl], chromium, client: clientPath, htmx: htmxPath, channel: 'msedge', level: 2 });
```

## Skipped is not passed

Each case lists what it `requires`. A runner reports a case it can't meet as SKIPPED, with the reason, and never
counts it as passed. This runner knows:

| Requirement | Meaning | Met when |
|---|---|---|
| `level-1` | the case checks Level 1 | always |
| `level-2` | the case checks Level 2, through the stand-in | `--level 2` |
| `trusted-input` | a `person` step needs input that the browser marks as trusted | always, through Playwright |
| `latin1-headers` | a route sends header bytes above 0x7F (FORMAT.md, "Header bytes") | always |
| `slow` | the case has to wait for seconds, such as for a poll | unless `--skip-slow` |
| `navigation-source` | the browser says which element started a navigation (`NavigateEvent.sourceElement`) | the browser has it |

Any other requirement is unmet. Anything else the runner doesn't know, such as an unknown member or step, is an error
in the case file, so that a typo fails instead of passing.

## Performance bounds are client tests

A bound on work, such as how many refs a client keeps or how many times it compares document positions, isn't
visible through the public API, and another implementation may meet the same rule another way. The cases check only
what the API shows: that refs stay valid on a page of 2,000 rows, and that each of 1,000 cards gets its own section.
handrail's bounds stay in its own tests: `client/test/refs.test.mjs` ("refs that nothing on the page matches are
forgotten") and `client/test/labels.test.mjs` ("on a page of 1,000 cards…").

## How the cases were checked

Each case was also run against a copy of the client with the rule it checks broken, and failed. What was broken for
each, and in which browsers the cases passed, is in [CHECKED.md](CHECKED.md) and the pages in [`checked/`](checked).
