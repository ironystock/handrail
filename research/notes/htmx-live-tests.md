# handrail: live browser tests of the spec's assumptions

Run 2026-12-13, after the draft spec. They test the claims that [`spec/spec.md`](../../spec/spec.md) §21.1 listed as read in
source but not run. Section numbers are the spec's as it stood at commit `fb7a01c`.

**handrail itself wasn't tested, because it doesn't exist.** A small throwaway htmx extension stood in for the few hooks the
spec relies on. The test scripts aren't in this repo.

## Setup

| Thing | Value |
|---|---|
| Browser | Microsoft Edge 158.0.4370.61, headless, on Windows. No other browser was tested |
| Driver | `playwright-core` 1.66.0, driving the installed Edge |
| htmx | 4.0.2, the pinned unminified file, sha256 `2d0a5a6e4189173788d841e4ddd69426f129bf6f8434ca9c854f7b9e33c785d3` |
| Polyfill | `@w3c/webmcp-polyfill` 0.2.2, for the WebMCP tests only |
| Server | a local Node server that logged every request; results were judged by that log and by the DOM |

**Playwright's default switches were on**, so this wasn't quite a stock Edge. One of them, `--disable-back-forward-cache`,
was removed for the back/forward cache test only, and `--disable-field-trial-config` for one WebMCP check.

**Results.** *Confirmed*: the assumption held. *Refuted*: the spec said something that isn't so. *Gap*: the assumption
held, but the test showed a problem that the spec didn't cover.

## 1. Holding a request for approval (§10.3)

To repeat: set `ctx.confirm` in `htmx_config_request`, return `false` from `htmx_confirm`, wait, then call
`detail.issueRequest()` or `detail.dropRequest()`.

| Assumption | Result | Evidence |
|---|---|---|
| A request can be held for minutes | Confirmed for 65 s | the server log stayed empty for 65.0 s, then the request arrived and its 3 s response was swapped in |
| htmx's timeout starts after the approval | Confirmed | with `timeout:2s` and a 4 s hold, a 1 s response succeeded and a 4 s response timed out |
| The page doesn't look busy during a hold | Confirmed | no `htmx-request` class was present |
| `dropRequest()` sends nothing and frees the queue | Confirmed | the server got nothing, and a queued click went through |
| `window.confirm` never runs for a held request | Confirmed | never called; a control case that wasn't held did call it |
| The page's own `htmx:confirm` listener doesn't run for a held request | Confirmed | it ran for a person's click and not for the held one |

## 2. The page changes during the hold (§10.3)

To repeat: hold a request, replace or remove the control, the target or both with an `outerHTML` or `innerMorph` swap, then
issue it.

| Assumption | Result | Evidence |
|---|---|---|
| The approved request is sent unchanged | Confirmed | method, URL, body and the three headers compared matched in every variant |
| With only the control gone, the response is still shown | Confirmed | it swapped normally |
| With the target gone, the response isn't shown | Confirmed | discarded, with `ctx.status` left at `"issuing"`, even when a new element had the target's `id` |
| A re-rendered polling row doesn't break the request | Confirmed | after `innerHTML` re-renders the request was right and the response was discarded; with `innerMorph` and row `id`s the right row was updated |
| The answer lands on the right row | **Gap** | `innerMorph`, no row `id`s, a new row arriving above: the server correctly got `POST /remove/2`, but the held button had become row 1's, and the response replaced row 1 until the next poll. Control and target were both still connected, so a connection check doesn't notice |
| Follow-ups still happen | **Gap** | with control and target both gone, the response's `HX-Trigger: refresh` fired on `document`, so a `refresh from:body` list never reloaded. It did when only one of them was gone |

## 3. The queue during a hold (§9.2, §9.4, §10.3)

| Assumption | Result | Evidence |
|---|---|---|
| One later click waits and the rest are dropped | Confirmed | of three clicks, 1 and 2 reached the server after an issue, and only 2 after a drop; click 3 was lost both times |
| An `hx-sync` scope shares the block | Confirmed | a button and a polling table sharing one: the table stopped refreshing for the whole hold |
| A dropped request stays `"created"` | Confirmed, with a limit | true under `queue first` and `queue last`. Under `queue all`, requests that are only waiting also read `"created"` one microtask after an earlier one ends, so the test works only once the whole queue is empty |

