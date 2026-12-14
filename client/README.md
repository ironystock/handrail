# handrail client

The browser side of handrail: one plain script, loaded after htmx 4.0.2. The rules are in
[`spec/spec.md`](../spec/spec.md), a working draft. Nothing here is published, and the version is 0.0.0.

```html
<script src="/js/htmx.min.js"></script>
<script src="/js/hx-handrail.js"></script>
```

Don't `defer` either one. The script has no dependencies and runs under `script-src 'self'`.

## What is built

Level 1 of the spec: reading the page (§5 to §7) and acting on it (§8 to §12).

| Member of `htmx.handrail` | What it does |
|---|---|
| `snapshot()` | lists the controls an agent may see, the open modal dialog and the live messages |
| `query(input)` | searches the controls, 50 at a time |
| `act({ steps }, { signal })` | runs up to 50 steps in order, waits for htmx after each, and stops at the first failure |
| `tools` | the definitions of those three tools, to send to a model |
| `call(name, input, { signal })` | runs one of `tools` by name |
| `use({ allow, confirm, ruleApproval })` | sets the page's rule and its confirm handler |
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

## What isn't

`publish` (WebMCP, §13) and named tools (§14). They are absent, not stubs.

## Limits to know

- Marks and approvals are for the requests and native actions the client can see. A page script that sends its own
  `fetch` in answer to a click isn't held, marked or waited for.
- Code that changes a request after the client's last look isn't caught: another `window` listener for
  `htmx:before:request` that also replaces `ctx.fetch`, for example.
- A checkbox the agent unticked sends nothing, so it isn't among the entries a person is shown.
- The client also can't stop `location = …`, `window.open`, or a page script's `form.submit()` into a frame or another
  tab. In a browser without the Navigation API's `sourceElement` it can't stop any `form.submit()`, nor a submit or click
  that a listener hides with `stopImmediatePropagation()`.
- What a page script does after its own timer or `await` is held only where a mark or `hx-confirm` covers it, and only
  for a second after the step. An `allow` rule isn't asked about it.
- In that second a person's own action can be taken for the agent's, if a page script waits before it sends what the
  person asked for. A marked request is then asked about, and a marked native form is stopped.
- A smooth scroll hasn't begun when the client looks, so an unmarked request on `scroll` after one isn't linked.
- A native form that is stopped as the browser leaves, because a `formdata` listener changed it, can be reported as
  `navigating`. The `late` event then says that it was stopped.
- Submitting a form whose required field is a secret toggle still tells an agent whether that field is valid.
- An unseen character in a value is removed from a question, so the person can't tell that it was there.
- A page that navigates by setting `location` from a script isn't reported as `navigating`.
- After an approval, a person's own request that was queued behind it still sends what it held before.
- A `<form style="display: contents">` isn't listed, because it isn't rendered by the browser's own test. Its fields and
  buttons are, and naming its default button finds the form.

## Departures from the spec

Where the spec is silent, unclear or unsafe as written, the client does this. Each waits for a decision on the spec.

Reading:

- **§4.3** `:append` spellings of a mark count, and so does the colon when a `metaCharacter` is set.
- **§5.3** An element that isn't rendered still gives its text when it is a label or is named by `aria-labelledby`.
- **§5.4** A row's name never comes from a cell that holds a link, unless it is `th[scope="row"]`. The spec now allows
  it, and the client hasn't caught up. A heading also counts when its container is reached through `<header>` or
  `<hgroup>`. A row's own form is not treated as a control when its text is read.
- **§5.6** `problem` uses only text that is showing. Options with the `hidden` attribute or mark are left out, and
  `value` is absent when the chosen option is marked hidden. Under a secret mark, `confirm` is the client's own
  sentence, because the page's could hold the secret. The person is still shown the page's.

Acting:

- **§7.3** Over-long input, and input that can't be read, is `bad-call`. Only an over-long `value` of a `set` is `invalid`.
- **§8.2** A toggle that the page turns back is `refused`.
- **§8** A `value` or `state` on a verb that takes none is `bad-call`. `expect` with `absent` holds for a ref that is
  `gone`.
- **§9.1** An `HX-Trigger` header that htmx can't read stops its request from ever finishing. The client then stops
  treating later events as follow-ups.
- **§9.1** New content that arrives as an open `<details>` is linked but not waited for. Any other `toggle` or `close`
  event is waited for at most a second.
- **§9.4** `invalid` is used only when the step tried to submit something, not when a page script happens to validate.
- **§9.5** After a timeout or a cancellation, a request of the step that hasn't gone out is cancelled, so `not-done`
  stays true.
- **§9.2** A step that waits for a queue fails as `busy` as soon as a question is open.
- **§9.6** Once a navigation starts, a new call isn't refused. The document may stay, as it does for a download.
- **§10.2** In a request from under a secret mark, an entry that comes from no field, such as one from `hx-vals`, is
  `[secret]`.
- **§10.1** The words of a mark in a hidden region are shown to the person. The agent gets the client's own sentence.
- **§10.3** A mark on a form covers neither its fields' requests nor those of links inside it.
- **§10.3** After a yes, a native form's entries are compared again as it is submitted and as the browser leaves, and a
  difference is `changed`. A permission from `allow` alone covers the method and address, not the entries.
- **§10.3** A yes for a native form also covers one `form.submit()` of it by the page, at once or later, in place of the
  submit that was judged.
- **§10.3** `form.submit()` is stopped through the `navigate` event, where the browser has it.
- **§10.3** A WebSocket message is asked about only when the control or what covers it has the mark. A sender elsewhere
  with a mark of its own is stopped as `needs-person`.
- **§10.3** A field that isn't sent never lends its label, but if it is secret it still hides the values of its name.
- **§10.3** For a native `set`, what the handler gets also has `value`, and the client's own sentence includes it.
  Nothing is sent, so the person couldn't otherwise see what they approve.
- **§10.3** Pressing a form's submit button and submitting the form count as the same step after a decline.
- **§10.3** The comparison before sending is made twice, the second time as htmx calls `fetch`, because a page listener
  can stop the event before it reaches `window`.
- **§10.3** An `hx-confirm` on a `js:` action counts as a confirm.
- **§10.3, §10.4** A `js:` action without a confirm is `refused` when `allow` answers with a promise, even if its answer
  for the step was `true`.
- **§11.1** `steps` has an entry for a step only once it was dispatched, or for an `expect` that held. `requests` lists
  only what was sent. An error about the whole call has no `step`. `after:step` fires for every step, and its
  `control` is `null` when none was found.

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

Any other value is a Playwright channel, such as `chrome`. `example.test.mjs` also starts the Go server in
[`examples/issues`](../examples/issues) and is skipped, with a message, where Go isn't installed. The test of the
browser's own back/forward cache is skipped in the headless shell, which doesn't keep one. Every test page is served
under `script-src 'self'`, and a test fails if the page breaks that policy, throws, or logs an error. On 2026-12-14 all
tests passed in Edge 158.0.4370.61 and in Playwright's Chromium headless shell 160. No other browser has been tried.
