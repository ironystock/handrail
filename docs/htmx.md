# Using handrail on an htmx page

**Nothing here is released yet (2026-12-15).**

| Part | State |
|---|---|
| Go server helpers (`hx/`) and the example page (`examples/issues`) | built, on `main` |
| The client, `hx-handrail.js`: `snapshot`, `query`, `act`, marks, confirm, `allow` | built, on `main`. Its [README](../client/README.md) lists its limits and where it differs from the spec |
| Publishing to WebMCP, `htmx.handrail.publish` | built, on `main`. Tested against a stand-in, in builds with a WebMCP flag, and over the W3C WebMCP polyfill only, which is not browser support |
| Named tools (`hx-handrail:tool`) | built, on `main`. Same testing as publishing |
| A scripted demo of WebMCP in the example (`/demo`) | built, on a branch, under review. It runs over the W3C WebMCP polyfill, which is not browser support |
| npm package, CDN file | not published |

The names `htmx.handrail`, `use`, `ruleApproval` and `'approve'` are proposals and may change. The rules are in
[the spec](../spec/spec.md), and it wins where this guide differs.

## Load order

```html
<script src="/js/htmx.min.js"></script>
<script src="/js/hx-handrail.js"></script>
<script src="/js/app.js"></script>
```

- Load htmx 4.0.2 or a later 4.x first, then handrail, then your own script.
- Don't `defer` htmx or handrail.
- Load handrail before any other htmx extension, because an extension that cancels an event hides it from the ones
  after it.
- If your page sets `extensions` in `htmx-config`, the list must include `handrail`.
- Everything works under a `script-src 'self'` policy.

## Marks

Marks restrict agents only. A person who uses the same control isn't asked anything, so use `hx-confirm` when
everyone should be asked.

| Attribute | Put it on | What it does |
|---|---|---|
| `hx-handrail:confirm="Deletes issue 4."` | the control or form that acts | a person must approve first |
| `hx-handrail:hidden` | any element | an agent can't see or use what is inside |
| `hx-handrail:secret` | a field or a region | values are never shown to an agent |

```html
<button hx-delete="/issues/4" hx-target="closest tr" hx-swap="delete"
        hx-handrail:confirm="Deletes #4. This can't be undone.">Delete</button>
```

- Write the confirm sentence for the person who will read it, and say what happens.
- A mark on a form covers submitting it and every button in it, but not requests that its fields make on their own.
- It doesn't cover a link in the form that only opens a page or fragment, such as "Cancel", with or without `hx-boost`.
  It does cover a link with its own `hx-get` or `hx-post`, with `role="button"`, with a button inside, or whose click
  sets off an htmx request. If your own script does something else when the link is clicked, such as `fetch()`, handrail
  can't see that: put the mark on the link.
- A mark covers every request that using the control makes at once, also one by another element or by `htmx.ajax()`.
- In a radio group, put a mark on each button that needs one, with words for that choice.
- If a field's script submits the form, put the mark on that field and not on the form. With one on the form, the agent
  is stopped and the person isn't asked.
- An agent can't set a checkbox, radio button or select that is under `hx-handrail:secret`. It has to ask the person.
- A mark on a form also covers elements outside it that name it with `form="…"`, and so do `hidden` and `secret`.
- `hidden` isn't access control: the element is still in the page, so the server must check every request.
- handrail doesn't read UI SDK's `data-agent-*` attributes.

## The confirm handler

Without a handler, an action that needs a person fails as `needs-person`. Set one in your own script:

```js
htmx.handrail?.use({ confirm: showConfirm });
```

`showConfirm(ask, { signal })` returns a promise of `true` or `false`. Only `true` approves. A full handler is in
[`examples/issues/static/app.js`](../examples/issues/static/app.js), and its dialog is in
[`layout.html`](../examples/issues/templates/layout.html).

- Show the sentence, the control, the submit button if there is one, another site's origin, and every entry, with those
  the agent set marked.
- Show `ask.value` whenever it isn't `undefined`. It is there when an agent wants to set a marked field that sends nothing
  by itself, so there are no entries, and without it the person approves a value they never saw. It is a string, `true`
  or `false`, or a list, or `"[secret]"`. Don't drop `false`, `""` and an empty list, which are values.
- A checkbox that isn't ticked is not among the entries, because the browser doesn't send it. If that matters, mark the
  checkbox itself.
- `"[secret]"` in place of a value means that handrail withholds it from the person too.
- Show all of it with `textContent`, never `innerHTML`, because the values can come from an agent or another user.
- Put the dialog in an `hx-handrail:hidden` element, and make it modal.
- Act only on a `click` whose `isTrusted` is true, not on `submit`, which is trusted even when a script caused it.
- Ignore clicks on Approve in the dialog's first 500 ms. One can be the end of a double-click meant for something else.
  handrail itself waits 500 ms between two questions.
- Close the dialog and stop waiting when `signal` aborts.
- If you reuse one `<dialog>`, ignore a `close` event that arrives while it is open. The browser sends `close` late, so
  it can reach the next question and decline it.

## allow and ruleApproval

`allow` is your rule for what agents may do. It sees each step and each request, and returns `true` or `false`.

```js
htmx.handrail?.use({
  confirm: showConfirm,
  allow: ({ request }) => !request || (!request.origin && !request.path.startsWith('/billing')),
});
```

- `true` means "not blocked". It doesn't answer a confirm, so the person is still asked.
- `allow` covers actions, not what an agent can read. Use the marks for that.
- If your page has `js:` actions that agents may use, let the rule answer at once, not with a promise. Such an action
  can't be held, so without a confirm a promise counts as a no.

