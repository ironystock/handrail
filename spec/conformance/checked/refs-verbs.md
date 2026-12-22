# Checked: refs and verbs (§5.5, §8)

Part of [How the conformance cases were checked](../CHECKED.md). The cases are in `refs`, `refs-swaps`, `verbs`,
`expect`, `fields` and `submit`.

On 2026-12-21 these cases passed against `client/hx-handrail.js` of 0.1.2: five runs in a row in Edge, one run against
`hx-handrail.min.js`, and one through `node --test`. After the review fixes of 5447e1e, the 129 cases in the 22 files
they changed passed three runs in a row in Edge, and one each in Playwright's Chromium and against the minified file.
All 324 cases then passed in Edge.

The numbers are the cases' places in their file today, counted from 1. A semicolon separates copies, each with one
break.

| Case | Broken in the copy |
|---|---|
| `refs` 1 | a changed element keeps its old ref string; refs get a fifth character that isn't a letter or digit |
| `refs` 2 | `hx-vals`, the row id or hidden inputs are left out of the fingerprint; the fingerprint leaks into the error |
| `refs` 3 | a typed value counts; hidden inputs in other rows count; those outside a row count |
| `refs` 4 | a hidden or unrendered control gives `changed` |
| `refs` 5 | refs are looked up by number only |
| `refs` 6 | the check for a label shaped like a ref is gone for steps, for `expect absent`, and for `query` |
| `refs-swaps` 1 | a changed ref follows its fingerprint to another element |
| `refs-swaps` 2 | refs never move |
| `refs-swaps` 3 | a radio group's ref never moves |
| `refs-swaps` 4 | a twin seen while the first was hidden doesn't count; a twin that came later doesn't count |
| `verbs` 1 | `aria-disabled` counts only on buttons |
| `verbs` 2 | elements with a role aren't clicked |
| `verbs` 3 | what the click activates is ignored |
| `verbs` 4 | press skips follow's refusals |
| `verbs` 5 | `javascript:` is allowed; `download` is allowed |
| `verbs` 6 | no `unchanged` check; no `requestClose()` or `close()` |
| `verbs` 7 | an open or close that the page cancels isn't refused |
| `expect` 1 | options match by value only |
| `expect` 2 | `absent` with `value` is accepted; `absent` holds when two controls match |
| `expect` 3 | no quotes; the full label without the cut |
| `fields` 1 | `change` before `input`; `change` doesn't bubble |
| `fields` 2 | the value is matched before the label; a checkbox is set without a click |
| `fields` 3 | `maxlength`, `max`, or a disabled option isn't checked |
| `fields` 4 | the old value isn't put back; the events are sent before the rejection |
| `fields` 5 | a reformatted value counts as `rejected` |
| `fields` 6 | toggles are never `unchanged`; events are sent on `unchanged` |
| `submit` 1 | no click on the submitter |
| `submit` 2 | the submitter's `disabled` is ignored; a form with a hidden submitter keeps `do` |
| `submit` 3 | `formtarget` is ignored |
| `submit` 4 | `<base target>` is ignored |
| `submit` 5 | validation is added for press; and for submit |

## Added by the review fixes

Each check below was added in 5447e1e. The case passed the copy before the check and failed it after.

| Case | Broken in the copy |
|---|---|
| `verbs` 6 | the requests in a result have no `status`; `not-found` has the outcome `unknown` |
| `fields` 4 | `set` dispatches `focusin`; `set` dispatches `click` |
| `submit` 5 | the requests in a result have no `status`; nor a `method` |

## Changed since the proof

- `refs` 2 no longer requires that the error leave out the word `hx-vals`: §5.5 forbids returning the parts, not
  naming one. A copy whose error names the attribute now passes, as it should. The values themselves are still
  checked, so the copy that leaks the fingerprint should still fail. That is inference from the case: the copy wasn't
  run again.
- The case that checks a ref from another document loads the runner's scripts in a route's body. FORMAT.md now says a
  route may do that (319194c).

## Not proven, or not checked

- The 120-character cut is half proven. Labels are cut at 120 before they reach a message, so removing the cut from the
  quoting alone isn't caught. `expect` 3 catches only a client that also puts the uncut label in the message.
- The spec names no member for the control that `changed` and `expect-failed` give, or for a wrong option's list. Only
  the code is checked.
- The dialog half of "the page cancels" needs a browser whose `requestClose()` can be cancelled. No requirement names
  that.
- The fingerprint's kind is checked through a role change, which gives `changed`.
- Left out, as departures or because the spec doesn't state them: a toggle that the page turns back; `absent`
  holding for a gone ref; a `value` or `state` on a verb that takes none; a `bad-call` for a value of the wrong type;
  `aria-readonly`; a range's built-in limits; `<base target>` for links; a press on a label whose submit button is
  hidden.
