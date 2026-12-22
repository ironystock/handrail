# How the conformance cases were checked

A passing case proves nothing about itself. So each was also run against a copy of `client/hx-handrail.js` with the
rule it checks broken, and failed at the expectation meant to catch it, or, where a page says so, earlier. The copies
were made outside the repo and aren't kept. This page and those [below](#the-rest-of-the-cases) say what was broken in
them.

## The first cases: `config`, `registry`, `results`, `waiting`, `webmcp`

On 2026-12-17 every case passed against `client/hx-handrail.js` and `hx-handrail.min.js` (0.1.1), in Edge
158.0.4370.61 and in Playwright's Chromium headless shell 160.0.8195.19. Only the cases for a MUST of §20 were run
against broken copies:

| Case (file) | Rule broken |
|---|---|
| back/forward cache drops a waiting late request (`waiting`) | `startAfresh` no longer drops held requests |
| validation that fails after a delay (`waiting`) | `invalid` events after the dispatch are no longer recorded |
| the owner noted when the request is configured (`waiting`) | `link.owner` reads `ctx.sourceElement` live |
| close and toggle on a removed element (`waiting`) | the late-event listener goes on `window`, not the element |
| WebMCP's settings win, two open windows (`webmcp`) | `openWindow` takes the newest link |
| WebMCP's settings win, two recent steps (`webmcp`) | rule 5 takes the newest step |
| a result that isn't ASCII (`results`) | the printable-ASCII test is gone |
| `Infinity` (`config`) | `configured` no longer tests `Number.isFinite` |
| `NaN` (`config`) | `configured` takes any number not `<= 0` |
| pressing keeps the focus (`waiting`) | `press` calls `focus()` before `click()` |
| refs on 2,000 rows; a label changed 10,000 times (`registry`) | refs are forgotten whether or not they match a control |
| sections on 1,000 cards (`registry`) | the heading search starts one heading too early |

With `Infinity`, only `limit` showed the break: the client caps timers at 2^31 - 1 ms, so a `timeout` of `Infinity`
behaves as no timeout, and telling that from the default would take a request held for more than 30 seconds.

## Controls, names, the header and `busy`

On 2026-12-21 these passed against the client of 0.1.2, in the same three ways: Edge, the minified file in Edge, and
Playwright's Chromium. The numbers are the cases' places in their file. A semicolon separates copies, each with one
break.

### `busy` and `busy-until` (§10.5)

| Case | Broken in the copy |
|---|---|
| `busy` 1 | new calls queue; a held question isn't counted; `waitingFor` leaves it out |
| `busy` 2 | a question before the dispatch isn't counted |
| `busy` 3 | the running call's next step goes on; a queued call waits for the answer |
| `busy` 4, 5, 6 | a wait for a queue ignores the page's question; the person's; an `allow` that is deciding |
| `busy-until` 1 | the queue holds 21; it holds 19 |
| `busy-until` 2 | an `allow` that is deciding isn't counted for the step; nor for its request |
| `busy-until` 3 | the page's question is never counted; never ends when the request is sent; never ends when it is dropped |
| `busy-until` 4 | the page's question doesn't end when its request is aborted |

### `kinds`, `visible` and `modal` (§5.1, §5.2)

| Case | Broken in the copy, among others |
|---|---|
| `kinds` 1, 2, 3 | a file field gets `set`; any role counts; SVG elements are listed |
| `kinds` 4, 5, 6 | shadow roots are entered; any trigger counts; a click elsewhere counts; `from:body` doesn't; an ignored element is an action |
| `kinds` 7, 8 | the form owner is ignored; the box nearest the first button gives the label |
| `visible` 1, 2 | visibility isn't checked; `aria-hidden` is ignored; only an ancestor's counts |
| `visible` 3, 4 | `aria-disabled` is ignored; an inert control can be used; a control's own `disabled` is ignored, added in 5447e1e |
| `modal` 1, 2, 3 | controls behind it are listed; any open dialog is modal; inertness passes into the dialog |
| `modal` 4, 5, 6 | the last in the document wins; a hidden dialog is named; its controls read as `unreachable` |
| `modal` 7, 8, 9 | a hidden one counts only on top; an unrendered one is named; `:modal` alone is used |

### `labels`, `descriptions` and `request-text` (§5.3, §5.4, §5.6)

