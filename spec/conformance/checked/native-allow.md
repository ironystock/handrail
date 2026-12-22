# Checked: native actions, the backstop, `allow` and `'approve'` (§10.3, §10.4)

Part of [How the conformance cases were checked](../CHECKED.md). The cases are in `native`, `native-controls`,
`backstop`, `allow`, `allow-answers`, `approve` and `approve-webmcp`. Those in `approve-webmcp` are `level-2`, against
the stand-in `document.modelContext`.

On 2026-12-21 these cases passed against `client/hx-handrail.js` of 0.1.2: five runs in a row and one run against
`hx-handrail.min.js`, in Edge, through `node --test`. After the review fixes of 5447e1e, the 129 cases in the 22 files
they changed passed three runs in a row in Edge, and one each in Playwright's Chromium and against the minified file.
All 324 cases then passed in Edge.

The numbers are the cases' places in their file today, counted from 1. A semicolon separates copies, each with one
break.

| Case | Broken in the copy |
|---|---|
| `native` 1 | nothing is asked before dispatch |
| `native` 2 | `formaction` is ignored |
| `native` 3 | what the person was shown isn't compared |
| `native` 4 | what they weren't shown isn't compared: the full URL in the re-check, in the guard and in the fingerprint, and the submitter's value, all in one copy |
| `native` 5 | a re-rendered control counts as changed |
| `native-controls` 1 | only press and submit are asked |
| `native-controls` 2 | a link to a fragment counts as navigation |
| `native-controls` 3 | a boosted link is asked about as a direct action |
| `backstop` 1 | marks are ignored |
| `backstop` 2 | `allow` is ignored |
| `backstop` 3 | everything is stopped |
| `backstop` 4 | a click on another marked control isn't prevented |
| `allow` 1 | `allow` is asked about `expect` |
| `allow` 2 | the request's question has no `sentence` |
| `allow` 3 | a native action's question has no `request` |
| `allow` 4 | a refused step is dispatched |
| `allow` 5 | requests aren't put to `allow` |
| `allow-answers` 1 | any truthy answer permits |
| `allow-answers` 2 | a throw permits |
| `allow-answers` 3 | no time limit |
| `allow-answers` 4 | the time in `allow` counts toward the step |
| `allow-answers` 5 | an abort is ignored while the rule decides |
| `allow-answers` 6 | an abort doesn't drop the held request, broken in both places that drop it |
| `approve` 1 | `'approve'` is ignored for requests |
| `approve` 2 | the step's `'approve'` carries over to its request |
| `approve` 3 | no opt-in is needed |
| `approve` 4 | setting `allow` keeps `ruleApproval`; `true` approves without a handler |
| `approve` 5 | one `'approve'` covers all requests |
| `approve` 6 | a direct action isn't approved by the rule |
| `approve` 7 | a rule's approval isn't compared, at either point |
| `approve` 8 | `'approve'` overrides a decline |
| `approve-webmcp` 1 | the published rule is asked first |
| `approve-webmcp` 2, 3 | `'approve'` answers through WebMCP |

`native` 4 and `allow-answers` 6 needed a break in more than one place, because the client enforces those rules in
more than one place. `native` 4 also changes the fragment (`/pay#then`): a change to the query is shown to the person as
an entry, so only the fragment tests the comparison of what wasn't shown.

## Added by the review fixes

Each check below was added in 5447e1e. The case passed the copy before the check and failed it after.

| Case | Broken in the copy |
|---|---|
| `native` 1 | `origin` is always given |
| `native` 2 | `origin` is always given; `setByAgent` is `false` instead of absent |
| `allow` 3 | `origin` is always given; `setByAgent` is `false` instead of absent |
| `approve` 5 | a request covered only by `hx-confirm` gets the client's own sentence, not its words |
| `approve` 7 | only the address is compared, not the body |
| `approve-webmcp` 3 | the requests in a result have no `status`; nor a `method` |

## Changed since the proof

- `backstop` 4 checked that `#b`'s own click listener didn't run. §10.3 says only that the click is prevented, and a
  `type="button"` has no default action, so 5447e1e dropped that check. A copy whose click reaches the listeners and is
  then prevented now passes, as it should. The batch's copy turns the whole guard off, so the checkbox would still be
  ticked and the case should still fail. That is inference from the copy: it wasn't run again.
- `approve` 5's sentence `"B?"` is inference from §10.3, which doesn't say what the sentence is when only `hx-confirm`
  covers the request. It matches the existing `window.confirm` case.

## Not proven, or not checked

- `allow-answers` 4 has one time window: the rule decides after 700 ms and the step's `timeout` is 500 ms, so the step's
  own request must come back within 500 ms. It passed every run, but a heavily loaded machine could fail it.
- The format can't check that an `allow` that runs out of time is told through its signal. §10.4 doesn't require it.
- Left out because the spec doesn't fix them: the order of entries; the sentence for a `<details>` with an empty mark;
  a `submitter` on a press of a submit button.
- Left out as later work: `once`, `passive` and `from:` asked before dispatch as well; a late native action that is
  stopped, reported as an event; `form.submit()` on a marked form, which needs `navigation-source`; a native form
  compared again as it is submitted.
- Not checkable without another shared script: `js:` actions asked before dispatch, and needing an answer at once; and
  `hx-ws:send`, one yes for one message.
