# Checked: late requests, time, marks and secrets (§9.1, §9.5, §10.1, §10.2)

Part of [How the conformance cases were checked](../CHECKED.md). The cases are in `late`, `time`, `marks`, `secrets`,
`secret-acts`, `secret-text` and `secret-requests`.

On 2026-12-21 these cases passed against `client/hx-handrail.js` of 0.1.2: five runs in a row, and one run against
`hx-handrail.min.js`. The report doesn't name the browser; the runner's default is Edge. After the review fixes of
5447e1e, the 129 cases in the 22 files they changed passed three runs in a row in Edge, and one each in Playwright's
Chromium and against the minified file. All 324 cases then passed in Edge.

The numbers are the cases' places in their file today, counted from 1. A semicolon separates copies, each with one
break.

| Case | Broken in the copy |
|---|---|
| `late` 1 | the follow-up window is ignored |
| `late` 2 | device events aren't the person's |
| `late` 3 | a person's change isn't the person's |
| `late` 4 | a script's click and submit count as the person's |
| `late` 5 | dialog state changes in the window are ignored; `beforetoggle` isn't recorded |
| `late` 6 | the call's settings are read live |
| `time` 1 | a sent request is reported `not-done`; a timeout aborts requests; `step.closed` is never set |
| `time` 2 | an unsent request is reported `unknown` |
| `time` 3 | pending follow-ups fail the step |
| `time` 4 | the clock isn't paused while a person is asked |
| `time` 5 | a queued call runs anyway; a running call goes on; an abort cancels sent requests |
| `marks` 1 | no prefix; no `:inherited`; no ancestor; the value `"false"` isn't a mark |
| `marks` 2 | no `metaCharacter` |
| `marks` 3 | marks are cached |
| `marks` 4 | the not-found hint says something is hidden |
| `marks` 5 | the form owner is ignored; a hidden default button keeps `do` |
| `marks` 6 | a hidden request path is shown; hidden confirm words are shown |
| `secrets` 1 | no `cc-` tokens; the form owner is ignored; an empty field shows `[secret]` |
| `secrets` 2 | a secret is forgotten; the mutation observer is off |
| `secrets` 3 | no memory by name |
| `secrets` 4 | the field's key ignores the form; it ignores the action |
| `secrets` 5 | secret options are searched |
| `secret-acts` 1 | `unchanged` on a secret |
| `secret-acts` 2 | toggles can be set; compared before refusing; `filled` allowed; `value` allowed; `invalid` shown |
| `secret-acts` 3 | choices can be set; options are listed; a secret option keeps its words; a secret chosen option is shown |
| `secret-text` 1 | secret regions are readable; the form owner is ignored; `aria-describedby` is read raw; live text is read raw; the description path is shown |
| `secret-text` 2 | the path is shown; entries are unmasked; values are raw |
| `secret-requests` 1 | the description path; the result path; the origin is dropped |
| `secret-requests` 2, 3 | navigating gives the full URL |
| `secret-requests` 4 | `hx-vals` and the query are shown; the agent is given entries |
| `secret-requests` 5 | what the page wrote is masked |
| `secret-requests` 6 | confirm words are shown; `waitingFor` gets the page's words |

## Added by the review fixes

Each check below was added in 5447e1e. The case passed the copy before the check and failed it after.

| Case | Broken in the copy |
|---|---|
| `late` 5 | `followUp` is `false` instead of absent; the request on `/toggled` is marked as a follow-up |
| `marks` 6 | a declined press tells the agent the hidden words |

## Changed since the proof

- `late` 1's follow-up now has a delay of 500 ms instead of 150, so the step ends before it on a busy machine. The fixer
  couldn't prove the delay: it is still a time window, and a step that took more than about 500 ms to end would fail.
- `secret-text` 1 no longer expects the messages to be `["Code:"]`, since §7.1 doesn't say how a region whose text is
  all secret is listed. A copy that lists empty regions now passes, as it should. `$lacks "hunter2"` still covers the
  whole snapshot, so the copy that reads live text raw should still fail. That is inference from that copy's change:
  it wasn't run again.

## Not proven, or not checked

- No copy reached three checks: `allow` getting the hidden path (`marks` 6), `data-agent-*` and the empty mark
  (`marks` 1), and the `$lacks` in the error of `secret-acts` 3.
- `time` 4 waits 1.5 s and is marked `slow`. `time` 2 waits about a second and isn't; it depends only on the order of its
  timers. `late` 6 and `time` 3 need the first request to finish inside a 1,000 ms timeout. `late` 5 needs the dialog's
  `close` within the client's one second, a departure.
- The agent's own sentence for hidden words, and `[secret]` as a hidden path: only that the words and path are absent
  is checked.
- The format can't yet express a script-sent `InputEvent` (`trigger` sends a `CustomEvent`), or a read in the same task
  as a page action.
- Left out, as departures or because the spec doesn't state them: the `:append` spellings; the colon still counting with
  a `metaCharacter`; a secret field that isn't sent hiding the values of its name; `js:` in `hx-vals`, which the CSP
  blocks; the "may still succeed" wording; upper-case autocomplete tokens; morph swaps; a field with no form under the
  swap rule.
- Left out as later work: a request on `hashchange`, scroll or a transition that a step causes; a marked owner that a
  script sets off after its own timer; the owner's request while a step's event waits in a delay; a JSON body shown key
  by key.
- The cases take a form's `hx-post` as its "action URL", and assume that a marked element's own `aria-label` is still
  read. The spec says neither.
