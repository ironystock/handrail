# Client source

`build.mjs` joins these files in order into one function, `../hx-handrail.js`. They are fragments, not modules: they share
one scope, and nothing may be imported or exported. Numbers have gaps. Up to 60 they read
the page, and from 62 they act on it. WebMCP is in 97 and 98; named tools are in 93, 95 and 98.
Files that share a number are joined in name order. A top-level `const` that a file uses as it loads, such as the
limits of `94-shape.js` in the schema of `96-act.js`, must come from an earlier file.

| File | What it holds | Spec |
|---|---|---|
| `10-state.js` | shared state, `configured`, `onStart`, `onHook`, `later`, `members` | §4.4 |
| `12-text.js` | cleaning, matching, and `readText`, the only function that reads page text | §5.3, §6.2 |
| `14-marks.js` | `domOf`, `around`, `hasMark`, `markedBy`, `markValue`, `isHidden` | §4.3, §10.1 |
| `16-secrets.js` | `isSecret`, `noteSecrets`, and remembering what was secret; `makeFieldSet`, for fields that a swap can replace | §10.2 |
| `20-htmx.js` | `hears`, the one check of a trigger against an event; the request a control would make, and `methodOf` | §5.1, §5.6 |
| `24-visible.js` | rendered, inert, and the modal dialog on top | §5.2 |
| `28-kinds.js` | `kindOf` and the verbs of each kind | §5.1 |
| `30-activates.js` | `activatedBy`: what a click really operates, such as a label's button | §8.1 |
| `32-labels.js` | `labelOf` | §5.3 |
| `36-rows.js` | `rowOf`, `rowMatches`, `sectionOf` | §5.4 |
| `40-confirm.js` | `confirmMark`: the mark that covers a control; and `saying`: the sentence, whole and as an agent may read it | §5.6, §10.3 |
| `44-page.js` | `readPage`, and the control object | §5 |
| `48-refs.js` | `refFor`, `resolveRef`, `printOf` | §5.5 |
| `52-describe.js` | `describe`, `describeShort`, `valueOf`, `liveMessages` | §5.6, §7.1, §11.1 |
| `56-resolve.js` | `resolveStep`, `whyUnusable`, `fail` | §6, §11.2 |
| `60-tools.js` | `snapshot`, `query`, `use`, `TOOLS` | §4.5, §7 |
| `62-queues.js` | which htmx queues are occupied, and `changed`, which wakes everything that waits | §9.2 |
| `64-owners.js` | `foresee`: the likely owners of a step's requests, and its direct action | §9.2, §10.3 |
| `65-waits.js` | events that wait in an element's `delay`, `throttle` or `js:` values, or for an hx-ws message | §9.1, §10.3 |
| `66-causes.js` | `causeOf`: which step, if any, caused an event or request | §9.1 |
| `67-moves.js` | the late events of the hash, scrolling, transitions and animations | §9.1 |
| `68-changes.js` | the late `toggle` and `close` events of dialogs, details and popovers | §9.1 |
| `70-links.js` | a link for each request a step caused, its header and its end | §9.1, §12 |
| `72-covers.js` | which confirm covers a request or a direct action; `predict`, which says so beforehand; and the client's own words | §5.6, §10.3 |
| `74-entries.js` | what an htmx request sends, as a person or a rule is shown it | §10.3 |
| `75-direct.js` | what a direct action sends; a request described, and printed to compare later | §10.3 |
| `76-questions.js` | `askRule`, `askPerson`, `whyNotApproved`, `isAsking`, and what was declined | §10.3 to §10.5 |
| `77-guard.js` | judges the real clicks, submits and followed links that a step causes | §10.3 |
| `78-hold.js` | `decide`, `hold`, `approve`, `deny` | §10.3, §10.4 |
| `79-send.js` | the last checks before a request leaves | §10.3 |
| `80-fields.js`, `81-values.js` | what `set` accepts; writing it, and putting it back during a hold | §8.2 |
| `82-verbs.js` | what each verb refuses and does | §8 |
| `83-agents.js` | which fields an agent has set, while the document lasts | §10.3 |
| `84-expect.js` | `expect` | §8.7 |
| `86-outcomes.js` | `outcomeOf`: what became of a request | §9.4 |
| `88-waiting.js` | a step's clock, `until`, and when a step is settled | §9.3, §9.5 |
| `89-leaving.js` | `form.submit()`, the `navigate` event, and WebSocket messages | §9.6, §10.3 |
| `90-steps.js` | `runStep`, the order of checks | §10.5 |
| `91-dispatch.js` | the dispatch itself, and the verdict on the step | §9.3 to §9.6 |
| `92-results.js` | results, errors with a control, and events | §4.6, §11 |
| `93-named.js` | `namedTools`: the definitions of named tools, from the live page, and `warnOnce` | §14.1 to §14.3, §14.5 |
| `94-calls.js` | the queue of calls, cancelling, navigation | §9.5, §9.6 |
| `94-shape.js` | the shape check of a call, and the limits of act | §7.3 |
| `95-invoke.js` | `callTool`: a named tool's input checked, then, when the call begins, run as the steps of an act | §14.2, §14.3 |
| `96-act.js` | `act`, `call` and the definition of `handrail_act` | §4.5, §7.3 |
| `97-publish.js` | `publish`, the one adapter for `document.modelContext`, and `bothRules`, the rule of a call from WebMCP | §10.4, §13 |
| `98-renew.js` | publishing named tools, and registering only those that changed after each response | §14.4 |
| `99-register.js` | registers with htmx, or does nothing at all | §4.2 |

