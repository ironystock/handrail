# Format `handrail-conformance/1`

A case file is JSON: `{ "format": "handrail-conformance/1", "cases": [ … ] }`. The runner rejects a file whose format
differs, and any member, step or action this page doesn't define.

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
| `requires` | yes | what a runner must meet, or skip the case (README, "Skipped is not passed") |
| `page` | no | the body's HTML, as text (below) |
| `templates` | no | named templates for text |
| `config` | no | the `htmx-config` meta tag: an object, written as JSON, or a string, written as it is |
| `routes` | no | the server's answers, by path |
| `scripts` | no | shared scripts besides the harness, by name, with their setup: `wiring`, `model-context` |
| `tolerate` | no | a regular expression; page problems it matches don't fail the case |
| `steps` | yes | done in order; the first that fails ends the case |

**Text** is a string, or a list of parts to join. A part is a string, or `{ "repeat": N, "from": 0, "template": "…" }`
or `{ "repeat": N, "each": "<template name>" }`, which writes the template N times with `{n}` replaced by `from`,
`from + 1`, …. A page of 1,000 cards is `[{ "repeat": 1000, "template": "<div><h3>Card {n}</h3><button>Open {n}</button></div>" }]`.

**Tagged numbers.** JSON can't hold `Infinity` or `NaN`, so a case writes `{ "$number": "Infinity" }`. In `config`,
those members are left out of the meta tag, and the harness, which loads after htmx and before the client, sets them
on `htmx.config`, as a page script there would.

The page is served at `/page`. Its head has the meta tag, `model-context.js` if named, htmx at `/htmx.js`, the
harness, the client at `/hx-handrail.js`, then `wiring.js` if named. Paths under `/conformance/` are the runner's.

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
| `… "async": true, "as": name` | starts the call and doesn't wait | none |
| `{ "await": name }` | waits for a call started as `name` | its result |
| `{ "execute": tool, "input": {} }` | `document.modelContext.executeTool(tool, input)`, as a browser's agent would; `async` and `as` too | the parsed result |
| `{ "abort": name }` | aborts the signal made by `{ "$signal": name }` | none |
| `{ "person": "click" \| "focus" \| "press" \| "type", "at": selector, "keys": "…" }` | a person's input: trusted where the browser has such a thing | none |
| `{ "question": n }` | waits for the confirm handler's nth question | its subject |
| `{ "answer": true \| false }` | waits for a question not yet answered, and answers the oldest | none |
| `{ "release": gate }` | lets a held answer go | none |
| `{ "ajax": { "method", "path", "target", "swap" } }` | `htmx.ajax`, awaited unless `async` | none |
| `{ "trigger": type, "at": selector }` | `htmx.trigger`, as a page script would | none |
| `{ "pageshow": { "persisted": true } }` | dispatches a synthetic `pageshow` on `window` | none |
| `{ "waitFor": type, "count": 1 }` | waits until the client has dispatched that many events of the type | none |
| `{ "wait": ms }` | waits | none |
| `{ "settle": true }` | sends a request of the runner's own and waits for it, so that what the page sent before has arrived | none |
| `{ "look": "server" }` | what reached the server: `{ method, path, query, body, handrail }`, `handrail` being the `HX-Handrail` header or `null`. The page, scripts and runner's requests are left out | the log |
| `{ "look": "recorded" }` | what the harness recorded: `events` (`{ type, detail }`), `asked`, `withdrawn`, `rules` | the record |
| `{ "look": "focus" }` | `document.activeElement` as `#id`, or its tag name | a string |
| `{ "configure": {} }` | merges into `htmx.config`, tagged numbers included. §4.4 doesn't say when a client reads it, so a case that uses this after load assumes it reads it at each use [inf]; none does yet | none |
| `{ "actions": [], "repeat": n }` | runs page actions in the page, n times, with `{n}` from 0 | none |

## Functions

`args` and `input` are JSON, with these tags, which the harness turns into what they stand for:

- `{ "$fn": "allow", "log": "page", "only": "requests", "returns": true }`: an allow rule (§10.4) that records each
  `about` under `rules[log]` (default `allow`), only those with a `request` if `only` is `"requests"`, and gives
  `returns`: `true`, `false` or `"approve"`.
- `{ "$fn": "confirm" }`: a confirm handler (§10.3) that records each subject in `asked` and counts in `withdrawn` the
  questions whose signal aborted. With `"answer": true` or `false` it answers at once; without, it waits for `answer`.
- `{ "$signal": name }`: a fresh `AbortSignal`, for `act`'s `{ signal }`. `{ "$number": "NaN" }`: a number.
- `{ "$captured": name }`: a value captured by an earlier step, such as a ref.

## Page actions

Used by `wiring` (`[{ "at": selector, "on": type, "do": [actions] }]`, listeners added when the body is there) and the
`actions` step. Selectors are looked up when the action runs.

`{ "trigger": type, "at": sel }`, `{ "ajax": { "method", "path", … } }`, `{ "call": method, "at": sel }` (a method
with no arguments, such as `close`), `{ "set": property, "at": sel, "value": v }`, `{ "remove": sel }`,
`{ "api": member, "args": [] }` (a member of `htmx.handrail`), and `{ "after": ms }`, which runs the rest later.

## Matching

- `expect` matches the step's value. `expectAt` maps paths to what is there: `controls.0.ref`; `*` maps the rest of
  the path over an array, as in `controls.*.label`; `3:` or `0:3` slices one. `capture` maps names to paths.
- **Objects match as a subset**: members the case doesn't name are ignored, because callers ignore members they
  don't know (§3.2). **Arrays** match element by element and must have the same length.
- `{ "$absent": true }`: the member is missing. `{ "$any": true }`: present. `{ "$match": regex }`: a string that
  matches. `{ "$length": n }`: an array of n. `{ "$unordered": [] }`: an array in any order.
- **Refs** are never written literally, because their four random characters differ in every document; the runner
  rejects a case that does. `{ "$ref": true }` is any ref. `{ "$ref": name }` captures the first one it sees and must
  equal it after. `{ "$captured": name }` equals a captured value exactly.
- **Error `code`s match exactly.** A case names a `message` only where the spec fixes its wording.