## 4. Setting a field, then holding (§8.2)

To repeat: set a field, dispatch its events, hold the request, put the old value back without events, and let a poll run.

| Assumption | Result | Evidence |
|---|---|---|
| A separate poll doesn't send the unapproved value | Confirmed | for `GET` and `POST`, polls sent the old value and the held request sent the new one |
| The same, for a poll on the held element's own queue | **Gap** | with `hx-trigger="change, every 1s"` on the form, a poll queued during the hold carried the old value. After approval the server got the new value, then the old one 4 ms later, undoing the approved change |
| After a decline, the field works as before | **Gap** | with `change changed`, a person who then chose the declined value sent nothing. Without `changed`, it was sent |

## 5. Native actions (§10.3)

To repeat: call `click()` or `requestSubmit()` on a link or form that also has `hx-*` attributes, and watch for a native
navigation or submit.

| Trigger | Native action as well? |
|---|---|
| plain, a filter that rejects, `changed`, `delay`, `throttle`, `target:`, `consume`, `capture` | no |
| `passive`, `from:body`, `from:document`, `from:window` | yes, as well as the htmx request |
| `once`, second use | yes, and no htmx request |
| `href="#x"` | the fragment changed, and the htmx request was sent |

| Assumption | Result | Evidence |
|---|---|---|
| A `window` bubble listener added just before dispatch runs last and can stop the native action | Confirmed | it ran after htmx's own, `from:window` included. With `passive` or `from:body`, preventing and dropping left the server log empty; without it, the page navigated during the hold |
| A page listener that stops propagation defeats it | Confirmed | as the spec says |

## 6. Cancelling and comparing before sending (§9.4, §10.3)

| Assumption | Result | Evidence |
|---|---|---|
| `detail.cancelled` shows a later extension's cancellation | Confirmed | true on the hook's own object, and no DOM event fires |
| It shows a DOM listener's | Needs both checks | `preventDefault()` leaves it `false`; only `defaultPrevented` shows it |
| `detail.cancelled` means the request wasn't sent | **Gap**, unusual | a DOM listener that sets the flag itself, without `preventDefault()`, leaves it `true` while the request is sent |
| A `window` listener on `htmx:before:request` sees changes to body and action | Confirmed | for changes by another extension or an element listener; cancelling there sent nothing and freed the queue. Extensions edit the body in place, so compare with a saved string |
| A listener added after it is outside the guarantee | Confirmed | it changed the body unseen |

## 7. Morphs, headers and follow-ups (§5.5, §9.1, §12)

To repeat the morph test: render rows Kim, Sam, Alex and Jo, each with an `hx-delete` button, then morph in the table
without Sam.

