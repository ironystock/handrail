# Checked: publishing and named tools (§13, §14)

Part of [How the conformance cases were checked](../CHECKED.md). The cases are in `publish`, `publish-calls`, `named`,
`named-unpublished`, `named-calls` and `named-publish`, all `level-2`, against the stand-in `document.modelContext`.
Passing with the stand-in says nothing about what a browser supports.

On 2026-12-21 these cases passed against `client/hx-handrail.js` of 0.1.2: five runs in a row, one run against
`hx-handrail.min.js`, and one through `node --test`. The report doesn't name the browser; the runner's default is Edge.
After the review fixes of 5447e1e, the 129 cases in the 22 files they changed passed three runs in a row in Edge, and
one each in Playwright's Chromium and against the minified file. All 324 cases then passed in Edge.

The numbers are the cases' places in their file today, counted from 1. A semicolon separates copies, each with one
break.

| Case | Broken in the copy |
|---|---|
| `publish` 1–4 | `snapshot` registers a tool; any `allow` but `undefined` passes; no `modelContext` throws; the query hint flips, or a description changes |
| `publish` 5 | `page` is ignored; `named` is ignored; named tools are registered at the next look |
| `publish` 6, 7 | no "already published" check, or `unpublish` keeps it; nothing is withdrawn on a failure, or nothing rejects |
| `publish-calls` 1–4 | `execute` rejects on null; a rule that throws permits; `via` becomes `page`; the signal is dropped; the newest rule is used mid-call, or `unpublish` ends running calls |
| `named` 1 | group or select enums use labels; no `maxLength`; a file field is kept; no `title`; no `aria-description` |
| `named` 2, 3 | the rule isn't given `tool`; numbers are changed; unknown keys are taken; no enum check; no required check |
| `named-unpublished` 1 | `handrail_` names are allowed; no description is needed; twins outside rows are allowed; checkboxes with the same value; `hx-ignore` is ignored; a `row` field is allowed |
| `named-unpublished` 2 | secret isn't checked; the `hx-handrail:hidden` mark is ignored; a hidden submitter is allowed; a required private field is allowed |
| `named-calls` 1 | rows match by substring; a single row isn't required |
| `named-calls` 2, 3 | the tool and its steps are worked out when the call arrives, not when it begins |
| `named-calls` 4 | the tool is looked up before `busy`; the row is resolved before `busy`; `aborted` is checked after the tool |
| `named-publish` 1–3 | every tool is registered again; no look after `finally:swap`; a taken name withdraws the rest, or rejects `publish`; a confirm counts as read-only; only the first owner's request counts; `untrustedContentHint` is false |

## Changed since the proof

- The case "where `waitForToolsUntil` exists, publish should hand it the registration" was `publish` 6. It checked a
  SHOULD as pass or fail, so 5447e1e deleted it. Its copy, "`waitForToolsUntil` is skipped", now proves nothing. The
  report's `publish` 7 and 8 are 6 and 7 above.
- `publish` 4 reads the definitions by their place in `tools`. When it was written the spec didn't fix that order.
  §4.5 now does: the three page tools first, in §7's order, then the named tools (319194c).

## Not proven, or not checked

- Removing only the tool-level hidden check wasn't caught. The client drops hidden controls elsewhere anyway, so the
  tool with the `hidden` attribute has no break of its own.
- When a page tool's registration is rejected, §13 says to reject "naming the tool", but names no member for it. So
  `publish` 7 checks only that it rejects, and `publish` 6 can't tell "already published" from another error.
- A call to a row that doesn't match is checked only as `ok: false` and `not-done`. Its code is a departure.
- §13 now says a `publish` that answered `{ supported: false }` answers the same way again (319194c). No case checks it.
- Not checkable with the format as it is: console warnings, `exposedTo`, never falling back to
  `navigator.modelContext`, an `execute` called after `unpublish`, and a list with gaps, which JSON can't hold.
- `look: tools` gives `waited` only as a count.
