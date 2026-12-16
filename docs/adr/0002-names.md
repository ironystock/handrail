---
status: accepted
date: 2026-12-13
decision-makers: ironystock
---

# Namespace everything under handrail

`accepted` covers the rows marked **Decided** below. Rows marked **Proposed** are settled when the maintainer reviews
[`spec/spec.md`](../../spec/spec.md).

**Update (2026-12-15).** The maintainer decided the three rows still marked **Proposed** as proposed: the file
`hx-handrail.js`, the npm package `htmx-ext-handrail` (still not published) and the in-page API `htmx.handrail`. They
also decided `ruleApproval` and `'approve'` ([ADR 0001](0001-concept.md), spec §10.4). The table below is kept as it
was written.

## Context and Problem Statement

handrail needs an htmx registered name, an attribute namespace, event names, safety marks, headers and tool names.
Extensions bundled with htmx 4.0.2 use the colon form when they have several attributes, as in `hx-sse:connect`
([RESEARCH.md §3.5](../../RESEARCH.md)), and hyperplot follows it with `hx-plot:<attr>`.

## Decision Drivers

* Follow htmx's own precedent and hyperplot's pattern.
* Don't claim generic words or anything that reads as core htmx.
* One vocabulary for authors.

## Considered Options

* **Attribute namespace:** `hx-handrail:<attr>`, `hx-rail:<attr>` or `hx-agent:<attr>`.
* **Safety marks:** UI SDK's `data-agent-*` marks verbatim, handrail's own names only, or both.
* **Header and WebMCP tools:** `HX-Handrail` or `HX-Agent`; `handrail_*` or bare tool names.

## Decision Outcome

Chosen: **`hx-handrail:<attr>`** and **handrail's own marks only**.

| Thing | Name | State | Why |
|---|---|---|---|
| Registered name | `handrail` | Decided | matches the project; what a page lists in `htmx.config.extensions` |
| Attributes | `hx-handrail:<attr>` | Decided | the colon form for extensions with several attributes |
| Events | `htmx:handrail:*` | Decided | the `htmx:<ext>:<action>` convention |
| Config | `htmx.config.handrail` | Decided | the `htmx.config.<ext>` pattern |
| Safety marks | `hx-handrail:confirm`, `hx-handrail:hidden`, `hx-handrail:secret` | Decided: own names only | one namespace, with meanings handrail controls. `data-agent-*` is not read |
| File | `hx-handrail.js` | Proposed | htmx's `hx-<name>.js` pattern |
| npm package | `htmx-ext-handrail` | Proposed | the `htmx-ext-*` prefix hyperplot chose for third-party extensions |
| In-page API | `htmx.handrail` | Proposed | one object, found where the extension is registered |
| Request header | `HX-Handrail` | Decided | see below |
| Response header | `HX-Handrail-Result` | Decided | pairs with the request header; htmx 4 parses `HX-*` response headers |
| WebMCP page tools | `handrail_snapshot`, `handrail_query`, `handrail_act` | Decided | WebMCP rejects duplicate names in a document, and bare `act` or `query` invite a clash |

**npm availability.** On 2026-12-13 `https://registry.npmjs.org/htmx-ext-handrail` returned 404, so no public package
has that name. It is not reserved, and publishing needs the maintainer's approval. The bare name `handrail` is taken
on npm by an existing package (200 on the same day).

**`HX-Handrail`, not `HX-Agent`.** HANDOFF.md sketched the header as `HX-Agent`. That name would read as a core htmx
header and claim a generic word. The maintainer chose `HX-Handrail` and the `handrail_` tool prefix in the spec review
on 2026-12-13.

### Consequences

* Good, because every attribute, event and setting is visibly handrail's and follows htmx precedent.
* Good, because a change to UI SDK's beta marks cannot change what handrail's marks mean.
* Bad, because `hx-handrail:` is long to type.
* Bad, because a page that serves both UI SDK and handrail must carry both sets of marks. An author who marks only
  `data-agent-hidden` gets no protection from handrail, so the docs must say so plainly.

## Pros and Cons of the Options

### `hx-rail:<attr>`

* Good, because it is shorter.
* Bad, because it no longer matches the project name.

### `hx-agent:<attr>`

* Good, because it says what the extension is for.
* Bad, because it claims a generic word and could read as a core htmx attribute.

### UI SDK's marks, verbatim or as aliases

* Good, because one page would carry one set of marks for both tools.
* Bad, because UI SDK is in beta and could change what they mean.
* Bad, because aliases would also need rules for when the two sets conflict.
