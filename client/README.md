# handrail client

The browser side of handrail: one plain script, loaded after htmx 4.0.2. The rules are in
[`spec/spec.md`](../spec/spec.md), a working draft. Nothing here is published, and the version is 0.0.0.

```html
<script src="/js/htmx.min.js"></script>
<script src="/js/hx-handrail.js"></script>
```

Don't `defer` either one. The script has no dependencies and runs under `script-src 'self'`.

## What is built

Level 1 of the spec: reading the page (§5 to §7) and acting on it (§8 to §12). Level 2: publishing the three page tools
to WebMCP (§13), and named tools (§14).

| Member of `htmx.handrail` | What it does |
|---|---|
| `snapshot()` | lists the controls an agent may see, the open modal dialog and the live messages |
| `query(input)` | searches the controls, 50 at a time |
| `act({ steps }, { signal })` | runs up to 50 steps in order, waits for htmx after each, and stops at the first failure |
| `tools` | the definitions of those three tools and of the named tools on the page now, to send to a model |
| `call(name, input, { signal })` | runs one of `tools` by name |
| `use({ allow, confirm, ruleApproval })` | sets the page's rule and its confirm handler |
| `publish({ allow, page, named })` | registers the page tools and the named tools with `document.modelContext`, where there is one |
| `spec`, `version` | the spec version and the release |

`act` never throws. It resolves with what each step did, the requests it made, and an error with a `code` and an
`outcome` when something failed.

```js
htmx.handrail.use({
  allow: ({ request }) => request?.method !== 'DELETE',
  confirm: (about, { signal }) => showMyDialog(about, signal) // a promise of true, or anything else for no
});
const result = await htmx.handrail.act({ steps: [
  { do: 'set', label: 'Project name', value: 'Atlas' },
  { do: 'press', label: 'Save settings' }
] });
```

- **Without a `confirm` handler, anything marked `hx-handrail:confirm` or `hx-confirm` is refused to agents.** The
  script in [`examples/issues`](../examples/issues/static/app.js) has a handler to start from.
- Every request an agent causes carries `HX-Handrail: agent`, except native links and forms. A server can't trust the
  header as proof, only as a claim (§12, §16).
- `htmx:handrail:before:step`, `after:step`, `after:act` and `late` events tell the page what an agent does (§4.6).

### Publishing to WebMCP

Nothing is registered until the page calls `publish`, and its `allow` is required. A call from the browser's agent
must pass both that rule and the page's own, and a confirm it reaches always needs a person.

```js
const published = await htmx.handrail.publish({ allow: ({ request }) => request?.method !== 'DELETE' });
if (published.supported) {
  // published.tools: ['handrail_snapshot', 'handrail_query', 'handrail_act']; published.unpublish() withdraws them
}
```

Without `document.modelContext` it resolves `{ supported: false }` and changes nothing. Which browsers have it is in
[RESEARCH.md §2.5](../RESEARCH.md); the tests here use a stand-in, builds with a WebMCP flag and the W3C WebMCP
polyfill, which say nothing about support.

### Named tools

`hx-handrail:tool` on a form, or on an element that an htmx request attribute makes pressable, gives one action its own
name and input schema. A description is required: `hx-handrail:description`, else `aria-description`.

```html
<form hx-post="/projects/example/invite" hx-handrail:tool="invite_member"
      hx-handrail:description="Invite someone to this project by email.">
  <label>Email <input type="email" name="email" required></label>
  <button>Invite</button>
</form>
```

`call('invite_member', { email: 'sam@example.com' })` sets the field and submits the form as an `act` would, with the same
queue, marks, questions and result. `allow` gets `tool: 'invite_member'`. Choices are matched by option value. The
definitions are worked out from the page each time they are asked for, and `publish` registers them again after an htmx
response changes them. Problems, such as a missing description, are warned about once in the console. A call that waits
in the queue is worked out when it begins, so it meets the page as it is then: a tool that has gone by then is `gone`.