## Rules

- **Never keep a page or a control across an `await`.** They are one look at the live page. Keep the ref, call `readPage()`
  again and resolve it again. The last check before a dispatch (§10.5 step 9) is `resolveStep({ do, ref })` then
  `whyUnusable`.
- **Read page text with `readText`, and values with `valueOf`.** They are where hidden and secret content is left out.
  `rawValue` is for comparing, and its result must not reach a result, an error, an event, `allow` or a confirm handler.
- **Read a DOM member of what may be a form through `domOf`.** A field called `matches` hides `form.matches`.
- **Only `approve` lets a held request go, and `maySend` checks it again.** A request that needed an answer and has none
  is cancelled. Code that throws on the way must end in `deny`.
- **A prediction never lets anything through.** `foresee` and `activatedBy` read the markup for a better question. The
  guard in `77-guard.js` and `prepare` judge the event or request itself.
- **What is described with a confirm is asked about.** A description and `runStep` both get it from `predict`, and the
  request itself is judged by the same `coverOf`. Don't work out a confirm anywhere else.
  [`covers.test.mjs`](../test/covers.test.mjs) crosses every place of a mark with every verb and outcome.
- **A step outlives itself by a second, and its links by as long as they run.** `endStep` drops the page it read. Code that
  runs after a step may use only `step.control.el`, `els` and `acted.el`, and `step.submitter.el`.
- **Nothing may be awaited between the last check in `runStep` and the dispatch.**
- **`via` comes from the client's own code.** `startCall(input, options, via, published, named)` is the only way in. `act` and
  `call` pass `'page'`. Only a published tool's `execute` passes `'webmcp'`, with the rule it was published with, which
  `startCall` joins to the page's as `call.rules.allow`. Every check that asks whether there is a rule therefore sees one.
  So does `named`: only `callTool` passes it. The tool is looked up when the call begins (`beginNamed`), and its name
  makes `set` match options by value and puts `tool` before `allow`.
- **Whatever changes what something waits for calls `changed()`.** A missing call leaves a step waiting for its timeout.

## How a step goes

`runNext` takes a call from the queue, and `runStep` checks each step in the order of §10.5. `dispatch` sets `dispatching`, so
every event and request on the stack belongs to the step. `htmx_config_request` asks `causeOf` about each request, and makes
a link for one that a step caused. A link that needs an answer is held in `htmx_confirm`, decided, then approved or denied.
`end` records how it went. `until` waits until every link of the step has ended, and `conclude` turns them into success,
warnings or an error.

## What the read side offers

| Call | Gives |
|---|---|
| `resolveStep(step, page?)` | `{ control }`, or for `submit` `{ control, submitter }` with the form and its default button (or `null`), or `{ error }`. It applies §6 and the verb's fit. The shape check has seen the naming fields by then, so it doesn't check their types. A file field resolves for `set`, so `set` can answer `needs-person` |
| `whyUnusable(control)` | `null`, or an `{ error }`: `unreachable` or `disabled`. Call it for the submitter too. A read-only field and bad values are for `set` to check |
| `fail(code, message, extra)` | `{ error }` with `outcome: "not-done"`. Use `quote` and `nameOf` for page text in the message |
| `describe(control)`, `describeShort(control)` | the description in §5.6, and the short form in §11.1. Both issue a ref |
| `refFor(control)`, `control.print` | the ref, and the fingerprint. Compare prints, not refs, to work out `appeared` and `gone`. Never return a print |
| `confirmOf(control)`, `confirmMark(control)` | the predicted sentence for an agent to read, and the marked element |
| `markedBy(el, mark)`, `isHidden(el)`, `isSecret(el)` | marks covering an element, read now |
| `optionsOf(control)`, `rawValue(control)` | options with their elements, and the true value. Don't list a secret control's options in an error |
| `control.request` | `null`, or `{ owner, live, method, url }`: `live` means htmx sends it. `url` has the query string, so don't return it |
| `listensFor(el, test)`, `isLive(el)` | whether htmx will act on an event that starts at `el`. For likely owners (§9.2), which also include other elements |
| `page.defaultButton(form)`, `page.controlOf(el)` | the form's first submit button, and the control for an element, listed or not |
| `liveMessages()`, `pageUrl()` | for the result's `messages` and `url` |

## Where to plug in

- `onHook('htmx_config_request', fn)` adds an htmx hook. Exceptions are caught for you. Returning `false` returns it to htmx.
- `onStart(fn)` runs once htmx accepts handrail. Add listeners there and nowhere else, because a refused script must do nothing.
- `later.busy` and `later.waitingFor` are functions that the act side gives the read side.
- `Object.assign(members, { … })` adds to `htmx.handrail`, before `99-register.js` freezes it. A tool's definition goes onto
  `TOOLS`, and `call` in `96-act.js` runs it by name.
- `settings` holds what `use()` was given, with `ruleApproval` already reset when `allow` is set alone.

Tests reach these functions through [`../test/98-expose.js`](../test/98-expose.js), which is joined in for tests only.
