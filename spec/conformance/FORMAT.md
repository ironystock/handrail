# Format `handrail-conformance/1`

A case file is JSON: `{ "format": "handrail-conformance/1", "cases": [ … ] }`. The runner rejects a file whose format
differs, and any member, step, tag or action that this page and [FUNCTIONS.md](FUNCTIONS.md) don't define.

## Versions

`handrail-conformance/1` grows only by addition. A new step, member, tag, action, requirement or name in a fixed list can
be added, and what is defined already keeps its meaning. A change of meaning needs `/2`.

So a runner can meet a case that uses vocabulary newer than itself. It MUST reject that case file with an error before it
runs anything, and never pass over what it doesn't know, because the case could then pass without checking its rule. A
requirement it doesn't know is different: it reports that case as skipped. The runner released with 0.1.2 doesn't
look inside tags and page actions, so run newer cases with the runner beside them.

## A case

```json
{
  "name": "pressing doesn't move the focus",
  "sections": ["§17", "§8.1"],
  "requires": ["level-1", "trusted-input"],
  "page": "<input id=\"i\" aria-label=\"Name\"><button hx-post=\"/x\" hx-swap=\"none\">Go</button>",
  "routes": { "/x": { "status": 200 } },
  "steps": [
    { "person": "focus", "at": "#i" },
    { "call": "act", "args": [{ "steps": [{ "do": "press", "label": "Go" }] }], "expect": { "ok": true } },
    { "look": "focus", "expect": "#i" },
    { "look": "server", "expect": [{ "method": "POST", "path": "/x", "handrail": "agent" }] }
  ]
}
```

| Member | Required | Value |
|---|---|---|
| `name` | yes | unique in its file |
| `sections` | yes | the spec sections it checks, such as `["§9.6"]` |
| `requires` | yes | what a runner must meet, or skip the case (README, "Skipped is not passed", and below) |
| `page` | no | the body's HTML, as text (below) |
| `templates` | no | named templates for text |
| `config` | no | the `htmx-config` meta tag: an object, written as JSON, or a string, written as it is |
| `routes` | no | the server's answers, by path |
| `scripts` | no | shared scripts besides the harness, by name, with their setup: `wiring`, `model-context` ([FUNCTIONS.md](FUNCTIONS.md)) |
| `tolerate` | no | a regular expression; page problems it matches don't fail the case |
| `steps` | yes | done in order; the first that fails ends the case |

**Text** is a string, or a list of parts to join. A part is a string, or `{ "repeat": N, "from": 0, "template": "…" }`
or `{ "repeat": N, "each": "<template name>" }`, which writes the template N times with `{n}` replaced by `from`,
`from + 1`, …. A page of 1,000 cards is `[{ "repeat": 1000, "template": "<div><h3>Card {n}</h3><button>Open {n}</button></div>" }]`.

**Tagged numbers.** JSON can't hold `Infinity` or `NaN`, so a case writes `{ "$number": "Infinity" }`. In `config`,
those members are left out of the meta tag, and the harness, which loads after htmx and before the client, sets them
on `htmx.config`, as a page script there would.

The page is served at `/page`. Its head has the meta tag, `model-context.js` if named, htmx at `/htmx.js`, the harness
(`functions.js`, `actions.js` and `harness.js`, in that order), the client at `/hx-handrail.js`, then `wiring.js` if named.
Paths under `/conformance/` are the runner's. A route's body may load these same scripts, by these paths, to be a second page
of the case: `refs` does, to check a ref from another document.

**Requirements** besides those that the README lists: `slow`, for a case that has to wait for seconds, such as one with a
poll, which a runner may decline (`--skip-slow`); and `navigation-source`, for a case that needs a browser whose
`NavigateEvent` has `sourceElement`, which the runner tests in the browser it drives.

## Routes

`"/path": { "status", "type", "headers", "body", "gate", "hold", "delay", "hangUp" }`, matched on the path without
the query. A request to a path with no route gets 204. Every answer has `Content-Security-Policy: script-src 'self'`
and `Cache-Control: no-store`; `type` is the media type, `text/html` by default, always with `charset=utf-8`.

- `body` is text. `headers` maps names to header values (below).
- `gate`: the answer waits until a `release` step names that gate. With `"hold": "body"`, the status and headers go
  at once and the body waits; with `"hold": "response"`, the default, nothing goes. A gate never released holds until
  the case ends.
- `delay`: milliseconds to wait before answering. `hangUp: true` closes the connection with no answer.

**Header bytes.** A header value written as a string must be printable ASCII. `{ "$latin1": text }` sends each
character, U+0000 to U+00FF, as the one byte of that value, so `{ "$latin1": "{\"message\": \"Café\"}" }` ends in the
bytes `43 61 66 E9 22 7D`. Node's `writeHead` does that with a string: on 2026-12-17, Node 24.14.0 put `E9` on the
wire for `é`. A runner in another language must send the same bytes, not UTF-8.

## Steps

Each step has exactly one of the kinds below. Steps marked "value" can also have `expect`, `expectAt` and `capture`
(see "Matching"). Every step may have `within`, in milliseconds (default 20000); a step that takes longer fails.

