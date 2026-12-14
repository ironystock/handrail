# handrail

An agent-first extension for [htmx 4](https://four.htmx.org): the hypermedia take on Vercel's
[UI SDK](https://github.com/vercel-labs/ui), aware of [WebMCP](https://github.com/webmachinelearning/webmcp).

UI SDK describes itself as "A library of behaviors for agents to build and drive the next generation of user
interfaces." Its agent bridge works through its own components; by its own docs, a plain `<button>`, `<input>`
or `<a href>` is not visible to it ([RESEARCH.md §1.6](RESEARCH.md)). An htmx page is made largely of those.
handrail is meant to bring that idea to htmx pages as a page bridge, with optional named tools and a server
contract ([ADR 0001](docs/adr/0001-concept.md)). It is planned as a project on [vibehyper.media](https://vibehyper.media), beside [hyperplot](https://github.com/ironystock/hyperplot).

## Status

**Being built. There is nothing to install yet.** The concept, the main names, a Go-shaped repo layout and the MIT
licence were chosen on 2026-12-13. The spec is a working draft: its riskiest assumptions about htmx were tested in a
browser ([results](research/notes/htmx-live-tests.md)), and the code is expected to correct it. Nothing in this repo
describes a released API.

## What's here

- [`spec/spec.md`](spec/spec.md): the spec, a working draft.
- [`docs/adr/`](docs/adr/0001-concept.md): what was decided and why.
- [`HANDOFF.md`](HANDOFF.md): the kickoff document. What handrail is for, what is decided and what is open, four
  candidate concepts with a recommendation, and the work plan.
- [`RESEARCH.md`](RESEARCH.md): a cited digest of UI SDK, the WebMCP spec, the htmx 4 extension API and prior
  art, pinned to commits.
- [`VIBEHYPER-CONTRACT.md`](VIBEHYPER-CONTRACT.md): what handrail must provide to be listed on vibehyper.media.
- [`research/notes/`](research/notes/README.md): the raw research notes behind those.
- [`CLAUDE.md`](CLAUDE.md): standing instructions for coding agents working here.

There is no LICENSE file yet. MIT has been chosen, and the file comes with the repo skeleton.

## Starting work

Open this repo in Claude Code and say:

> Read HANDOFF.md and pick up where it says

The spec is approved as a working draft. The first milestone is a working page bridge, built on a branch.

## Links

- UI SDK: https://github.com/vercel-labs/ui (docs https://ui-sdk.dev)
- WebMCP spec: https://github.com/webmachinelearning/webmcp (draft https://webmachinelearning.github.io/webmcp/)
- htmx 4: https://four.htmx.org
- hyperplot: https://github.com/ironystock/hyperplot
- vibehyper.media: https://vibehyper.media
