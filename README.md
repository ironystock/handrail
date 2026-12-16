# handrail

An agent-first extension for [htmx 4](https://four.htmx.org): the hypermedia take on Vercel's
[UI SDK](https://github.com/vercel-labs/ui), aware of [WebMCP](https://github.com/webmachinelearning/webmcp).

UI SDK describes itself as "A library of behaviors for agents to build and drive the next generation of user
interfaces." Its agent bridge works through its own components; by its own docs, a plain `<button>`, `<input>`
or `<a href>` is not visible to it ([RESEARCH.md §1.6](RESEARCH.md)). An htmx page is made largely of those.
handrail is meant to bring that idea to htmx pages as a page bridge, with optional named tools and a server
contract ([ADR 0001](docs/adr/0001-concept.md)). It is planned as a project on [vibehyper.media](https://vibehyper.media), beside [hyperplot](https://github.com/ironystock/hyperplot).

## Status

**Being built (2026-12-15). Nothing is released, and there is nothing to install.**

- **Built, on `main`:** a client that lists and searches a page's controls and acts on them, waits for htmx, and asks
  a person to approve what the page marks. Go helpers for servers, and an example page.
- **Built, on `main`:** publishing the tools to a browser's agent through WebMCP. It has run only against a stand-in,
  in browsers with a WebMCP flag switched on, and over the W3C WebMCP polyfill in the example's demo, which is not
  browser support.
- **Built, on `main`:** named tools, which give one action its own name and input schema. Same testing as publishing.

The spec is a working draft, and building and reviewing the code still corrects it. The client's browser tests have run in
Microsoft Edge and in Playwright's Chromium only ([details](client/README.md#build-and-test)). The names `htmx.handrail`,
`hx-handrail.js` and `htmx-ext-handrail` are proposals.

## What's here

- [`docs/htmx.md`](docs/htmx.md): the guide for page authors. Loading it, marks, the confirm handler, server helpers, and
  what approvals don't cover.
- [`client/`](client/README.md): the browser script, `hx-handrail.js`, with its source and its tests.
- [`hx/`](hx/hx.go): a Go package for servers, which reads the agent header and answers an agent.
- [`examples/issues/`](examples/issues/main.go): an issue tracker with made-up data, to try it on. Run
  `go run ./examples/issues` from the root of the repo. Its `/demo` page has a scripted agent, labelled as one, that
  calls the page's tools through the W3C WebMCP polyfill.
- [`spec/spec.md`](spec/spec.md): the spec, a working draft.
- [`docs/adr/`](docs/adr/0001-concept.md): what was decided and why.
- [`HANDOFF.md`](HANDOFF.md): the kickoff document. What handrail is for, what is decided and what is open, four
  candidate concepts with a recommendation, and the work plan.
- [`RESEARCH.md`](RESEARCH.md): a cited digest of UI SDK, the WebMCP spec, the htmx 4 extension API and prior
  art, pinned to commits.
- [`VIBEHYPER-CONTRACT.md`](VIBEHYPER-CONTRACT.md): what handrail must provide to be listed on vibehyper.media, and
  [`VIBEHYPER-PLAN.md`](VIBEHYPER-PLAN.md): how far it is.
- [`CHANGELOG.md`](CHANGELOG.md): what has changed.
- [`research/notes/`](research/notes/README.md): the raw research notes behind the digest and the contract.
- [`CLAUDE.md`](CLAUDE.md): standing instructions for coding agents working here.

handrail is MIT licensed: see [`LICENSE`](LICENSE).

## Starting work

Open this repo in Claude Code and say:

> Read HANDOFF.md and pick up where it says

The first milestone, a working page bridge, is on the branch `build/bridge`, under review.

## Links

- UI SDK: https://github.com/vercel-labs/ui (docs https://ui-sdk.dev)
- WebMCP spec: https://github.com/webmachinelearning/webmcp (draft https://webmachinelearning.github.io/webmcp/)
- htmx 4: https://four.htmx.org
- hyperplot: https://github.com/ironystock/hyperplot
- vibehyper.media: https://vibehyper.media
