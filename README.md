[![handrail on vibehyper](https://vibehyper.media/badge/handrail.svg)](https://handrail.vibehyper.media/)

# handrail

An agent-first extension for htmx 4: lets agents read and drive the same page a person uses.

handrail is the hypermedia take on Vercel's [UI SDK](https://github.com/vercel-labs/ui) for
[htmx 4](https://four.htmx.org), aware of [WebMCP](https://github.com/webmachinelearning/webmcp). Status: 0.1.2,
experimental. MIT licensed, maintained by `ironystock`, for htmx 4.0.2.

## Why

UI SDK describes itself as "A library of behaviors for agents to build and drive the next generation of user
interfaces." Its agent bridge works through its own components; by its own docs, a plain `<button>`, `<input>`
or `<a href>` is not visible to it ([RESEARCH.md §1.6](RESEARCH.md)). An htmx page is made largely of those.
handrail brings that idea to htmx pages as a page bridge, with optional named tools and a server
contract ([ADR 0001](docs/adr/0001-concept.md)). It is listed on [vibehyper.media](https://vibehyper.media/handrail/) as project
No. 002, beside [hyperplot](https://github.com/ironystock/hyperplot).

## Quick start

From the root of the repo, with Go 1.24 or later:

```sh
go run ./examples/issues
```

Open `http://127.0.0.1:4930`, an issue tracker with made-up data, and be the agent in the browser's console:

```js
await htmx.handrail.act({ steps: [
  { do: 'press', label: 'Delete', row: 'Example: sign-in page shows a blank error' }
] })
```

The page asks you to approve it. At `/demo` a scripted agent, labelled as a fixed script and not a model, calls the
page's tools through the W3C WebMCP polyfill. [`docs/htmx.md`](docs/htmx.md#try-the-example) says more.

## Installing

handrail isn't on npm. Copy `client/hx-handrail.js`, or `client/hx-handrail.min.js`, the same script minified, from the
repo at the release tag, and serve it from your own origin.

```html
<script src="/js/htmx.min.js"></script>
<script src="/js/hx-handrail.js"></script>
<script src="/js/app.js"></script>
```

- Load htmx 4.0.2 or a later 4.x first, then handrail, then your own script.
- Don't `defer` htmx or handrail.
- Load handrail before any other htmx extension.
- If your page sets `extensions` in `htmx-config`, the list must include `handrail`.
- It runs under `script-src 'self'`, with no build step and no dependencies.

The Go helpers are the package `github.com/ironystock/handrail/hx`, standard library only.

## How it works

- `htmx.handrail.snapshot()` and `query()` list the controls a person can see and use, by the labels that assistive
  technology reads, with their rows and sections.
- `act({ steps })` presses, sets, opens, closes, follows and submits them in order, checks them with `expect`, and
  waits for htmx after each step.
- Every htmx request an agent causes carries `HX-Handrail: agent`, which the server can log, limit or refuse.
- `publish({ allow })` registers the three page tools with WebMCP through `document.modelContext`, where a browser has
  it. `hx-handrail:tool` gives one form or button a named tool with its own input schema.

The rules are in [the spec](spec/spec.md), and the guide for page authors is [`docs/htmx.md`](docs/htmx.md).

## Accessibility and human parity

- An agent gets no action that a person doesn't have. Every verb goes through an element a person can use.
- Labels come from the same attributes that assistive technology reads, so fixing one fixes both. Passing handrail's
  checks isn't evidence of accessibility.
- handrail doesn't move focus when it sets or presses something.

## Security

- A control marked `hx-handrail:confirm` needs a person's approval, which the page's own confirm handler asks for.
  Without a handler, agents are refused it. A page may opt in to let its own rule approve for its own agents, never for
  one that comes through WebMCP.
- `hx-handrail:hidden` keeps content from agents, and `hx-handrail:secret` keeps values from them.
- An `allow` rule decides what agents may do. Nothing reaches WebMCP until the page calls `publish` with one.
- `HX-Handrail: agent` is a claim, never authentication. The server must authorize every request.
- A mark isn't a wall around an action: [what approvals don't cover](docs/htmx.md#what-approvals-dont-cover).

## Status

**0.1.2, experimental.** It is tagged `v0.1.2` on 2026-12-21. The first release was `v0.1.0`, on 2026-12-15. Nothing
is on npm.

- **Built:** a client that lists and searches a page's controls and acts on them, waits for htmx, and asks a person to
  approve what the page marks. Go helpers for servers, and an example page.
- **Built:** publishing the tools to a browser's agent through WebMCP, and named tools. They have run only against a
  stand-in, in browsers with a WebMCP flag switched on, and over the W3C WebMCP polyfill in the example's demo, which
  is not browser support. Which browsers have WebMCP is in [RESEARCH.md §2.5](RESEARCH.md).

The spec is a working draft, and building and reviewing the code still corrects it. The client's browser tests have run in
Microsoft Edge and in Playwright's Chromium only ([details](client/README.md#build-and-test)).

## What's here

- [`docs/htmx.md`](docs/htmx.md): the guide for page authors. Loading it, marks, the confirm handler, server helpers, and
  what approvals don't cover.
- [`client/`](client/README.md): the browser script, `hx-handrail.js` and its minified copy, with its source and tests.
- [`hx/`](hx/hx.go): a Go package for servers, which reads the agent header and answers an agent.
- [`examples/issues/`](examples/issues/main.go): an issue tracker with made-up data, to try it on.
- [`spec/spec.md`](spec/spec.md): the spec, a working draft.
- [`docs/adr/`](docs/adr/0001-concept.md): what was decided and why.
- [`HANDOFF.md`](HANDOFF.md): the kickoff document. What handrail is for, what is decided and what is open, four
  candidate concepts with a recommendation, and the work plan.
- [`RESEARCH.md`](RESEARCH.md): a cited digest of UI SDK, the WebMCP spec, the htmx 4 extension API and prior
  art, pinned to commits.
- [`VIBEHYPER-CONTRACT.md`](VIBEHYPER-CONTRACT.md) and [`VIBEHYPER-PLAN.md`](VIBEHYPER-PLAN.md): what being listed on
  vibehyper.media asks of handrail, and the plan that led to it.
- [`CHANGELOG.md`](CHANGELOG.md): what has changed.
- [`research/notes/`](research/notes/README.md): the raw research notes behind the digest and the contract.
- [`CLAUDE.md`](CLAUDE.md): standing instructions for coding agents working here.

handrail is MIT licensed: see [`LICENSE`](LICENSE).

## Starting work

Open this repo in Claude Code and say:

> Read HANDOFF.md and pick up where it says

## Links

- UI SDK: https://github.com/vercel-labs/ui (docs https://ui-sdk.dev)
- WebMCP spec: https://github.com/webmachinelearning/webmcp (draft https://webmachinelearning.github.io/webmcp/)
- htmx 4: https://four.htmx.org
- hyperplot: https://github.com/ironystock/hyperplot
- handrail on vibehyper.media: https://vibehyper.media/handrail/ (docs https://handrail.vibehyper.media/)
