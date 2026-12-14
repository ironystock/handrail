# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project will follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) once it has a release. Nothing has been released yet.

## [Unreleased]

### Added

- `hx`, a Go package for the server contract in `spec/spec.md` §15: `ClaimsAgent` reads `HX-Handrail`, `SetResult`
  writes `HX-Handrail-Result`, `RefuseAgent` and `Refuse` answer 403 without changing the page, and `AddVary` adds
  `Vary: HX-Handrail`. Standard library only, Go 1.24 or later.
- `examples/issues`, an issue tracker with made-up data, its own confirm dialog, and an action the server refuses to
  agents.
- `docs/htmx.md`, a guide for page authors.
- The MIT licence.