## What isn't

The conformance fixtures of spec §20, and any release.

## Limits to know

- Marks and approvals are for the requests and native actions the client can see. A page script that sends its own
  `fetch` in answer to a click isn't held, marked or waited for.
- A form's mark leaves alone a link in it that only opens a page, such as "Cancel". The client can't see a listener that a
  page script has put on such a link, so it doesn't ask first. An `htmx.ajax()` in it is still held and asked about, but if
  the browser would also leave the page, the step is stopped as `needs-person` and nobody is asked.
- Code that changes a request after the client's last look isn't caught: another `window` listener for
  `htmx:before:request` that also replaces `ctx.fetch`, for example.
- A checkbox the agent unticked sends nothing, so it isn't among the entries a person is shown.
- A page script's `htmx.ajax()` can't be foretold. Where the action itself asks nothing, such as opening a `<details>` in a
  marked container, the request is asked about although the description has no `confirm`, and without a handler the step
  fails after it was dispatched.
- Chromium doesn't mark `compositionend` as trusted, so what a page script does as it hears one can be taken for the
  agent's.
- The client also can't stop `location = …`, `window.open`, or a page script's `form.submit()` into a frame or another
  tab. In a browser without the Navigation API's `sourceElement` it can't stop any `form.submit()`, nor a submit or click
  that a listener hides with `stopImmediatePropagation()`.
- What a page script does after its own timer or `await` is held only where a mark or `hx-confirm` covers it, and only
  for a second after the step. An `allow` rule isn't asked about it. A form that polls itself, such as an autosave on
  `every 1s`, can send a value that an agent set before a delayed question about that value opens.
- A page script that changes a named tool without htmx leaves its registered schema and hints stale until the next htmx
  process or swap. The checks when a call runs still hold.
- In that second a person's own action can be taken for the agent's, if a page script waits before it sends what the
  person asked for. A marked request is then asked about, and a marked native form is stopped.
- A smooth scroll hasn't begun when the client looks, so an unmarked request on `scroll` after one isn't linked.
- A native form that is stopped as the browser leaves, because a `formdata` listener changed it, can be reported as
  `navigating`. The `late` event then says that it was stopped.
- Submitting a form whose required field is a secret toggle or select still tells an agent whether that field is valid.
- An unseen character in a value is removed from a question, so the person can't tell that it was there.
- A page that navigates by setting `location` from a script isn't reported as `navigating`.
- After an approval, a person's own request that was queued behind it still sends what it held before.
- A request whose `js:` values or headers never arrive is waited for 5 seconds before the step goes on.
- A person who opens a `<details>` or closes a `<dialog>` just after a step can be taken for the agent.
- A WebSocket message can't be held, so what it contains isn't shown to the person or compared after a yes.
- A `<form style="display: contents">` isn't listed, because it isn't rendered by the browser's own test. Its fields and
  buttons are, and naming its default button finds the form.
- Under `hx-csp`, an element without its nonce loses its handrail marks along with its other `hx-` attributes. A native
  form or control that is left then has no protection. Give every marked element a nonce.
- `hx-preload="click"` fetches before any question, also before htmx's own `hx-confirm`. Don't put it on anything that
  needs a confirm.
- Shadow roots and iframes are outside. A page script that submits a form in one, after an agent's press, isn't asked about.
- Headers aren't shown to the person, and neither they nor the swap target are compared after an approval. A method
  override in a header is therefore invisible: say so in the mark's sentence.
- A file that a `formdata` listener swaps for another of the same name, and a form sent into a frame, aren't compared
  again after an approval.
- A hidden input into which a script copies a secret is shown with its value.

## Departures from the spec

Where the spec is silent, unclear or unsafe as written, the client does this. Each waits for a decision on the spec.

Reading:

- **§4.3** `:append` spellings of a mark count, and so does the colon when a `metaCharacter` is set.
- **§5.3** An element that isn't rendered still gives its text when it is a label or is named by `aria-labelledby`.
- **§5.4** A heading also counts when its container is reached through `<header>` or `<hgroup>`. A row's own form is not
  treated as a control when its text is read.