To run an agent unattended in your own page, turn on `ruleApproval` and return `'approve'` for exactly the requests
you mean:

```js
htmx.handrail?.use({
  ruleApproval: true,
  allow: ({ request, sentence }) =>
    sentence && request?.method === 'POST' && !request.origin && request.path === '/reports/archive' ? 'approve' : true,
});
```

- Approve named paths, never everything else.
- `'approve'` never answers for an agent that comes through WebMCP.

## What approvals don't cover

A mark is not a wall around an action. These go ahead without a question of their own:

- a page script that sends its own `fetch()` because an agent pressed or set something;
- a page script that calls `form.submit()` into another tab or frame, or in a browser without the Navigation API's
  `sourceElement`. Elsewhere handrail stops it if the form is marked or you have set `allow`;
- a page script that makes a marked element send its request by a timer, more than a second after the step ended;
- for an element without a mark or `hx-confirm`, a request that a script makes it send after an `await` or a timer. Your
  `allow` isn't asked about it either;
- a form that polls itself, such as an autosave on `every 1s`. It can send a value that an agent set before a delayed
  question about that value opens.

Some htmx extensions and page structures get round the marks:

- With `hx-csp`, give every marked element its nonce. Without one, `hx-csp` removes the marks with the other `hx-`
  attributes, and a native form or control that is left has no protection.
- Don't put `hx-preload="click"` on anything that needs a confirm. It fetches before any question, also before htmx's
  own `hx-confirm`.
- Forms and controls in a shadow root or an iframe are outside handrail. A script that submits one after an agent's press
  isn't asked about.
- Headers aren't shown to the person or compared after the approval. If a header such as `X-HTTP-Method-Override` changes
  what a request does, say so in the mark's sentence.
- A hidden input into which your script copies a secret is shown to the person with its value.

Put the mark on the control that the agent uses, and check every request on the server. The full list is in the
[spec, §10.3](../spec/spec.md#what-confirm-doesnt-cover).

## Server helpers

```go
import "github.com/ironystock/handrail/hx"

refused, err := hx.RefuseAgent(w, r, hx.Result{
	Message: "Ownership can only be transferred by a person.", Code: "person-only",
})
if err != nil {
	log.Print(err) // the refusal was sent, without the result
}
if refused {
	return
}
```

- `HX-Handrail: agent` is a claim, never authentication. Authorize every request the same way first, and only then be
  stricter with one that has the header.
- `hx.ClaimsAgent(r)` reads the header, for a log or a rate limit.
- `hx.SetResult(w.Header(), res)` tells an agent what happened, when the HTML doesn't already say it. The encoded
  result is limited to 2048 bytes, and a longer one is an error.
- If a response differs because of the header, every version of it needs `Vary: HX-Handrail`. `RefuseAgent` adds it;
  otherwise call `hx.AddVary(w.Header())`.

## Gotchas

- Give every row that has buttons a stable `id`, or a morph can hand one row's button to another row.
- Poll in whole seconds, such as `every 2s`, because htmx 4.0.2 polls every millisecond for `every 1.5s`.
- With `hx-trigger="change changed"`, a person who declines an agent's value and later picks it themselves
  sends nothing, so leave `changed` off a `change` trigger.
- While a request waits for approval it holds its queue, so an element that shares it through `hx-sync` waits too.
- A newer request with `hx-sync="…:replace"` aborts one that is waiting for approval.
- An `hx-status:403` attribute, or `4xx`, overrides the `HX-Reswap: none` of a refusal, so leave them off controls the
  server may refuse.
- Send a refusal without a body, as `hx.Refuse` does, because htmx still swaps in `hx-swap-oob` and `<hx-partial>`
  content from a response with `HX-Reswap: none`.
- htmx swaps 4xx responses into the target by default, so answer a failed form with 422 and the form itself.
- Tie each field error to its field with `aria-describedby`, and report outcomes in a `role="status"` element.
- A named tool is published only while a person could see it, and handrail looks again only when htmx processes or
  swaps. If your script opens a `<dialog>` that holds one, call `htmx.process` on it as it opens and closes, as the
  example's `app.js` does on `toggle`.
- When a swap removes both the button and its target, htmx fires `HX-Trigger` events on `document`, so listen with
  `from:document`, not `from:body`.

## Try the example

```sh
go run ./examples/issues
```

Then open `http://127.0.0.1:4930`. Run it from the root of the repo, because it reads the script from
`client/hx-handrail.js`. There is no agent on the page. To be one, type in the browser's console:

```js
await htmx.handrail.act({ steps: [
  { do: 'press', label: 'Delete', row: 'Example: sign-in page shows a blank error' }
] })
```

The page then asks you to approve it.

For an agent that uses WebMCP, open `http://127.0.0.1:4930/demo` and press **Run the scripted agent**. The agent is a
fixed script in [`demo-agent.js`](../examples/issues/static/demo-agent.js), not a model. It lists and calls the tools
that handrail registered through the vendored [W3C WebMCP polyfill](../examples/issues/static/vendor/README.md), or
through the browser's own WebMCP if it has one, and the page says which. It reads the page, files an issue with
`create_issue`, closes another with `close_issue`, asks to delete the new issue, which you approve or decline, and
tries to transfer ownership, which the page's rule for WebMCP refuses. The polyfill lets a script in the page call the
tools; no browser's own agent can reach them through it.
