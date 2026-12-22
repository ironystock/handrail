# Checked: outcomes, waits and navigation (§9, §11.2)

Part of [How the conformance cases were checked](../CHECKED.md). The cases are in `outcomes`, `answers`, `warnings`,
`waits` and `navigation`.

On 2026-12-21 these cases passed against `client/hx-handrail.js` of 0.1.2: five runs in a row in Edge, one run against
`hx-handrail.min.js`, and one through `node --test`. After the review fixes of 5447e1e, the 129 cases in the 22 files
they changed passed three runs in a row in Edge, and one each in Playwright's Chromium and against the minified file.
All 324 cases then passed in Edge.

The numbers are the cases' places in their file today, counted from 1. A semicolon separates copies, each with one
break.

| Case | Broken in the copy |
|---|---|
| `outcomes` 1–3 | `navigating` keeps the query; `navigating` is missing |
| `outcomes` 4 | the open state isn't checked again |
| `outcomes` 5 | `invalid` events are ignored |
| `outcomes` 6 | a dialog request fails |
| `outcomes` 7 | a dialog request whose method changed is sent |
| `outcomes` 8 | a cancelled request is a success; `defaultPrevented` isn't read; a cancel at `before:request` is a success |
| `outcomes` 9 | dropped is a success; the outcome ignores the request that got through |
| `outcomes` 10 | a request is dropped without waiting for the queue to empty |
| `answers` 1 | htmx's timeout is read as aborted |
| `answers` 2 | aborted is `not-done` |
| `answers` 3 | network is `not-done` |
| `answers` 4 | a 4xx is a success; a 5xx is `not-done`; later steps run |
| `answers` 5 | no `fields` |
| `answers` 6 | a swap that threw is a success |
| `warnings` 1 | the step waits for the stream's end; no warning; multipart isn't a stream |
| `warnings` 2, 3 | `detached` is missing; any target gone afterwards is `detached` |
| `warnings` 4 | no `not-swapped`; a cancelled `before:swap` isn't read; `HX-Location` gives `not-swapped` |
| `warnings` 5, 6 | a follow-up fails the step; it gives no warning; the code is missing from the message; a refused one gives no warning |
| `waits` 1–5 | linked requests end when the headers arrive |
| `waits` 3, 4 | a delay or a throttle isn't waited for |
| `waits` 5, 6 | no follow-up window |
| `waits` 7 | rule 2 is dropped; every request during a step is linked |
| `waits` 8 | polls are linked |
| `waits` 9, 11 | no wait for the queue; `busy` is never given; `this` and the selector are ignored |
| `navigation` 1, 2 | `HX-Redirect` and `HX-Refresh` aren't navigation |
| `navigation` 3 | no `stopped`; later steps run; queued calls aren't aborted |
| `navigation` 4 | a fragment, a dialog, and a prevented or boosted link count as navigation |
| `navigation` 5 | the queue isn't emptied on `pageshow`; the question's signal isn't aborted; `waitingFor` keeps the question |
| `navigation` 6 | the running call isn't stopped; a sent request is forgotten instead of staying late |

## Added by the review fixes

Each check below was added in 5447e1e. The case passed the copy before the check and failed it after, except
`waits` 10, which is new.

| Case | Broken in the copy |
|---|---|
| `outcomes` 2, 3 | a call that ends in navigation always has `stopped` |
| `answers` 4 | `approvedBy` is `null`; `followUp` is `false`; `origin` is always given |
| `warnings` 3 | `warnings` is `[]` when there are none |
| `warnings` 6 | the requests in a result have no `method` |
| `waits` 2, 4 | the requests in a result have no `status`; nor a `method` |
| `waits` 3, 7 | `followUp` is `false` instead of absent |
| `waits` 10 | a control says `busy` only with `hx-sync`. `waits` 9 still passes this copy |
| `waits` 11 | the requests in a result have no `method` |
| `navigation` 5 | the requests in a result have no `method` |

## Changed since the proof

- `waits` 10 is new in 5447e1e, so the report's `waits` 10 is 11 above.
- `navigation` 2 now pushes a URL with an earlier press, so the reload waits at a gate. Before, the result raced the
  reload. A copy that ignores `HX-Refresh` fails the new case.
- `navigation` 6 no longer requires `code: null` on a late event that succeeded, since §4.6 doesn't say null rather
  than absent. Neither of its copies is about `code`, so both should still fail. That is inference: they weren't run
  again.

## Not proven, or not checked

- `waits` 2 (`hx-disable`) is proved only by the copy where linked requests end at the headers. Removing just the
  microtask after `finally:request` was never caught.
- The poll case (`slow`) needs the step's request to reach the server between two polls, two seconds apart.
- The navigation case with a queued call answers `/next` with a download, since while a navigation is pending, every
  later look at the page hangs. It was checked in Edge only.
- The format can't yet express: an extension hook that returns false or throws, and a listener that sets
  `detail.cancelled` (parts of §9.4's table); a look at the DOM, for the settle half of §9.3; and reading a call's
  result across a real navigation.
- Left out as later work: a `js:` action that succeeds without a request; a control that shows a request and makes none
  (`no-request`); `pageshow` with `persisted` forgetting the page's own question.
