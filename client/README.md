# handrail client

The browser side of handrail: one plain script, loaded after htmx 4.0.2. The rules are in
[`spec/spec.md`](../spec/spec.md), a working draft. Nothing here is published, and the version is 0.0.0.

```html
<script src="/js/htmx.min.js"></script>
<script src="/js/hx-handrail.js"></script>
```

Don't `defer` either one. The script has no dependencies and runs under `script-src 'self'`.

## What is built

The read side of Level 1: spec §4.1 to §4.5, §5, §6, §7.1, §7.2, §10.1 and §10.2.

| Member of `htmx.handrail` | What it does |
|---|---|
| `snapshot()` | lists the controls an agent may see, the open modal dialog and the live messages |
| `query(input)` | searches the controls, 50 at a time |
| `tools` | the definitions of those two tools, to send to a model |
| `use({ allow, confirm, ruleApproval })` | stores the page's rules. **Nothing applies them yet**, because nothing can act yet |
| `spec`, `version` | the spec version and the release |

## What isn't

- `act`, `call`, `publish` and named tools. They are absent, not stubs. An agent can read the page but not operate it.
- `waitingFor` in a snapshot, and `busy` on a control. They are left out until the code that knows them exists.
- The `HX-Handrail` request header and the `htmx:handrail:*` events.

A control's `confirm` and `request` are predictions read from the markup.

## Limits to know

- SVG elements aren't listed, because they have no `click()`.
- A `<form style="display: contents">` isn't listed, because it isn't rendered by the browser's own test. Its fields and
  buttons are, and naming its default button finds the form.
- A modal dialog inside a shadow root isn't seen, so the controls behind it are still listed.
- A secret select or radio group shows no options, and a control under a secret mark shows `[secret]` for its path.

## Departures from the spec

Where the spec is silent, unclear or unsafe as written, the client does this. Each waits for a decision on the spec.

- **§4.3** `:append` spellings of a mark count, and so does the colon when a `metaCharacter` is set.
- **§5.1** SVG elements aren't listed.
- **§5.2** A hidden modal dialog wins wherever it is among several, and one that isn't shown counts as hidden. The top one is
  found by hit testing.
- **§5.3** A radio group is named only by its fieldset or `radiogroup`. A form or dialog is never named by the text inside it,
  and `<details>` only by its summary. An input button's `value` is its text. The default words are always `Submit` and
  `Reset`. An element that isn't rendered still gives its text when it is a label or is named by `aria-labelledby`.
- **§5.4** A heading counts if its container, looking through `<header>` and `<hgroup>`, also holds the control. A row's own
  form is not treated as a control when its text is read.
- **§5.5** A ref doesn't move if a twin has been seen at any time since it was issued. The fingerprint also has `href` and a
  button's `value`. A ref to a control that is now hidden, unrendered or no longer a control is `gone`.
- **§5.6** `problem` uses only text that is showing. Options with the `hidden` attribute or mark are left out, and `value`
  is absent when the chosen option is marked hidden.
- **§6.2** A near match shares a word. The lists in errors are called `candidates` with `count`, `near`, `closed` and
  `dialog`.
- **§7.2** `text` looks in a row's name, not all its cells. A malformed input returns no controls and an `error`.
- **§8.5** A form whose default button is hidden lists `do: []`.
- **§10.2** A field is also secret when its form owner is marked. A secret toggle always shows `[secret]`. A secret choice
  shows no options. A path under a secret mark shows as `[secret]`. A field that a script added and changed is remembered too.

## Build and test

Needs Node 22 or later.

```sh
npm ci
npm run build   # joins src/*.js into hx-handrail.js
npm run check   # fails if hx-handrail.js is stale
npm test
```

Edit [`src/`](src/README.md), never `hx-handrail.js`, and commit both. The tests run in a real browser, because the rules
depend on rendering. By default that is an installed Microsoft Edge. For the Chromium that Playwright installs:

```sh
npx playwright-core install chromium
HANDRAIL_BROWSER=chromium npm test
```

Any other value is a Playwright channel, such as `chrome`. Every test page is served under `script-src 'self'`, and a test
fails if the page breaks that policy, throws, or logs an error. On 2026-12-13 all tests passed in Edge 158.0.4370.61 and in
Playwright's Chromium headless shell 160. No other browser has been tried.
