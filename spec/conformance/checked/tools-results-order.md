# Checked: the page tools, results and the order of checks (§7, §11, §10.5, §4.6)

Part of [How the conformance cases were checked](../CHECKED.md). The cases are in `tools`, `tools-query`,
`results-shape`, `results-entries`, `order` and `order-recheck`. `order` 7 is `level-2`, against the stand-in
`document.modelContext`.

On 2026-12-21 these cases passed against `client/hx-handrail.js` of 0.1.2: five runs in a row in Edge, one run against
`hx-handrail.min.js`, and one through `node --test`. The review fixes of 5447e1e changed none of these files; all 324
cases passed in Edge after them.

The numbers are the cases' places in their file today, counted from 1. A semicolon separates copies, each with one
break.

| Case | Broken in the copy |
|---|---|
| `tools` 1 | `from` lost its minimum; `additionalProperties` is renamed; `spec` is 2 |
| `tools` 2 | `url` keeps the query (`results-entries` 2 catches it too); `title` isn't the document's |
| `tools` 3 | 11 messages are kept; they are cut at 501; hidden regions are read |
| `tools-query` 1 | every cell is searched; the kind is ignored; options aren't searched |
| `tools-query` 2 | pages of 40; `next` is never null |
| `tools-query` 3 | the matched option past 20 is left out |
| `tools-query` 4 | a negative `from` is accepted; text of any length is accepted |
| `results-shape` 1 | 51 steps are accepted; an unknown member is accepted; an error for the whole call names step 1; a signal that isn't an `AbortSignal` is ignored |
| `results-shape` 2 | only step 1 is checked first; `absent` with a `value` is accepted; a name of any length is accepted |
| `results-shape` 3 | the limits are set to 10,001 and 9,999 characters; and to 1,001 and 999 values |
| `results-shape` 4 | `snapshot` accepts input; an aborted signal is ignored; `call` throws for an unknown name |
| `results-entries` 1 | the entry's control has `request`; a step that failed before dispatch has an entry; a failure drops the earlier steps; the path keeps the query; the message is unquoted |
| `results-entries` 2 | every control counts as new; `gone` keeps a ref; no form values; old messages are repeated |
| `results-entries` 3 | no count past 20 |
| `order` 1 | the last in runs first; calls run together |
| `order` 2 | `allow` is asked about a control that doesn't fit |
| `order` 3 | a refusal is ignored |
| `order` 4 | the person is asked before `allow` |
| `order` 5 | cancelling `before:step` is ignored |
| `order` 6 | `after:step` and `after:act` are always ok; `before:step`'s control is null |
| `order` 7 | `via` is always `page` |
| `order-recheck` 1 to 8 | the re-check at step 9 is removed |
| `order-recheck` 9, 10 | marks are read once, before `before:step` |

## Not proven, or not checked

- The fingerprint comparison at step 9 has no proof of its own. Removing it alone wasn't caught, because
  `order-recheck` 5 and 6 name the control by ref. All eight re-check cases rest on removing the whole step-9 check.
- `tools` 1 takes the three definitions in any order. §4.5 now fixes the order of `tools`: the three page tools first,
  in §7's order, then the named tools (319194c). `publish` 4 checks the page tools' order, on a page without
  named tools; no case checks that named tools come after them.
- The format can't yet express: an exact object match, so an extra member, or a `properties` that isn't empty, still
  passes; a "fresh array"; a listener that cancels only one control's step; uniqueness across steps; and input that
  JSON can't hold.
- Left out because the spec doesn't state them: the code an unknown tool name gives (`results-shape` 4 checks only that
  `call` resolves); `after:step` for a cancelled step, a departure; `error.step` for a malformed step; `total` and `next`
  on a bad query; `code` on a successful `after:step`; how `messages` treats whitespace, nested regions and
  `aria-live="off"`; the order of query results; whether a value that is too long is `invalid` before earlier steps run;
  the native `<details>` part of a mark that appears at `before:step`; a `value` or `state` on a verb that takes none.
- `results-shape` 1 and 2 count `absent` with a `value` as part of the shape, so it is a `bad-call` before any step
  runs. That is a reading of §10.5 step 1 with §8.7.
