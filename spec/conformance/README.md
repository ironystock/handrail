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
| [`cases/`](cases) | the cases, one JSON file per area; each case names the sections it checks |
| [`scripts/`](scripts) | the page's side, served to every case page: `harness.js`, `wiring.js`, `model-context.js` |
| [`runner/`](runner) | a runner in Node 22 or later with `playwright-core`: `cli.mjs`, and `node-test.mjs` for a test suite |

## Fixtures are data

A case never holds code for the runner or the page to evaluate. Every piece of page behaviour comes from the shared
scripts in [`scripts/`](scripts), loaded by name and configured by JSON in their tag's `data-setup`:

- `harness.js`, on every page, after htmx and before the client: it records the client's `htmx:handrail:*` events, gives the
  case the allow rules and confirm handlers it names (FORMAT.md, "Functions"), carries out page actions, and is how the
  runner reaches the page.
- `wiring.js`: listeners that a page script would add, such as "on a click of `#go`, wait 30 ms, then trigger `boom`
  on `#d`". Its vocabulary is the page actions in FORMAT.md.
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
- Case files can be named after the options; without any, every file in `cases/` runs.
- `playwright-core` is looked up from the current directory, then from the htmx file's.

It prints one line per case and a count, and exits with 1 if any case failed.

In a test suite, `runner/node-test.mjs` registers one `node:test` test per case. handrail's client does this in
`client/test/conformance-*.test.mjs`, one file per case file, so `npm test` in `client/` runs every case. There
`HANDRAIL_FILE=min` tests `hx-handrail.min.js`, and `HANDRAIL_BROWSER` picks the browser, as for the client's own tests.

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

Any other requirement is unmet. Anything else the runner doesn't know, such as an unknown member or step, is an error
in the case file, so that a typo fails instead of passing.

## Performance bounds are client tests

A bound on work, such as how many refs a client keeps or how many times it compares document positions, isn't
visible through the public API, and another implementation may meet the same rule another way. The cases check only
what the API shows: that refs stay valid on a page of 2,000 rows, and that each of 1,000 cards gets its own section.
handrail's bounds stay in its own tests: `client/test/refs.test.mjs` ("refs that nothing on the page matches are
forgotten") and `client/test/labels.test.mjs` ("on a page of 1,000 cards…").

## How the cases were checked

On 2026-12-17 every case passed against `client/hx-handrail.js` and `hx-handrail.min.js` (0.1.1), in Edge
158.0.4370.61 and in Playwright's Chromium headless shell 160.0.8195.19. A passing case proves nothing about itself, so
each case for a MUST of §20 was also run against a copy of the client with that one rule broken, and failed at the
expectation meant to catch it. The copies were made outside the repo and aren't kept. The change in each, in
`hx-handrail.js`:

| Case (file) | Rule broken |
|---|---|
| back/forward cache drops a waiting late request (`waiting`) | `startAfresh` no longer drops held requests |
| validation that fails after a delay (`waiting`) | `invalid` events after the dispatch are no longer recorded |
| the owner noted when the request is configured (`waiting`) | `link.owner` reads `ctx.sourceElement` live |
| close and toggle on a removed element (`waiting`) | the late-event listener goes on `window`, not the element |
| WebMCP's settings win, two open windows (`webmcp`) | `openWindow` takes the newest link |
| WebMCP's settings win, two recent steps (`webmcp`) | rule 5 takes the newest step |
| a result that isn't ASCII (`results`) | the printable-ASCII test is gone |
| `Infinity` (`config`) | `configured` no longer tests `Number.isFinite` |
| `NaN` (`config`) | `configured` takes any number not `<= 0` |
| pressing keeps the focus (`waiting`) | `press` calls `focus()` before `click()` |
| refs on 2,000 rows; a label changed 10,000 times (`registry`) | refs are forgotten whether or not they match a control |
| sections on 1,000 cards (`registry`) | the heading search starts one heading too early |

With `Infinity`, only `limit` showed the break: the client caps timers at 2^31 - 1 ms, so a `timeout` of `Infinity`
behaves as no timeout, and telling that from the default would take a request held for more than 30 seconds.
