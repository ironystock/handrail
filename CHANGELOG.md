# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project will follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) once it has a release. Nothing has been released yet.

## [Unreleased]

### Added

- `client/hx-handrail.js`, an htmx 4 extension for Level 1 of `spec/spec.md`, with browser tests. `htmx.handrail` has
  `snapshot`, `query`, `act`, `call`, `tools` and `use`. It covers the marks `hx-handrail:confirm`, `hx-handrail:hidden`
  and `hx-handrail:secret`, waiting for htmx requests, holding a request while a person decides, an `allow` rule, the
  `HX-Handrail` request header and the `htmx:handrail:*` events. Named tools aren't in it.
- `htmx.handrail.publish`, which registers the three page tools with WebMCP through `document.modelContext`
  (`spec/spec.md` §13), all or none, with the hints of §13.3. It requires an `allow` rule; a call through WebMCP must
  pass both that rule and the page's, and `'approve'` answers no confirm for it. Without `document.modelContext` it
  resolves `{ supported: false }`. Tested against a stand-in, and in Edge 158 and Chromium 160 with a WebMCP flag,
  which is not browser support.
- Named tools (`spec/spec.md` §14): `hx-handrail:tool` and `hx-handrail:description` on a form or an htmx element give
  a tool with its own input schema, worked out from the live page. `tools` and `call` include them, and `publish`
  registers them, keeping them in step with the page after each htmx response. A call runs as an `act`, so every rule
  applies, and `allow` is told the tool's name. On a branch, under review.
- `spec/spec.md`, the specification, a working draft.
- `hx`, a Go package for the server contract in `spec/spec.md` §15: `ClaimsAgent` reads `HX-Handrail`, `SetResult`
  writes `HX-Handrail-Result`, `RefuseAgent` and `Refuse` answer 403 without changing the page, and `AddVary` adds
  `Vary: HX-Handrail`. Standard library only, Go 1.24 or later.
- `examples/issues`, an issue tracker with made-up data, its own confirm dialog, and an action the server refuses to
  agents. The dialog shows the new value when an agent wants to set a marked field that sends nothing.
- `docs/htmx.md`, a guide for page authors.
- The MIT licence.
