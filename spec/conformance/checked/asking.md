# Checked: asking a person, and holds (§10.3)

Part of [How the conformance cases were checked](../CHECKED.md). The cases are in `confirm`, `confirm-marks`,
`questions`, `entries`, `hold` and `hold-set`.

On 2026-12-21 these cases passed against `client/hx-handrail.js` of 0.1.2: five runs in a row in Edge, one run against
`hx-handrail.min.js`, and one through `node --test`. After the review fixes of 5447e1e, the 129 cases in the 22 files
they changed passed three runs in a row in Edge, and one each in Playwright's Chromium and against the minified file.
All 324 cases then passed in Edge.

The numbers are the cases' places in their file today, counted from 1. The batch's report counted from 0; they are
moved up by one here. A semicolon separates copies, each with one break.

| Case | Broken in the copy |
|---|---|
| `confirm` 1 | the request is issued at once; `approvedBy` says `rule` |
| `confirm` 2, 3 | `htmx_confirm` lets `window.confirm` and the page's listener run; a person's request doesn't get the page's own confirm |
| `confirm` 4, 5, 6 | any truthy answer is a yes; a throw is `needs-person`; a timeout is `declined`; the handler's signal isn't aborted |
| `confirm` 7 | the predicted confirm isn't checked before dispatch |
| `confirm-marks` 1, 2, 3 | a form covers its fields; a container covers no native press; it covers a native set; a control's mark covers only its own requests; a set's mark reaches every request |
| `confirm-marks` 4, 5, 6 | headers from around the link count; `ping` is ignored; `role="button"` counts as a link; a boost's method is ignored |
| `confirm-marks` 7 | the listener's request isn't covered; the guard forgets a held request, so the link is followed |
| `questions` 1 | the same `hx-confirm` text is added again; the owner's mark comes first; an empty `hx-confirm` asks |
| `questions` 2 to 5 | another radio button's words are used; questions open together; they are asked after a no; an approval is reused; a declined step is asked again; an untrusted `pointerdown` counts; a key doesn't count |
| `entries` 1 to 4 | the query is dropped; no `setByAgent`; the value only; an emptied select is dropped; a field that isn't sent lends its label; unseen characters stay; the origin is dropped |
| `hold` 1 to 5 | `detached` is never set, or always set; a gone target isn't `detached`; the caller's abort doesn't drop the request; `replace` doesn't; no comparison before sending; no step 5 |
| `hold-set` 1 to 4 | the old value isn't put back; putting it back fires events; the person's typing is overwritten; the queued poll isn't cancelled |

Not every copy failed at the check meant to catch it. The copy for `hold-set` 1 that fires events, the one for
`confirm` 3 that lets the page's listener run for a step, and the copies for `questions` 3 to 5 failed only by the
step's 20-second timeout, or at an earlier step.

## Added by the review fixes

Each check below was added in 5447e1e. The case passed the copy before the check and failed it after.

| Case | Broken in the copy |
|---|---|
| `confirm` 1 | `setByAgent` is `false` instead of absent; the question's control has `do`; it has `request`; it has `confirm`; `followUp` is `false` |
| `confirm` 4 | after the first no, a declined request isn't dropped, so its queue isn't freed |
| `hold` 1 | the requests in a result have no `method` |
| `hold-set` 1 | `set` dispatches no `input` |

## Changed since the proof

- `confirm` 7 expected `messages: []`, which is where the batch's copy was caught. §7.1 doesn't say whether an empty
  live region is listed, so it now checks only that the messages lack `click`, `input`, `change` and `submit`. A copy
  that dispatches an `input` before failing as `needs-person` fails the new check. Whether the batch's own copy still
  fails it wasn't run again.
- `confirm` 4 now has a person press all five buttons after the answers that aren't true, and expects all five
  requests, without the header.
- `hold-set` 1: only the `input` marker can be proved apart. Without `change` no request is sent, so the old case
  failed too.

## Not proven, or not checked

- No copy breaks "a later yes does nothing" after a timeout (`confirm` 6), or "a person's own press isn't asked"
  (`confirm` 4).
- `window.confirm` still running for a person's request can't be checked: the runner's browser dismisses the dialog,
  so nothing is sent either way. It needs a step that accepts or watches a native dialog. `confirm` 3 checks the rule
  through the page's own listener instead.
- A press inside the client's own question can't be written: there is no way to put a dialog in the question.
- For a confirm that needs a person before dispatch, only the code is checked; the spec doesn't fix the wording.
- The stale-poll case waits 1,600 ms so that a poll queues during the hold. On a slow machine it can pass without
  one, which proves nothing but doesn't fail falsely. Both poll cases require `slow`.
- Left out as later work: `setByAgent` lasting until the person's own input or a reset; a native set showing the
  option that was found; a question opening no sooner than 500 ms after the last answer.
- The client gives no `submitter` when a step presses a submit button, and the spec doesn't say whether it should. It
  is checked only for `do: submit`.
