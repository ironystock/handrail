---
status: accepted
date: 2026-12-13
decision-makers: ironystock
---

# Build a page bridge, with named tools and a server contract as layers

## Context and Problem Statement

handrail is an agent-first extension for htmx 4: the hypermedia take on Vercel's UI SDK. UI SDK's agent bridge
sees only its own components, so a plain button, input or link is invisible to it
([RESEARCH.md §1.6](../../RESEARCH.md)). An htmx page is made largely of those. What form should handrail take?

The candidates are described in full in [HANDOFF.md §4](../../HANDOFF.md). Nothing was built or measured before this
choice: the pros and cons below come from reading sources, not from tests.

## Decision Drivers

* It should cover the plain HTML that UI SDK cannot see.
* What an agent can reach must be something the author decides.
* The tools an agent holds should survive htmx swaps.
* The maintainer's original note names WebMCP.

## Considered Options

1. **B as the core, A as an optional layer, C's contract in the spec**
2. **A first**, grown into B later
3. **D first**, B later
4. **A alone**

where A is one WebMCP tool per marked element, B is a page bridge with generic `snapshot`, `query` and `act`
tools, C is a server contract for agent requests, and D is a library of agent-drivable htmx behaviors.

## Decision Outcome

Chosen option: **1**. It is the closest match to the half of UI SDK that fits htmx, and it reaches plain HTML
without asking authors to mark every control. D is deferred.

Decided with it on 2026-12-13:

| Question | Decision |
|---|---|
| Exposure | In-page code can reach every visible control. Nothing goes to WebMCP until the author calls publish with an allow rule |
| Safety marks | handrail's own names only; UI SDK's `data-agent-*` marks are not reused ([ADR 0002](0002-names.md)) |
| Repo shape | Go-shaped, like hyperplot: `go.mod`, a Go reference server, `client/`, `spec/` |
| Licence | MIT. The LICENSE file comes with the Phase 2 skeleton |
| Build half (Agent Skill, lint) | After v0. The spec still states the agent-ready rules |
| First demo | handrail's real code, driven by a scripted agent labelled as scripted, through the W3C WebMCP polyfill |
| Listing as No. 002 | At the first tagged release, and still confirmed with the maintainer first |

**Provenance.** The maintainer answered the concept question and each row above directly. Two answers follow from the
concept and were not asked separately: there are both generic page tools and named tools (B plus A), and the server
can tell an agent's request by a header (C). The header's name was decided in the spec review (ADR 0002).

### Consequences

* Good, because three generic tools stay the same while the page's content swaps.
* Good, because one `act` call can carry a whole task and wait for each htmx request.
* Good, because the server, which already sees every action, can log, restrict or refuse agent requests.
* Bad, because it is a large build, so a working demo takes longer than it would with A first.
* Bad, because in-page code reaches every visible control by default, so hiding and gating are the author's job.
* Bad, because a page marked for UI SDK must be marked again for handrail.
* Bad, because the Go server is a second language to maintain. vibehyper's tenant tooling needs generalising
  whichever shape is chosen ([VIBEHYPER-CONTRACT.md §2.1](../../VIBEHYPER-CONTRACT.md)).
* Neutral, because whether B's generic tools beat A's per-element tools is untested.

### Confirmation

The maintainer approves [`spec/spec.md`](../../spec/spec.md) before any product code is written.

## Pros and Cons of the Options

### A: tool publisher

* Good, because it is the smallest to ship and the closest to the original WebMCP note.
* Good, because it is opt-in: an agent gets only the tools the author marked.
* Bad, because the tool list grows with the page and changes on swaps, and repeated rows need a naming scheme.
* Bad, because there is no batching.

### B: page bridge

* Good, because it covers plain links, forms and buttons, with no per-element markup required.
* Good, because its few tools are stable, and steps can be batched and addressed by name.
* Bad, because it is the largest, and labels and rows must be worked out from arbitrary server HTML.
* Bad, because it is opt-out by nature. The explicit publish rule limits that for WebMCP.

### C: server contract

* Good, because it is cheap in the client, and UI SDK has no server-side equivalent.
* Bad, because it is a layer rather than a product, is hard to demo statically, and needs helpers per language.

### D: behaviors library

* Good, because it is the closest reading of "a library of behaviors", and the easiest to demo statically.
* Bad, because htmx leaves these behaviors to the browser and the server.
* Bad, because without B it gives a WebMCP agent nothing new.

## Decided in the spec review

The maintainer answered these on 2026-12-13, when the draft spec was put to them as questions. After the
live tests, the same day, they approved the spec as a working draft to build from.

* **A confirm needs a person, unless the page opts in to rule approval.** By default an allow rule can refuse an action
  but not approve a marked one. The opt-in is a switch in page code, and the rule must also answer "approve" for that
  action; a plain `true` still only means "not blocked". It covers agents the author runs in their own page, never
  callers through WebMCP. Turned down: never allowing it, which rules out unattended agents; letting any `true` approve,
  as UI SDK does; a per-control attribute; and an opt-in for browser agents. The option name `ruleApproval` and the
  string `'approve'` are proposals.
  **Update (2026-12-15):** the maintainer decided both names as proposed.
* **The person approves the real request.** An htmx request is built and held while they decide. Native links and forms
  are asked about before dispatch. Turned down: always asking first, because handrail would have to predict the
  request.
* **`press`, `follow` and `submit` need an exact label.** A near match comes back as a suggestion. Turned down:
  accepting a single near match.
* **`allow` covers actions, not reads.** Publishing is already an explicit choice.
* **The request header carries no approval flag,** because a server can't verify one.
* **Out of version 1:** reading ordinary page text, and loading infinite-scroll content.
* **The limits are provisional** until there is code to measure: 30 seconds per step, 5 minutes per answer, 100
  controls, 50 steps, 2048 bytes.
