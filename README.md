# handrail

An agent-first extension for [htmx 4](https://four.htmx.org): the hypermedia take on Vercel's
[UI SDK](https://github.com/vercel-labs/ui), aware of [WebMCP](https://github.com/webmachinelearning/webmcp).

UI SDK describes itself as "A library of behaviors for agents to build and drive the next generation of user
interfaces." Its agent bridge works through its own components; by its own docs, a plain `<button>`, `<input>`
or `<a href>` is not visible to it ([RESEARCH.md §1.6](RESEARCH.md)). An htmx page is made largely of those.
handrail is meant to bring that idea to htmx pages as a page bridge, with optional named tools and a server
contract ([ADR 0001](docs/adr/0001-concept.md)). It is planned as a project on [vibehyper.media](https://vibehyper.media), beside [hyperplot](https://github.com/ironystock/hyperplot).

## Status

**In design. There is no code and nothing to install.** The concept, the main names, a Go-shaped repo layout and
the MIT licence were chosen on 2026-12-13. The spec is a draft: its open questions have been answered, and the htmx
behaviour it relies on is still to be tested. Nothing in this repo describes a shipped API.

## What's here

- [`spec/spec.md`](spec/spec.md): the draft spec, not yet approved.
- [`docs/adr/`](docs/adr/0001-concept.md): what was decided and why.
- [`HANDOFF.md`](HANDOFF.md): the kickoff document. What handrail is for, what is decided and what is open, four
  candidate concepts with a recommendation, and the work plan.
- [`RESEARCH.md`](RESEARCH.md): a cited digest of UI SDK, the WebMCP spec, the htmx 4 extension API and prior
  art, pinned to commits.
- [`VIBEHYPER-CONTRACT.md`](VIBEHYPER-CONTRACT.md): what handrail must provide to be listed on vibehyper.media.
- [`research/notes/`](research/notes/README.md): the raw research notes behind those.
- [`CLAUDE.md`](CLAUDE.md): standing instructions for coding agents working here.

There is no LICENSE file yet. MIT has been chosen, and the file will come with the repo skeleton.

## Starting work

Open this repo in Claude Code and say:

> Read HANDOFF.md and pick up where it says

Phase 0 (choosing the concept) is done. Next come throwaway browser tests of the htmx behaviour the spec relies
on. No product code gets built until the maintainer has approved the spec.

## Links

- UI SDK: https://github.com/vercel-labs/ui (docs https://ui-sdk.dev)
- WebMCP spec: https://github.com/webmachinelearning/webmcp (draft https://webmachinelearning.github.io/webmcp/)
- htmx 4: https://four.htmx.org
- hyperplot: https://github.com/ironystock/hyperplot
- vibehyper.media: https://vibehyper.media
