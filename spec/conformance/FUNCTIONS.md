# Functions and page actions

Part of the format `handrail-conformance/1`, with [FORMAT.md](FORMAT.md): the tags that stand for what JSON can't hold,
the page's rules and handlers, and what a page script can do. All of it is data. Names of events, of what can be edited
and of how something ends come from fixed lists, and nothing in a case is evaluated as code.

## Tags in what a case gives

`args` and `input` are JSON, with these tags. A member that starts with `$` and isn't one of them is an error.

| Tag | Stands for |
|---|---|
| `{ "$fn": "allow", … }`, `{ "$fn": "confirm", … }` | a function (below) |
| `{ "$signal": name }` | a fresh `AbortSignal`, for the `{ signal }` of `act` and `call` and the `signal` of `execute`. The `abort` step aborts it. With `"aborted": true` it is aborted already |
| `{ "$number": "NaN" }` | a number that JSON can't hold |
| `{ "$captured": name }` | a value captured by an earlier step, such as a ref |
| `{ "$text": Text }` | generated text (FORMAT.md, "A case"): `{ "$text": [{ "repeat": 1001, "template": "a" }] }` is 1,001 letters |
| `{ "$repeat": N, "from": 0, "of": value }` | a list of N copies of `of`, with `{n}` in its strings replaced by `from`, `from + 1`, …: `{ "$repeat": 2, "of": "t{n}" }` is `["t0", "t1"]` |

`config` and `configure` take only `$number`. The `args` of an action in `wiring` take only `$fn`, `$signal` and
`$number`, because they are there before anything can be captured.

## The allow rule

`{ "$fn": "allow", "log": "page", "only": "requests", "rules": [], … }` is an allow rule (§10.4). It records each `about`
that it is shown under `rules[log]` of `{ "look": "recorded" }` (default `allow`), only those with a `request` if `only`
is `"requests"`. How it ends is said by these members:

| Member | The rule |
|---|---|
| `"returns": value` | gives this: `true`, `false`, `"approve"`, or any other JSON value, to check that it doesn't permit. Default `true` |
| `"throws": true` | throws an error instead. A client may log it, so the case then needs `"tolerate": "the function of the case threw"` |
| `"promise": true` | does so through a promise that settles at once: a rejection, with `throws` |
| `"after": ms` | does so through a promise that settles after this time |
| `"gate": name` | does so through a promise that settles once a `release` step names this gate. One never released never settles |

At most one of `promise`, `after` and `gate`. Prefer `gate`: `{ "look": "recorded", "until": true, … }` tells when the
rule has been asked, and `release` lets it decide, so the case needs no timing.

`rules` is a list of `{ "when": {}, … }` with the same members. The first whose `when` fits what the rule is shown says how
it ends, and if none does, the members outside `rules` do. `when` matches as a subset, without tags, so
`{ "request": {} }` fits every question about a request, and `{ "request": { "method": "DELETE" } }` those about a
`DELETE`. This rule refuses those and permits the rest:

```json
{ "$fn": "allow", "rules": [{ "when": { "request": { "method": "DELETE" } }, "returns": false }] }
```

## The confirm handler

`{ "$fn": "confirm" }` is a confirm handler (§10.3) that records each subject in `asked` and counts in `withdrawn` the
questions whose signal aborted. It waits for `answer` steps. With `"answer": value` it answers at once, `true` or
`false` or any other JSON value, to check that it is no yes. With `"throws": true` it throws. `"promise": true` with
either does it through a promise.

## Page actions

Used by `wiring` and the `actions` step. `wiring` is a list of `{ "at": selector, "on": type, "do": [actions] }`:
listeners added when the body is there. `at` can also be `"document"` or `"window"`. Selectors in actions are looked up
when the action runs. `on` is one of:

- the browser's `animationend`, `animationstart`, `beforeinput`, `beforetoggle`, `blur`, `cancel`, `change`, `click`, `close`,
  `copy`, `cut`, `dblclick`, `dragover`, `dragstart`, `drop`, `focus`, `focusin`, `focusout`, `formdata`,
  `fullscreenchange`, `hashchange`, `input`,
  `invalid`, `keydown`, `keyup`, `mousedown`, `mousemove`, `mouseover`, `mouseup`, `paste`, `pointerdown`, `pointermove`,
  `pointerup`, `popstate`, `reset`, `scroll`, `scrollend`, `submit`, `toggle`, `transitionend` and `wheel`;
- `page:event`, the one name for an event of the page's own, sent by an `HX-Trigger` header or a `trigger`;
- `htmx:` with `abort`, `after:process`, `after:request`, `after:settle`, `after:swap`, `before:request`,
  `before:response`, `before:swap`, `config:request`, `confirm`, `error`, `finally:request`, `finally:swap` or
  `response:error`;
- `htmx:handrail:` with `before:step`, `after:step`, `after:act` or `late`.

| Action | Does |
|---|---|
| `{ "trigger": type, "at": sel }` | `htmx.trigger` |
| `{ "ajax": { "method", "path", … } }` | `htmx.ajax`, with `target`, `swap`, `select`, `source` (a selector) and `headers` if given |
| `{ "call": method, "at": sel }` | calls a method with no arguments, such as `close` |
| `{ "set": property, "at": sel, "value": v }` | sets a property |
| `{ "attribute": name, "at": sel, "value": text }` | sets an attribute; `null` removes it |
| `{ "remove": sel }` | removes the element |
| `{ "api": member, "args": [] }` | calls a member of `htmx.handrail`, and doesn't wait |
| `{ "own": "issueRequest" \| "dropRequest" }` | answers the page's own question: calls this member of the latest `htmx:confirm` that `cancel` stopped and nothing has answered |
| `{ "after": ms }` | runs the rest later |

These act on the event that a listener was called with, so only `wiring` can have them:

| Action | Does |
|---|---|
| `{ "cancel": true }` | `preventDefault()`. On an `htmx:confirm` it keeps the event for `own`. An event that can't be cancelled fails the case |
| `{ "stop": true }` | `stopPropagation()` |
| `{ "edit": path, "value": text }` | sets this path of the event's `detail`: `ctx.request.method`, `ctx.request.action`, `ctx.request.body` or `ctx.confirm`. Only `ctx.confirm` can be `null` |

After an `after`, `edit` still works, and `cancel` and `stop` are an error because they would come too late. `set` and
`attribute` refuse names that would hold code: `on…`, `hx-on…` and `data-hx-on…`.

A page that asks people with its own dialog, instead of `window.confirm`:

```json
"wiring": [
  { "at": "#mine", "on": "htmx:confirm", "do": [{ "cancel": true }, { "call": "showModal", "at": "#ask" }] },
  { "at": "#yes", "on": "click", "do": [{ "call": "close", "at": "#ask" }, { "own": "issueRequest" }] }
]
```

## The stand-in for WebMCP

`"model-context": {}` gives the page a stand-in `document.modelContext`. Its setup is an object with any of these:

| Member | Means |
|---|---|
| `"taken": [names]` | another script has registered these tools already |
| `"wait": true` | it has `waitForToolsUntil` |
| `"hold": true` | registrations stay pending until a `register` step |
| `"absent": true` | there is no `document.modelContext` |
| `"bare": true` | there is one, without `registerTool` |