- **§5.6** `problem` uses only text that is showing. Options with the mark, or with the `hidden` attribute on them or
  an ancestor such as `<optgroup>`, are left out, and `value` is absent when the chosen option is marked hidden. An option once secret stays so.

Acting:

- **§8.2** A toggle that the page turns back is `refused`.
- **§8** A `value` or `state` on a verb that takes none is `bad-call`. `expect` with `absent` holds for a ref that is
  `gone`.
- **§9.1** New content that arrives as an open `<details>` is linked but not waited for. Any other `toggle` or `close`
  event is waited for at most a second.
- **§9.4** `invalid` is used only when the step tried to submit something, not when a page script happens to validate.
- **§9.6** Once a navigation starts, a new call isn't refused. The document may stay, as it does for a download.
- **§10.1** The words of a mark in a hidden region are shown to the person. The agent gets the client's own sentence.
- **§10.3** A yes for a native form also covers one `form.submit()` of it by the page, at once or later, in place of the
  submit that was judged, but only when the submit button has no name. With a name, `form.submit()` leaves it out, so it
  fails as `changed`.
- **§10.3** A WebSocket message is asked about only when the control or what covers it has the mark. A sender elsewhere
  with a mark of its own is stopped as `needs-person`, also when the step swapped it in, sent a second message from it,
  or had ended before it sent.
- **§10.3** A secret field that isn't sent still hides the values of its name.
- **§10.3** For a native `set`, the client's own sentence includes the value.
- **§10.3** Pressing a form's submit button and submitting the form count as the same step after a decline.
- **§4.6** `after:step` fires for every step, and its `control` is `null` when none was found.

Publishing:

- **§13.1** `publish` resolves `tools` with the page tools only, because the named tools change over time. `tools` on
  `htmx.handrail` lists those of the moment. With `page: false` and `named: false` nothing is registered, yet it still
  counts as published until `unpublish`.
- **§13.1** Like `use`, `publish` rejects with a `TypeError` for an option it doesn't know, `ruleApproval` included,
  and for a `page` or `named` that isn't `true` or `false`. These checks, like the one of `allow`, come before
  the test for `document.modelContext`.
- **§13.1** `publish` resolves after the named tools are registered as well. Whatever throws inside it withdraws
  everything it registered, so the next `publish` can begin.
- **§13.1** A second `publish` rejects with an `InvalidStateError`. A failed registration rejects with an `Error`
  that names the tool and has the browser's error as `cause`.
- **§13.2** A tool whose `execute` is somehow called after `unpublish` refuses, as `refused`.
- **§13.3** When the client itself fails during a call, `execute` resolves with `refused`: `outcome` is `unknown` for
  `handrail_act` and named tools, and `not-done` for the two reads. `handrail_query` with no input is an empty query.

Named tools:

- **§14.1** A tool on an htmx element that an agent can't press, such as one that requests only on `load` or `change`, isn't
  published, with a warning. On a link, the tool follows it, so `follow`'s refusals apply. One behind a modal dialog is
  still defined, and a call fails as `unreachable`.
- **§14.1** `title` is left out when the label is empty, or when the elements of a tool in rows have different labels.
- **§14.1** A warning names the tool and gives a fixed reason, once per element or name. A tool in a secret region
  or of a secret form isn't published, and its warning calls it "a tool". A hidden or unseen tool, one with a hidden
  submitter, or one in `<math>` or SVG gets no warning. Nor does a tool with an htmx request attribute that htmx
  hasn't initialized, as under `hx-ignore`: it isn't published.
- **§14.2** A field the browser doesn't validate, being disabled or read-only, is left out and never stops a tool. So is
  one that `set` refuses, by `aria-disabled` or `aria-readonly`, though the browser still validates it: a call fails as
  `invalid` if it is required and empty.