| Case | Broken in the copy, among others |
|---|---|
| `labels` 1, 2, 3 | `aria-label` comes first; no words for Submit and Reset; a form is named by its text |
| `labels` 4, 5, 6 | secret text is read; direction characters stay; labels are cut at 121 |
| `labels` 7, 8 | `th` is ignored; a control's text is part of the row's |
| `labels` 9, 10 | headings come before regions; a neighbour's heading counts |
| `descriptions` 1, 2, 3 | `confirm` is missing; `name` is always given; a toggle gives its attribute |
| `descriptions` 4, 5, 6 | a disabled optgroup is ignored; 21 options are listed; `required` is missing |
| `descriptions` 7, 8 | `aria-invalid` is ignored; `aria-describedby` comes first |
| `request-text` 1, 2 | the query is shown; `formaction` is ignored |
| `request-text` 3, 4 | a field has none; a link to a fragment has one |

### `naming` and `naming-errors` (§6)

| Case | Broken in the copy |
|---|---|
| `naming` 1, 2 | a ref is taken with another name; a missing, malformed or non-text name is taken |
| `naming` 3 | case; marks; compatibility forms; letters outside ASCII; `_`; `ß`; punctuation |
| `naming` 4 | two names that normalize to nothing are equal; all dashes are one; no trimming |
| `naming` 5, 6 | `press`, `follow` or `submit` takes words; `set`, `open` or `close` doesn't; an exact name doesn't win; parts of words or any order match |
| `naming` 7 | `expect` takes the wrong looseness for a value, for each state, or for neither |
| `naming` 8, 9 | cells are ignored; a mention is enough; a section must be exact, or matches parts of words; a kind is ignored, or matches by its start |
| `naming-errors` 1, 2 | no cap; a wrong count; dead refs; the first is taken; the only enabled one is taken |
| `naming-errors` 3, 4 | 11 near matches; document order; dead refs; tabs or details are left out; open ones are listed; the client opens them |
| `naming-errors` 5, 6 | a hidden match shows in the message, the place, `near`, `closed` or another verb's error; a hidden twin is listed |
| `naming-errors` 7 | `not-found` instead; the verb isn't checked for a ref; setting a file is `unsupported` |

### `headers` (§12)

| Case | Broken in the copy |
|---|---|
| 1, 2 | missing for each method in turn; missing on a boosted link or form; sent for a person |
| 3, 4 | the client also fetches the link, or the form, with the header. No break of one line sends it on a native request |
| 5 | only some spellings of the element's own header are removed; a person's stays |
| 6, 7 | lost while the request waits; stays with the element; a person's request behind a step's gets it |

## The rest of the cases

On 2026-12-21, 223 more cases were added, so there are 324. They were written in seven groups, and each group's page
says what its cases passed against, what was broken in each copy, and what no copy reached:

| Page | Case files | Cases |
|---|---|---|
| [Publishing and named tools](checked/publishing.md) | `publish`, `publish-calls`, `named`, `named-unpublished`, `named-calls`, `named-publish` | 23 |
| [Refs and verbs](checked/refs-verbs.md) | `refs`, `refs-swaps`, `verbs`, `expect`, `fields`, `submit` | 31 |
| [Outcomes, waits and navigation](checked/outcomes-waits.md) | `outcomes`, `answers`, `warnings`, `waits`, `navigation` | 39 |
| [Late requests, time, marks and secrets](checked/late-marks-secrets.md) | `late`, `time`, `marks`, `secrets`, `secret-acts`, `secret-text`, `secret-requests` | 33 |
| [Asking a person, and holds](checked/asking.md) | `confirm`, `confirm-marks`, `questions`, `entries`, `hold`, `hold-set` | 32 |
| [Native actions, `allow` and `'approve'`](checked/native-allow.md) | `native`, `native-controls`, `backstop`, `allow`, `allow-answers`, `approve`, `approve-webmcp` | 34 |
| [The page tools, results and order](checked/tools-results-order.md) | `tools`, `tools-query`, `results-shape`, `results-entries`, `order`, `order-recheck` | 31 |

Two reviews then compared the client's own tests with the cases. Their fixes, in 5447e1e, added checks, each shown to
catch a copy that the case passed before, and loosened some that asked more than the spec says. They also deleted one
case and added one. The pages list both, and say where a proof rests on a check that changed. After the fixes, the 129
cases in the 22 files they changed passed three runs in a row in Edge, and one each in Playwright's Chromium and
against `hx-handrail.min.js`. All 324 cases then passed in Edge, in Playwright's Chromium, and
against the minified file in Edge.
