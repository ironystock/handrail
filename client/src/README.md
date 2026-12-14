# Client source

`build.mjs` joins these files in order into one function, `../hx-handrail.js`. They are fragments, not modules: they share
one scope, and nothing may be imported or exported. Numbers have gaps. The act side goes between 60 and 99.

| File | What it holds | Spec |
|---|---|---|
| `10-state.js` | shared state, `configured`, `onStart`, `onHook`, `later`, `members` | §4.4 |
| `12-text.js` | cleaning, matching, and `readText`, the only function that reads page text | §5.3, §6.2 |
| `14-marks.js` | `hasMark`, `markedBy`, `markValue`, `isHidden` | §4.3, §10.1 |
| `16-secrets.js` | `isSecret`, `noteSecrets`, and remembering what was secret | §10.2 |
| `20-htmx.js` | what htmx listens for, and the request a control would make | §5.1, §5.6 |
| `24-visible.js` | rendered, inert, and the modal dialog on top | §5.2 |
| `28-kinds.js` | `kindOf` and the verbs of each kind | §5.1 |
| `32-labels.js` | `labelOf` | §5.3 |
| `36-rows.js` | `rowOf`, `rowMatches`, `sectionOf` | §5.4 |
| `40-confirm.js` | `confirmOf`, the sentence a mark or `hx-confirm` would ask | §5.6, §10.3 |
| `44-page.js` | `readPage`, and the control object | §5 |
| `48-refs.js` | `refFor`, `resolveRef`, `printOf` | §5.5 |
| `52-describe.js` | `describe`, `describeShort`, `valueOf`, `liveMessages` | §5.6, §7.1, §11.1 |
| `56-resolve.js` | `resolveStep`, `whyUnusable`, `fail` | §6, §11.2 |
| `60-tools.js` | `snapshot`, `query`, `use`, `TOOLS` | §4.5, §7 |
| `99-register.js` | registers with htmx, or does nothing at all | §4.2 |

## Two rules

- **Never keep a page or a control across an `await`.** They are one look at the live page. Keep the ref, call `readPage()`
  again and resolve it again. The last check before a dispatch (§10.5 step 9) is `resolveStep({ do, ref })` then
  `whyUnusable`.
- **Read page text with `readText`, and values with `valueOf`.** They are where hidden and secret content is left out.
  `rawValue` is for comparing, and its result must not reach a result, an error, an event, `allow` or a confirm handler.

## What the act side calls

| Call | Gives |
|---|---|
| `resolveStep(step, page?)` | `{ control }`, or for `submit` `{ control, submitter }` with the form and its default button (or `null`), or `{ error }`. It applies §6 and the verb's fit. A file field resolves for `set`, so `set` can answer `needs-person` |
| `whyUnusable(control)` | `null`, or an `{ error }`: `unreachable` or `disabled`. Call it for the submitter too. A read-only field and bad values are for `set` to check |
| `fail(code, message, extra)` | `{ error }` with `outcome: "not-done"`. Use `quote` and `nameOf` for page text in the message |
| `describe(control)`, `describeShort(control)` | the description in §5.6, and the short form in §11.1. Both issue a ref |
| `refFor(control)`, `control.print` | the ref, and the fingerprint. Compare prints, not refs, to work out `appeared` and `gone`. Never return a print |
| `confirmOf(control, verb)`, `confirmMark(control)` | the predicted sentence, and the marked element. The real request still has to be checked when htmx makes it |
| `markedBy(el, mark)`, `isHidden(el)`, `isSecret(el)` | marks covering an element, read now |
| `optionsOf(control)`, `rawValue(control)` | options with their elements, and the true value. Don't list a secret control's options in an error |
| `control.request` | `null`, or `{ owner, live, method, url }`: `live` means htmx sends it. `url` has the query string, so don't return it |
| `listensFor(el, test)`, `isLive(el)` | whether htmx will act on an event that starts at `el`. For likely owners (§9.2), which also include other elements |
| `page.defaultButton(form)`, `page.controlOf(el)` | the form's first submit button, and the control for an element, listed or not |
| `liveMessages()`, `pageUrl()` | for the result's `messages` and `url` |

## Where to plug in

- `onHook('htmx_config_request', fn)` adds an htmx hook. Exceptions are caught for you. Returning `false` returns it to htmx.
- `onStart(fn)` runs once htmx accepts handrail. Add listeners there and nowhere else, because a refused script must do nothing.
- `later.busy = control => boolean` and `later.waitingFor = () => sentence or null` make those members appear.
- `Object.assign(members, { act, call })` adds to `htmx.handrail`, before `99-register.js` freezes it. Push `act`'s definition
  onto `TOOLS`.
- `settings` holds what `use()` was given, with `ruleApproval` already reset when `allow` is set alone.

Tests reach these functions through [`../test/98-expose.js`](../test/98-expose.js), which is joined in for tests only.