| Assumption | Result | Evidence |
|---|---|---|
| A morph can hand one row's button to another row | Confirmed | without row `id`s, for `innerMorph` and `outerMorph`: Sam's button node moved to Alex's row, its `hx-delete` went from `/m/2` to `/m/3`, and pressing it sent `DELETE /m/3`. With row `id`s there was no handoff |
| Header names that differ in case are merged | Confirmed | the server got one header, `page, agent`. Deleting the other spelling first gave exactly `HX-Handrail: agent` |
| The header reaches every kind of request | Confirmed | `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, a boosted link, a boosted form and a queued request |
| `HX-Trigger`, `HX-Location` and `load` follow-ups are configured before the parent's `htmx:finally:request` | Confirmed | a listener with `delay`, and `load delay:`, come after it. A delayed `HX-Trigger` listener gets the same event object a capture listener saw. `HX-Location`'s source event is a plain `{}` |
| A trusted source event means a person caused it | **Refuted** | a scripted `click()` is untrusted, but the `submit`, `input`, `change`, `cancel`, `close` and `toggle` it causes are trusted. An agent's follow-up that went through one would have gone unlinked: no header, no `allow`, no confirm |

## 8. Event timing and state (§8.3, §9.1)

| Assumption | Result | Evidence |
|---|---|---|
| `eventPhase` shows that a trusted event is still being dispatched | Confirmed, with a limit | non-zero synchronously and after `await null`; 0 after a `setTimeout` or a `fetch`. Script-caused trusted events pass this test too |
| A dialog's or details' state can be compared around a dispatch | Confirmed | already changed when `click()` returns; `close` and `toggle` arrive in later tasks. Closing a dialog fires both, in no fixed order |
| The same, in every case | **Refuted** | a popover opened and closed in one dispatch looked unchanged, and a `toggle` still arrived later |
| A cancelled close sends no event | Confirmed | with `cancel` prevented the dialog stayed open, and nothing arrived within 1 s |
| `click()` on a disabled button fires nothing | Confirmed | nor in a disabled fieldset. `aria-disabled` doesn't block it, and `dispatchEvent` on a disabled button does fire |
| A pending promise ends with the document (§9.6) | **Refuted** | restored from the back/forward cache with `history.back()`, the page's timer, fetch and htmx promises all settled, and the htmx response still swapped in. A promise that nothing resolves stays pending |

## 9. Telling a person's event from a script's (§9.1)

Run later the same day, because the first tests refuted `isTrusted` as proof of a person. To repeat: in one `window` capture
listener, queue a microtask; in the next, see whether it has run. When the browser dispatches an event itself no script is
running, so the microtask runs first. Each case ran three times, with the same result each time.

| Case | Microtask ran first? |
|---|---|
| Person, real mouse and keyboard: `submit` by click and by Enter; checkbox by click, Space and label; select by key; typing; paste; number and range keys; `change` by Tab and by clicking elsewhere | yes |
| The same for Save, Enter, a live search, a checkbox and a select inside a linked request's follow-up window | yes |
| Script: `click()` on a submit button, checkbox, radio and label; `requestSubmit()`; `execCommand`. Each from top-level code, a timer, a promise, a microtask, an extension hook, an `htmx:after:swap` listener, a click handler, an animation frame, a `MutationObserver` and a `message` event | no |
| Script: `blur()`, or `focus()` elsewhere, after a person typed | no |
| Person's click, then a page listener that calls `preventDefault()` and `requestSubmit()` | no, but the click is still being dispatched, so `eventPhase` shows the person. After an `await fetch()` nothing does |
| Script: `dialog.close()`; the `close` and `toggle` that follow | **yes**: they come in their own task, so the test says nothing about them |
| Script disables, hides or makes inert a focused field that a person had edited; the `change` that follows | **yes: misread as the person's**, even when a script had since replaced the value |

**Result: adopted for `submit` and `input` only**, which were never misread, though only in this one browser. Not for
`change`: the last row would let a value an agent had set go out as a person's change.

## 10. WebMCP (§7, §13)

**Edge had `document.modelContext` only with a feature flag.** With no added flags it was absent. It was present with
`--enable-features=WebMCP`, `--enable-blink-features=WebMCP` or `--enable-experimental-web-platform-features`, each
tried alone, and `waitForToolsUntil` was absent in all three. **The polyfill results are not browser support.** For
support, use the dated table in [`RESEARCH.md`](../../RESEARCH.md) §2.5.

The results below were the same in flagged Edge and with the polyfill.

| Assumption | Result | Evidence |
|---|---|---|
| The three tool definitions in §7 are accepted unchanged | Confirmed | all registered, and `getTools()` returned identical schemas |
| A taken name rejects | Confirmed | `InvalidStateError` |
| Aborting the signal unregisters; a running call finishes | Confirmed | the list emptied, a stale tool gave `NotFoundError`, and the running call completed |
| A rejecting `execute` loses its message | Confirmed | it surfaced only as `OperationError` |
| Input is checked against the schema before `execute` | It isn't | `{"steps": []}` and an unknown verb both reached `execute`, so the client's own shape check is needed |

The polyfill also loaded from a plain script tag under `script-src 'self'`.

## Not tested

- Any browser but Edge; the Chrome or Edge origin trial; a real browser agent.
- `hx-disable` timing, multipart bodies, and errors inside view transitions.
- Holds longer than 65 seconds. The spec allows five minutes.
- A real extension that re-encodes bodies (§21.1 item 9).