- **§14.2** A required field that is hidden, secret, inert, not rendered or a file input stops the tool, named or not.
  Only the last three get a warning. A hidden radio button doesn't stop its group while another can be chosen, and
  the group is then required.
- **§14.2** Fields that share a name must all be checkboxes, each with a value of its own, or the tool isn't published,
  with a warning. A radio group is one field, described by its fieldset. `minimum` and `maximum` are given only when
  `min` and `max` are numbers; a range input without them has the browser's 0 and 100.
- **§14.2** `enum` leaves out disabled options and options under a secret mark. A choice with none left is left out,
  and stops the tool, silently, when it is required. A value that several enabled options have is listed once, and a
  call that gives it fails as `invalid`, as `set` does; a disabled option matches a value only when no enabled one does.
- **§14.2** The input is checked for unknown keys, types, `enum` and `required`, as own properties, so a field may be called
  `__proto__`. `maxLength`, `minimum` and `maximum` are left to `set`, which fails as `invalid` (§8.2). A failure is
  `bad-call`, resolved as `{ ok: false, error }`.
- **§14.2** The result is an `act` result. Its steps are a `set` for each field given (one for each checkbox of a group,
  ticked when its value is listed), then the `submit` or `press`.
- **§14.2** A tool is worked out again when it is called. Through `call`, a tool that is no longer on the page, or is now
  hidden, gives the same `bad-call` as a name that never was. Through WebMCP, a registered tool whose element has left
  gives `gone`.
- **§14.3** A `row` that matches no element of the tool is `not-found`, and one that matches several is `ambiguous`.
  The hints of a tool in rows are joined: `readOnlyHint` only if each element's is, `consequentialHint` if any is.
- **§14.4** The tools are worked out again in a task after `htmx:after:process` or `htmx:finally:swap`, so the swaps of
  one response usually give one look; a response with swap delays can give two, and the second registers nothing that
  hasn't changed. A tool the browser refuses, such as one whose name another script has taken, is tried again at the
  next look, and warned about once.
- **§14.5** The hints come from every request that using the tool can make, as the client predicts it: the submitter's,
  each owner's after its boost and `hx-config`, ancestors' and `from:` listeners', and the browser's own even where htmx
  stops it. `readOnlyHint` needs at least one, all `GET`, and no code, WebSocket message or confirm.

## Build and test

Needs Node 22 or later.

```sh
npm ci
npm run build   # joins src/*.js into hx-handrail.js
npm run check   # fails if hx-handrail.js is stale
npm test
```

Edit [`src/`](src/README.md), never `hx-handrail.js`, and commit both. The tests run in a real browser, because the
rules depend on rendering. By default that is an installed Microsoft Edge. For the Chromium that Playwright installs:

```sh
npx playwright-core install chromium
HANDRAIL_BROWSER=chromium npm test
```

Any other value is a Playwright channel, such as `chrome`. `example.test.mjs` and `example-demo.test.mjs` also start the Go server in
[`examples/issues`](../examples/issues) and are skipped, with a message, where Go isn't installed. The test of the
browser's own back/forward cache is skipped in the headless shell, which doesn't keep one. Every test page is served
under `script-src 'self'`, and a test fails if the page breaks that policy, throws, or logs an error. On 2026-12-14 all
tests passed in Edge 158.0.4370.61 and in Playwright's Chromium headless shell 160. No other browser has been tried.

The tests of `publish` use a stand-in `document.modelContext` ([`test/webmcp.mjs`](test/webmcp.mjs)).
`publish-flagged.test.mjs` also launches the browser with `--enable-blink-features=WebMCP`, and is skipped where that
gives no `document.modelContext`. On 2026-12-14 both Edge 158 and the Chromium headless shell 160 had one with the flag;
only the Chromium one had `waitForToolsUntil`. `example-demo.test.mjs` runs the example's demo page, which publishes over the
W3C WebMCP polyfill that the example vendors. A stand-in, a flagged build or a polyfill is not browser support.
