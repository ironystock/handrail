# handrail client

The browser side of handrail: one plain script, loaded after htmx 4.0.2. The rules are in
[`spec/spec.md`](../spec/spec.md), a working draft. This is version 0.1.2. It isn't on npm.

```html
<script src="/js/htmx.min.js"></script>
<script src="/js/hx-handrail.js"></script>
```

Don't `defer` either one. The script has no dependencies and runs under `script-src 'self'`.

Load one of two files. `hx-handrail.js` is the readable one. `hx-handrail.min.js` is the same code minified, under half
the size, with the same banner; esbuild makes it at build time, and nothing is built when a page loads it. Copy either
from the repo at a release tag.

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

Most of the conformance fixtures of spec §20: the cases so far cover its MUST list, and none covers Level 3. And a
package on npm.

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

Where the spec is silent, unclear or unsafe as written, the client does something of its own, and each such choice waits
for a decision on the spec. They are listed, by section of the spec, in [`DEPARTURES.md`](DEPARTURES.md).

## Build and test

Needs Node 22 or later.

```sh
npm ci
npm run build   # joins src/*.js into hx-handrail.js, and minifies that into hx-handrail.min.js
npm run check   # fails if either file is stale
npm test
```

`npm test` also runs the conformance cases of spec §20 against this client, from
`test/conformance-*.test.mjs`. To run them alone, or against another client file, see
[`spec/conformance/README.md`](../spec/conformance/README.md#running-it):
`node ../spec/conformance/runner/cli.mjs --client hx-handrail.js --htmx node_modules/htmx.org/dist/htmx.js`.

Edit [`src/`](src/README.md), never the two built files, and commit all of them. The tests run in a real browser, because the
rules depend on rendering. By default that is an installed Microsoft Edge. For the Chromium that Playwright installs:

```sh
npx playwright-core install chromium
HANDRAIL_BROWSER=chromium npm test
```

Any other value is a Playwright channel, such as `chrome`. With `HANDRAIL_FILE=min` every test runs against
`hx-handrail.min.js`: it is served in place of `hx-handrail.js`, the builds that tests make are minified too, and the
example server reads a copy in the system's temp folder, which is left there.

`example.test.mjs` and `example-demo.test.mjs` also start the Go server in [`examples/issues`](../examples/issues)
and are skipped, with a message, where Go isn't installed. The test of the browser's own back/forward cache is skipped in
the headless shell, which doesn't keep one. Every test page is served
under `script-src 'self'`, and a test fails if the page breaks that policy, throws, or logs an error. On 2026-12-15 all
tests passed against each of the two files, in Edge 158.0.4370.61 and in Playwright's Chromium headless shell
160.0.8195.19. No other browser has been tried.

The tests of `publish` use a stand-in `document.modelContext`, the one the conformance cases use
([`spec/conformance/scripts/model-context.js`](../spec/conformance/scripts/model-context.js), loaded by
[`test/webmcp.mjs`](test/webmcp.mjs)).
`publish-flagged.test.mjs` also launches the browser with `--enable-blink-features=WebMCP`, and is skipped where that
gives no `document.modelContext`. On 2026-12-14 both Edge 158 and the Chromium headless shell 160 had one with the flag;
only the Chromium one had `waitForToolsUntil`. `example-demo.test.mjs` runs the example's demo page, which publishes over the
W3C WebMCP polyfill that the example vendors. A stand-in, a flagged build or a polyfill is not browser support.