| Step | Does | Value |
|---|---|---|
| `{ "call": member, "args": [] }` | calls `htmx.handrail[member](...args)`, or reads it if it isn't a function, and awaits it | the result |
| `… "async": true, "as": name` | starts the call and doesn't wait. One that rejects, and that no `await` names, fails the case | none |
| `… "rejects": true` | on `call`, `execute` or `await`: the promise must reject. If it resolves, or the call throws at once, the step fails | the error's `{ name, message }` |
| `{ "await": name }` | waits for a call started as `name` | its result |
| `{ "execute": tool, "input": {} }` | `document.modelContext.executeTool(tool, input)`, as a browser's agent would; `async` and `as` too. `"signal": { "$signal": name }` gives it an execution signal | the parsed result |
| `{ "abort": name }` | aborts the signal made by `{ "$signal": name }` | none |
| `{ "person": "click" \| "focus" \| "press" \| "type", "at": selector, "keys": "…" }` | a person's input: trusted where the browser has such a thing | none |
| `{ "question": n }` | waits for the confirm handler's nth question | its subject |
| `{ "answer": true \| false }` | waits for a question not yet answered, and answers the oldest. Any other JSON value is an answer too, and no yes | none |
| `{ "release": gate }` | opens a gate: lets a held answer go, and an allow rule that waits there decide. It stays open | none |
| `{ "unpublish": true }` | calls the `unpublish` that the last `publish` gave | none |
| `{ "register": true }` | lets the registrations go that `model-context` keeps pending with `hold` | none |
| `{ "ajax": { "method", "path", "target", "swap" } }` | `htmx.ajax`, awaited unless `async`; `select`, `source` (a selector) and `headers` too | none |
| `{ "trigger": type, "at": selector }` | `htmx.trigger`, as a page script would | none |
| `{ "pageshow": { "persisted": true } }` | dispatches a synthetic `pageshow` on `window` | none |
| `{ "waitFor": type, "count": 1 }` | waits until the client has dispatched that many events of the type, one of the four `htmx:handrail:*` (§4.6) | none |
| `{ "wait": ms }` | waits | none |
| `{ "settle": true }` | sends a request of the runner's own and waits for it, so that what the page sent before has arrived | none |
| `{ "look": "server" }` | what reached the server: `{ method, path, query, body, handrail }`, `handrail` being the `HX-Handrail` header or `null`. The page, scripts and runner's requests are left out | the log |
| `{ "look": "recorded" }` | what the harness recorded: `events` (`{ type, detail }`), `asked`, `withdrawn`, `rules` | the record |
| `{ "look": "focus" }` | `document.activeElement` as `#id`, or its tag name | a string |
| `{ "look": "calls" }` | the calls started with `async`, by name: `"pending"`, `"resolved"` or `"rejected"` | an object |
| `{ "look": "tools" }` | what the stand-in `model-context` has: `tools`, a list in the order of registration of `{ name, title, description, inputSchema, annotations }`; `registered`, how often `registerTool` was called; `waited`, how often `waitForToolsUntil` was | an object |
| `… "until": true` | on any `look` that expects something: looks again until it holds, or `within` runs out | the last look |
| `{ "configure": {} }` | merges into `htmx.config`, tagged numbers included. §4.4 doesn't say when a client reads it, so a case that uses this after load assumes it reads it at each use [inf]; none does yet | none |
| `{ "actions": [], "repeat": n }` | runs page actions in the page, n times, with `{n}` from 0 | none |

## Functions

`args` and `input` are JSON with tags that the harness turns into what they stand for: `{ "$fn": "allow", "returns": false }`
is an allow rule, `{ "$fn": "confirm" }` a confirm handler, `{ "$signal": name }` an `AbortSignal`. They are in
[FUNCTIONS.md](FUNCTIONS.md).

## Page actions

What a page script of the case can do, such as `{ "trigger": type, "at": selector }`, on an event (`wiring`) or in an
`actions` step. They are in [FUNCTIONS.md](FUNCTIONS.md#page-actions) too.

## Matching

- `expect` matches the step's value. `expectAt` maps paths to what is there: `controls.0.ref`; `*` maps the rest of
  the path over an array, as in `controls.*.label`; `3:` or `0:3` slices one. `capture` maps names to paths.
- **Objects match as a subset**: members the case doesn't name are ignored, because callers ignore members they
  don't know (§3.2). **Arrays** match element by element and must have the same length.
- `{ "$absent": true }`: the member is missing. `{ "$any": true }`: present. `{ "$match": regex }`: a string that
  matches. `{ "$length": n }`: an array of n. `{ "$unordered": [] }`: an array in any order.
- `{ "$lacks": text }`, or a list of texts: the value is there, and none of them is in any string, number or member name
  in it, at any depth. It compares the strings themselves, not their JSON, and case counts. To check the same value for
  something else too, use `expectAt` with the path `""`, which is the value itself.
- **Refs** are never written literally, because their four random characters differ in every document; the runner
  rejects a case that does. `{ "$ref": true }` is any ref. `{ "$ref": name }` captures the first one it sees and must
  equal it after. `{ "$captured": name }` equals a captured value exactly.
- **Error `code`s match exactly.** A case names a `message` only where the spec fixes its wording.
