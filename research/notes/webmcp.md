# WebMCP: state of play, 2026-12-13 (research notes for handrail)

Scope: the WebMCP spec and its explainers, the exact current API, the consent and security model, browser
support, polyfills, how agents consume page tools, how it relates to MCP, and where it sits among other
ways of making a page agent-operable. Written for deciding what "handrail" (an htmx 4 take on an
agent-first page) should target.

Provenance key:
- **SPEC@1fb314b** = `webmachinelearning/webmcp` at commit `1fb314bc5a3c1acdacc9ee43791354432b897941`
  (2026-12-10, "Add Opera to implementation status (#412)"), cloned read-only to a session scratch
  directory (not included in this repo). Permalink base: https://github.com/webmachinelearning/webmcp/blob/1fb314bc5a3c1acdacc9ee43791354432b897941/
  Line numbers refer to `index.bs` at that commit. Published draft: https://webmachinelearning.github.io/webmcp/
- **CHROME-UPD** = https://developer.chrome.com/docs/ai/webmcp/updates (published 2026-11-26, last updated
  2026-12-10), Chrome's per-milestone change log for WebMCP.
- "UNVERIFIED" marks claims I could not confirm from a primary source.

---

## 0. Headline facts (read this first)

1. **The API is `document.modelContext`, not `navigator.modelContext`.** The getter moved to `Document`
   in spec commit `c7b5c70` (2026-05-27, PR #184). Chrome deprecated `navigator.modelContext` in 150 and
   **removed it in Chrome 152.0.7943.0** (CHROME-UPD, "Chrome 152"). **The vibehyper placeholder for
   handrail is stale on this point**: `site/examples/handrail/index.html` lines 96 and 101 and
   `site/assets/js/demo-handrail.js` line 57 all say `navigator.modelContext`.
2. **`provideContext()`, `clearContext()` and `unregisterTool()` are gone.** provideContext/clearContext
   were removed in spec `fe84c67` (2026-03-05, PR #132) and Chrome 147. `unregisterTool()` was replaced
   by an `AbortSignal` passed to `registerTool()` (spec `6708e33`, 2026-03-26, PR #147; Chrome 148).
   Anything written from early-2026 tutorials (including the five-method shape in the task brief) is out
   of date.
3. **The declarative HTML API (`toolname`, `tooldescription`, `toolautosubmit`, `toolparamdescription`)
   is not in the spec.** It was removed "for now" on 2026-10-08 (spec `14ae813`, PR #338) and lives only
   in `declarative-api-explainer.md`. Chrome documents it as part of the origin trial, but that page was
   last updated 2026-09-25. It covers `<form>` elements only.
4. **The spec is mid-rewrite.** `generalized-tool-calling.md` (spec `7567116`, 2026-12-02, PR #375),
   co-designed with Mozilla, proposes splitting WebMCP into a generic web-to-web RPC primitive
   (`window.toolManager`, `Window.getTools()`, `ToolObserver`, `Tool.execute()`) plus an opt-in
   `naturalLanguageProperties` block for model-facing tools. Mozilla's standards position is currently
   labelled **neutral**, and a move to **positive** was proposed on 2026-12-04 "given the planned
   incorporation of generic tool calling". **WebKit is opposed** (2026-06-10).
5. **Support today:** a Chrome origin trial (from Chrome 149), an Edge origin trial (Edge 150), Opera's
   built-in AI (shipped 2026-12-10), ChatGPT Desktop (claimed in the spec repo), Brave Leo (1.102.2,
   expected 2027-01-05). Gemini in Chrome: announced as "coming soon" at I/O 2026, and shipping is
   UNVERIFIED. No Firefox or Safari implementation.
6. **There is no consent API in the spec.** Consent is left to the agent and browser. Pages can only send
   advisory hints (`readOnlyHint`, `consequentialHint`, `untrustedContentHint`, `debugging`). The earlier
   `ModelContextClient` interface (`execute(input, client)` with `client.requestUserInteraction(callback)`,
   first added as "Add API for elicitation", `38bdb67`, 2025-11-02) was removed in spec `067a1c9`
   (2026-06-11, PR #205, "Remove `ModelContextClient` for now") and is an open question (#165, #50).
7. **The proposed W3C Agentic Web WG charter would adopt WebMCP** as the input to a "Site Capabilities for
   Agents" spec covering imperative *and* declarative (markup, including HTML forms and controls)
   descriptions plus "skills scoped to the page". Expected completion is Q1 2028. The charter is a draft
   and its start date is TBD: https://w3c.github.io/charter-drafts/2026/agenticweb-wg.html

### 0.1 What moved recently (last ~10 weeks, dated)

| Date | Change | Source |
| --- | --- | --- |
| 2026-10-08 | Declarative API removed from the spec "for now" | spec `14ae813` (#338) |
| 2026-10-27 | Cross-origin two-sided opt-in documented | spec `6838130` (#326) |
| 2026-11-02 | `outputSchema` added to `ModelContextTool` | spec `6cd745a` (#254); Chrome 159 |
| 2026-11-09 | `toolactivated` fires after invoking execute | spec `f2f2ae2` (#371) |
| 2026-11-13 | Continuations explainer updated "to match the implementation in Blink" | spec `4c7ed44` (#381) |
| 2026-11-19 | `Tool` interface replaces the `RegisteredTool` dictionary | spec `14b6d53` (#348); Chrome 160 |
| 2026-11-23 / 12-01 | `waitForToolsUntil()` added, then each call tracked separately | spec `47e2b99` (#373), `f23f4c2` (#400); Chrome 160 |
| 2026-11-23 | Spec links `@w3c/webmcp-polyfill` | spec `a768d04` (#387) |
| 2026-12-02 | Generic tool-calling explainer (`window.toolManager`, `naturalLanguageProperties`) | spec `7567116` (#375) |
| 2026-12-04 | `exposedTo` defaults to `[]` | spec `6e0eaa0` (#404) |
| 2026-12-04 | Mozilla: move to **positive** proposed (label still neutral) | mozilla/standards-positions#1412 |
| 2026-12-08 | Schemas or inputs that JSON-serialize to a non-object string now throw | spec `818b5c0` (#410) |
| 2026-12-10 | Opera ships WebMCP in Opera AI and Neon Chat; added to the implementation status | Opera blog; spec `1fb314b` (#412) |
| 2026-12-10 | `@w3c/webmcp-polyfill` 0.2.2 published; Chrome updates page last revised | npm registry; CHROME-UPD |
| 2027-01-05 (expected) | Chrome 160 stable; Brave 1.102.2 with Leo WebMCP | CHROME-UPD; implementation-status.md |

---

## 1. Spec venue, editors, documents

- Status `CG-DRAFT`, Group `webml` (W3C Web Machine Learning Community Group). Editors: Brandon Walderman
  (Microsoft), Khushal Sagar (Google), Dominic Farolino (Google), Samuel Dallstream (Microsoft). WPT:
  https://wpt.fyi/results/webmcp. (SPEC@1fb314b `index.bs` lines 1-20.)
- Abstract: "The WebMCP API enables web applications to provide JavaScript-based tools to AI agents."
- Intro (line 162): pages using WebMCP "can be thought of as Model Context Protocol [MCP] servers that
  implement tools in client-side script instead of on the backend."
- Documents in the repo at 1fb314b:
  - `index.bs`: the normative draft (imperative API only).
  - `README.md`: the explainer (goals, best practices, alternatives, open questions).
  - `declarative-api-explainer.md`: form attributes (not in the spec).
  - `continuations-explainer.md`: cross-document tool continuation tokens (updated 2026-11-13, `4c7ed44`,
    "to match the implementation in Blink").
  - `generalized-tool-calling.md`: the generic RPC re-shape (2026-12-02).
  - `docs/service-workers.md`: background tools in service workers (exploratory).
  - `security-privacy-questionnaire.md`, `implementation-status.md`.
- TAG review: https://github.com/w3ctag/design-reviews/issues/1238 (linked from the WebKit position; I
  did not read its outcome, so it is UNVERIFIED).

## 2. Exact current API (SPEC@1fb314b)

### 2.1 IDL

From `index.bs` lines 779-808, 1395-1419, 1501-1576, 1740-1772:

```webidl
partial interface Document {
  [SecureContext, SameObject] readonly attribute ModelContext modelContext;
};

[Exposed=Window, SecureContext]
interface ModelContext : EventTarget {
  Promise<undefined> registerTool(ModelContextTool tool, optional ModelContextRegisterToolOptions options = {});
  undefined waitForToolsUntil(Promise<any> promise);
  Promise<sequence<Tool>> getTools(optional ModelContextGetToolOptions options = {});
  Promise<DOMString> executeTool(Tool tool, optional object inputObject, optional ModelContextExecuteToolOptions options = {});
  attribute EventHandler ontoolchange;
  attribute EventHandler ontoolactivated;
  attribute EventHandler ontoolcancel;
};

dictionary ModelContextTool {
  required DOMString name;
  USVString title;
  required DOMString description;
  object inputSchema;
  object outputSchema;
  required ToolExecuteCallback execute;
  ToolAnnotations annotations;
};

dictionary ToolAnnotations {
  boolean readOnlyHint = false;
  boolean untrustedContentHint = false;
  boolean consequentialHint = false;
  boolean debugging = false;
};

dictionary ToolExecuteCallbackOptions { required AbortSignal signal; };
callback ToolExecuteCallback = Promise<any> (object inputObject, ToolExecuteCallbackOptions options);

dictionary ModelContextRegisterToolOptions {
  sequence<USVString> exposedTo = [];
  AbortSignal signal;
};
dictionary ModelContextGetToolOptions { sequence<USVString> fromOrigins; };
dictionary ModelContextExecuteToolOptions { AbortSignal signal; };

[Exposed=Window, SecureContext]
interface Tool {
  readonly attribute DOMString name;
  readonly attribute DOMString title;
  readonly attribute DOMString description;
  readonly attribute object? inputSchema;
  readonly attribute object? outputSchema;
  readonly attribute WindowProxy? source;
  readonly attribute USVString origin;
  readonly attribute object? annotations;
};

interface ToolActivatedEvent : Event { readonly attribute DOMString toolName; };
interface ToolCancelEvent : Event { readonly attribute DOMString toolName; };
```

There is **no** `provideContext`, `clearContext`, `unregisterTool`, `updateTool`, `requestUserInteraction`
or client object. README "Keeping agent-facing parts of a tool definition updated" says: "WebMCP does not
currently define an in-place `updateTool()` method, lazy schemas, or disabled and grouped tool states"
(issues #167, #255).

### 2.2 Semantics that matter for an implementation

- **Name rule** (`index.bs` ~line 205 and registerTool steps lines 893-930): 1-128 characters, only ASCII
  alphanumerics, `_`, `-`, `.`. Empty description rejects. Duplicate name in the same document rejects
  with `InvalidStateError`. Note that the declarative explainer's own example `toolname="Search flights"`
  breaks this rule (it has a space).
- `registerTool()` **returns a Promise** (spec `ec37ec4`, 2026-06-08; Chrome 151) because registration
  can be observed across frames. It rejects with `NotAllowedError` when the `tools` permissions-policy
  feature is disabled, with `InvalidStateError` when the document is not fully active, and with
  `SecurityError` for a non-trustworthy `exposedTo` origin.
- **Unregistration**: abort the `signal` passed at registration. Since spec `fca7462` (2026-08-19) and
  Chrome 153, unregistering does **not** cancel in-flight executions.
- **Execution**: `execute(inputObject, { signal })`. The resolved value is serialized to a JSON string
  ("serialize a JavaScript value to a JSON string", `index.bs` ~line 716). `executeTool()` resolves to that
  string. Platform failures map to `NotFoundError` (tool gone), `OperationError` (callback rejected, or the
  result can't be serialized), and `AbortError` (target document unloaded) (`index.bs` lines 270-320).
  Tool-author errors go back in the result JSON. Chrome's `executeTool` doc says it "returns the result of
  the tool execution, or null when a navigation is triggered."
- **Result format is free-form.** README's example returns an MCP-style `{content:[{type:"text",text}]}`
  object, while Chrome's examples return plain strings. The spec only requires JSON-serializability.
- **Schemas**: `inputSchema`/`outputSchema` are JSON Schema objects, stringified at registration. Since
  `818b5c0` (2026-12-08), a schema that serializes to a non-object string throws. The exact supported JSON
  Schema subset is still TBD (the generalized explainer's "Tool schema validation" points to a WIP gist).
  Native validation of inputs and outputs is open (#92).
- **`waitForToolsUntil(promise)`** (spec `47e2b99`, 2026-11-23, and `f23f4c2`, 2026-12-01; Chrome 160): it
  marks a document's tools "not ready" until every promise settles, or until a timeout that Chrome
  documents as 10 seconds. It is aimed at SPAs and async registration. Where the cutoff should sit for
  MPAs (end of `<head>` parsing or `DOMContentLoaded`) is open (#328). **For htmx this matters**: tools
  registered after a swap could signal readiness this way.
- **Events**: `toolchange` (any registration or unregistration visible to this document),
  `toolactivated` (an execution started; fired after invoking execute since `f2f2ae2`, 2026-11-09), and
  `toolcancel`. These moved from `window` to `document.modelContext` in Chrome 156.
- **`getTools()` / `executeTool()`** are for *in-page* (JavaScript) agents, possibly in iframes. Domintro
  (`index.bs` ~line 840): "The user agent's browser agent uses a different internal mechanism to retrieve
  the tools exposed to it." `getTools()` returns new `Tool` snapshots each call, and `executeTool` targets
  that exact registration by internal id (`Tool` interface, `14b6d53`, 2026-11-19; Chrome 160 replaces the
  older `RegisteredTool` dictionary, and `tool.window` was renamed `tool.source`).

### 2.3 Chrome milestone timeline (CHROME-UPD)

| Chrome | Change |
| --- | --- |
| 147 | `provideContext()` / `clearContext()` removed |
| 148 | `unregisterTool()` replaced by `AbortSignal`, `toolparamtitle` attribute removed |
| 149 | origin trial opens, `untrustedContentHint` added |
| 150 | `navigator.modelContext` deprecated in favour of `document.modelContext` |
| 151 | `registerTool()` returns a Promise |
| 152 | `navigator.modelContext` **removed** |
| 153 | execute receives `{ signal }`; unregistering no longer cancels in-flight calls |
| 154 | `consequentialHint` added |
| 155 | `executeTool` takes an object (not a JSON string); `inputSchema` on discovered tools is an object |
| 156 | `debugging` annotation; `ontoolactivated`/`ontoolcancel` move to `document.modelContext` |
| 159 | `outputSchema` |
| 160 | `waitForToolsUntil()`; `Tool` interface replaces `RegisteredTool` (`window` renamed `source`) |

CHROME-UPD gives a date for Chrome 160 reaching stable: "January 5, 2027". **Spec HEAD is ahead of Chrome
stable** (`Tool`, `source` and `waitForToolsUntil` need 160).

### 2.4 Permissions policy and cross-origin

- The policy-controlled feature is `tools`, default allowlist `'self'` (`index.bs` line 1779). A
  cross-origin iframe needs `<iframe allow="tools">`. `Permissions-Policy: tools=()` turns it off for a
  document and its descendants (Mitigations, ~line 2419).
- Cross-origin exposure is a "two-sided opt-in" (spec `6838130`, 2026-10-27): the embedder delegates
  `allow="tools"`, the provider lists caller origins in `exposedTo`, and the caller lists provider
  origins in `getTools({fromOrigins})`. `exposedTo` defaults to `[]`, meaning same-origin only (spec
  `6e0eaa0`, 2026-12-04).
- Open (README "Built-in agent exposure by default"): a possible `native-agent` keyword in `exposedTo` to
  control exposure to the built-in agent.

## 3. Declarative API (explainer only)

Source: `declarative-api-explainer.md` at 1fb314b, and the Chrome docs at
https://developer.chrome.com/docs/ai/webmcp/declarative-api (last updated 2026-09-25).

- `<form toolname="..." tooldescription="..." [toolautosubmit]>`. Form controls contribute schema
  properties from `name`. `toolparamdescription` gives a property's description. Chrome falls back to the
  associated `<label>` text and then `aria-description`. `<select>`/`<option>` become `anyOf` const+title
  plus `enum`. `required` becomes JSON Schema `required`.
- Without `toolautosubmit`, the browser fills and focuses the form and the user submits. With it, the
  agent's call submits (and may navigate).
- `SubmitEvent.agentInvoked` (boolean) and `SubmitEvent.respondWith(Promise<any>)`. respondWith requires
  `preventDefault()` first and sends the resolved value back as the tool result without navigating.
- CSS pseudo-classes `:tool-form-active` (form) and `:tool-submit-active` (its submit button).
- Removing `toolname` or `tooldescription` unregisters the tool. Form reset, or a change to the tool
  declaration, cancels an in-flight call and fires `toolcancel`.
- Open: how a navigating submission returns a result (#135; an older idea was to read the first
  `<script type="application/ld+json">` on the result page); the exact form-to-schema synthesis algorithm
  ("TODO", "Chromium is implementing a loose version of this"); and whether declarative tools appear in
  `getTools()`.
- `toolparamtitle` was removed in Chrome 148.
- Mozilla on declarative (https://github.com/mozilla/standards-positions/issues/1412): bvandersloot's
  position comment (2026-06-01) was favourable ("Declarative WebMCP also lowers the bar for adoption", and it
  lets a site "prevent malicious actions by a prompt-injected agent, by disallowing tool auto submit", though
  it is "no defense against a malicious site"). Jake Archibald (2026-08-25): "I haven't really looked at the
  declarative API. It sounds like a reasonable idea, but I don't think it should be instead of an
  imperative way to call functions between environments". Martin Thomson (2026-08-26): the position "is
  not really based on the declarative variant". The spec editors argue
  declarative is valuable for "legacy websites, especially form-based" (domfarolino, 2026-08-24, same
  thread).
- **handrail relevance**: declarative covers `<form>` only. An `hx-post` on a `<button>` or other non-form
  element has no declarative equivalent, so it needs the imperative API. An htmx form (`<form hx-post>`)
  could carry `toolname` directly, but then the browser, not htmx, would fill and submit it, so htmx's
  submit handling would need to cooperate with `agentInvoked`/`respondWith`. That interaction is untested
  and UNVERIFIED.

## 4. Continuations (explainer; Blink implementation exists per commit message)

`continuations-explainer.md` (updated `4c7ed44`, 2026-11-13, "to match the implementation in Blink"):
`ToolExecuteCallbackOptions.invocation.requestToken()` returns a UUID token, and a later document calls
`document.modelContext.resumeTool(token, callback)` to finish the same tool call after a hard navigation
or in another frame. The value returned by the original execute call is ignored once a token has been
requested. Each tool call can request at most one token, and a callback passed to `resumeTool()` cannot
request another, so a call continues at most once. Chained continuations and a declarative form variant are
future work. **handrail relevance**: htmx swaps usually avoid hard navigations, so a tool
call can resolve on the swap. Continuations matter only for `hx-boost` or full-page redirects.

## 5. The generalized re-shape (explainer, 2026-12-02): flag as "likely to move"

`generalized-tool-calling.md` (Dominic Farolino and Khushal Sagar; prompted by Mozilla issues #236 and
#237):
- `window.toolManager.registerTool({name, execute}, {exposedTo, signal})`, `waitForToolsUntil`,
  `ontoolactivated`, `ontoolcancel`. Alternative names it lists: toolHost, toolProvider, toolRegistrar.
- Discovery: `Window.getTools({fromOrigins})` (added to cross-origin Window properties like
  `postMessage`), plus `ToolObserver` (observer pattern, not events).
- Execution: `tool.execute(inputObject, {signal})` on the `Tool` handle.
- Inputs and outputs: structured-cloneable by default. **Model-facing tools opt in** with
  `naturalLanguageProperties: { title, description, inputSchema, outputSchema, annotations }`, which
  constrains them to JSON and exposes them "to the user-agent, and any powerful agent it delegates to."
  In this proposal annotations have *no* defaults (#53).
- It says "The APIs below are not guarded by any permission policy."
- Future work: workers (`self.toolManager`), a "composed tool set" across frames, and passing `Tool`
  handles via `postMessage`.
- Mozilla on 2026-12-04 (bvandersloot): "Given the planned incorporation of generic tool calling, I think
  we should probably move to **positive** here. It's a nice primitive that works well, even if we find the
  natural language annotations unsuitable for agents due to the increased prompt injection risks."
  https://github.com/mozilla/standards-positions/issues/1412#issuecomment-7414610776
- **Implication for handrail**: code against `document.modelContext` today (it is what Chrome, Edge,
  Opera and the polyfill expose), but isolate registration behind one small adapter, because the entry
  point and dictionary shape may change (`window.toolManager`, `naturalLanguageProperties`).

## 6. Consent, security and privacy model

From `index.bs` Security and Privacy Considerations (lines 1926-2480):
- **Responsibility split**: "Preventing an agent from being manipulated by an untrusted site or
  inappropriately disclosing cross-origin data is primarily the responsibility of the agent's own
  security model rather than something this specification can normatively enforce." Hints "a malicious
  site can omit or misrepresent."
- Risks it names: prompt injection (in metadata, inputs and outputs), misrepresentation of intent,
  privacy leakage through over-parameterization (the "personalization-to-fingerprinting" concern that
  WebKit quotes), same-origin-policy crossing, and private browsing.
- Mitigations it lists: `Permissions-Policy: tools=()`; input-length limits (only the 128-character name
  limit exists today, #73); shared attack eval datasets (#106); `untrustedContentHint`;
  `consequentialHint` ("selectively enforce mandatory user confirmation prompts before executing
  high-stakes tools"); and agent-level guardrails, pointing to Chrome's agent security guidance
  (https://developer.chrome.com/docs/agents/security) and secure-tools guidance
  (https://developer.chrome.com/docs/ai/webmcp/secure-tools; I did not read it, so its content is
  UNVERIFIED).
- **No page-side consent primitive.** README open question "User prompting and elicitation" (#165, #50):
  this "could be done by delegating to the agent and its harness, or by invoking native browser
  permission dialogue outside of the agent loop."
- **Shipped consent UX (example, Opera, 2026-12-10)**: a "Page tools" indicator in chat, per-site "Turn off
  all", per-tool toggles, and tools "that do things ... ask for your permission each time by default"
  unless the user chooses "Allow all". "Opera AI and Neon Chat don't get access to your login or cookies."
  https://blogs.opera.com/news/2026/12/opera-is-the-first-browser-company-to-let-its-built-in-ai-work-with-websites-ai-tools-through-webmcp/
- **Declarative-specific**: without `toolautosubmit` the user reviews and submits (Mozilla calls this a
  real defence against a prompt-injected agent, though "no defense against a malicious site").
- **Doc drift to watch**: Chrome's overview says "You can include a command to request user interaction
  with a confirmation dialog", and https://developer.chrome.com/docs/ai/agents shows
  `execute: async (input, client) => ...`. Neither matches the spec, which has no client argument and no
  confirmation API since `067a1c9`. Do not build on them.

## 7. Browser and agent support (as of 2026-12-13)

Primary list: `implementation-status.md` at 1fb314b
(https://github.com/webmachinelearning/webmcp/blob/1fb314bc5a3c1acdacc9ee43791354432b897941/implementation-status.md).

| Where | Status | Source |
| --- | --- | --- |
| Chrome | Origin trial from Chrome 149 (blog 2026-06-09). Local dev uses the flag `chrome://flags/#enable-webmcp-testing`. | https://developer.chrome.com/blog/ai-webmcp-origin-trial , https://developer.chrome.com/docs/ai/webmcp , Chrome Status https://chromestatus.com/feature/5117755740913664 , I2E https://groups.google.com/a/chromium.org/g/blink-dev/c/gmYffo5WOE8/m/OJxuQRP3AAAJ |
| Edge | Origin trial in Edge 150 | https://developer.microsoft.com/en-us/microsoft-edge/origin-trials/trials/0b76fe60-b266-458e-a285-04e375c0c31a |
| Opera (One, GX, Air, Neon) | Shipped in Opera AI and Neon Chat, 2026-12-10, including with Local AI | Opera blog above |
| Brave | Leo AI chat, in Brave 1.102.2 "expected on January 5, 2027" | implementation-status.md, https://github.com/brave/brave-browser/issues/55232 |
| ChatGPT Desktop | Listed as "supported", with no detail given | implementation-status.md (`2ac94f5`, 2026-08-26) |
| Meta Ray-Ban Display | "coming soon" for Web Apps; off by default | implementation-status.md, https://wearables.developer.meta.com/docs/develop/webapps/agent-tools |
| Gemini in Chrome | Said at I/O 2026 to support WebMCP "soon"; shipping UNVERIFIED (third-party reports only, e.g. https://ppc.land/googles-change-to-chromes-ai-agent-feature-breaks-early-testers-code/) | |
| Firefox | No implementation. Position **neutral**, positive proposed 2026-12-04 | https://github.com/mozilla/standards-positions/issues/1412 , https://bugzilla.mozilla.org/show_bug.cgi?id=2018306 |
| Safari/WebKit | **Oppose** (labelled 2026-06-10) | https://github.com/WebKit/standards-positions/issues/670 |

The claims conflict: Opera's post calls Opera "the first browser company" to ship this, while the spec repo
lists ChatGPT Desktop as supported since August. I have not adjudicated this. The origin trial's end
milestone does not appear in anything I fetched, so it is UNVERIFIED.

Chrome's documented limitations: headless use "may be possible" but the API is "primarily designed for
local browser workflows with a human in the loop", and "Clients and browsers must visit a site directly to
know if it has callable tools" (https://developer.chrome.com/docs/ai/webmcp).

## 8. Polyfills, types and libraries

- **`@w3c/webmcp-polyfill`** 0.2.2 (npm, modified 2026-12-10; repo https://github.com/w3c-oss/webmcp-polyfill;
  part of the W3C Open Source Program pilot). It installs `document.modelContext` and never replaces a
  native one. It covers registration, `waitForToolsUntil`, discovery, execution, cancellation,
  `toolchange`, `toolactivated`/`toolcancel`, and frame exposure over `MessageChannel`. "Declarative forms
  are not implemented yet." Its standalone `dist/polyfill.js` works from a plain `<script src>` (it fits
  the vibehyper rules: no build, CSP `script-src 'self'` if vendored). Caveat from the spec repo: "Connecting
  to a browser agent still requires native browser support."
- **`webmcp-types`** 0.2.1 (https://github.com/webmachinelearning/webmcp-types): TypeScript types.
- **MCP-B** (https://mcp-b.ai/, npm org `@mcp-b`, repo https://github.com/WebMCP-org/npm-packages), listed
  as prior art in the README. `@mcp-b/global` 7.0.0 (2026-12-03) wraps native or polyfilled
  `document.modelContext` and bridges it to real MCP via `@mcp-b/transports` ("postMessage, Chrome
  extension messaging, and iframe communication"), so MCP clients can reach page tools. It also adds MCP
  prompts and resources. I did not verify which MCP-B extension or client setup is needed end to end. `@mcp-b/webmcp-polyfill` 7.0.0 is now **deprecated**: "wraps
  @w3c/webmcp-polyfill and adds temporary declarative tools; use @w3c/webmcp-polyfill directly". MCP-B
  appears to be the only shim that offers the declarative form API today.
- Framework helpers listed by Chrome: React `use-webmcp-tool` (GoogleChromeLabs), Angular
  (https://angular.dev/ai/webmcp), Vue `useWebMCP` in `@vueuse/core`.
- Dev tools: a Chrome DevTools WebMCP panel (https://developer.chrome.com/docs/devtools/application/webmcp),
  the "Model Context Tool Inspector" extension, and the GoogleChromeLabs example agent extension
  (https://github.com/GoogleChromeLabs/webmcp-extension/), which always trusts annotations.

## 9. How agents consume page tools

- **Browser (built-in) agents**: not through JavaScript. The spec's non-normative "Page observations"
  (`index.bs` lines 1800-1925) describes the browser taking an *observation*: an implementation-defined
  snapshot with a tool map keyed by document (`origin`, `tools`, `tools ready`) plus anything else the user
  agent likes ("annotated screenshots of the page, parts of the accessibility tree, etc."; see Chromium's
  Annotated Page Content). The spec "does not prescribe the format in which tools are exposed to the
  browser agent. Browsers are free to distill and expose tools via Model Context Protocol, other
  proprietary 'function calling' methods, or any other way." Calls run on the page's event loop through
  the "webmcp task source".
- **In-page JavaScript agents** (including cross-origin iframes such as a chat widget): `getTools()` and
  `executeTool()`, gated by the two-sided opt-in.
- **Extensions**: no first-class WebExtension API. The GoogleChromeLabs example extension (commit
  `f66f8ec`, 2026-12-09) uses an ordinary **content script** that calls `document.modelContext.getTools({fromOrigins})`
  and `document.modelContext.executeTool(tool, inputArgs)` and listens to `ontoolchange`. Results are
  relayed to the side panel over `chrome.runtime` messaging (`extension/content.ts` lines 32-130). So any
  extension can consume page tools as an "in-page agent", within the same-origin and `fromOrigins` rules. A third-party issue says Claude in Chrome
  can reach tools only via page JavaScript, with "no native WebMCP support"
  (https://github.com/filecoin-project/agents/issues/8; UNVERIFIED). Mozilla's position asks for
  WebExtension and WebDriver BiDi integrations, and the draft Agentic Web WG charter puts WebDriver/BiDi
  extensions in scope.
- **MCP clients** (Claude Desktop, Cursor and others) need a bridge to reach page tools, for example MCP-B.

## 10. Relation to MCP proper

- Not an MCP binding. Same vocabulary (tools, JSON Schema inputs, `readOnlyHint`-style annotations), but no
  JSON-RPC, transports, resources, prompts or sampling. README "Alternatives considered §1": full MCP
  "lacks native web concepts like origins, standard browser permissions, DOM integration, and tab-level
  lifecycle management", and coupling to it "would hinder backward compatibility".
- The spec references MCP non-normatively (`433a194`, 2026-09-28). The progress-reporting open question
  points at MCP Progress (2025-11-25 revision).
- Chrome's framing (https://developer.chrome.com/docs/ai/webmcp/compare-mcp, updated 2026-10-27): MCP is
  "a call center" (server, always on, its own credentials). WebMCP is "an in-store expert" (in the page,
  only while it is open, the user's session, the site's own UI). "Building blocks: Tools only."
- Critics: Mozilla calls the name "misleading ... There is no MCP here"; WebKit says "this is not really an
  MCP binding" and that it belongs with `postMessage`-style messaging. The generalized re-shape partly
  concedes this point.

## 11. Other ways a page can be agent-operable (where WebMCP sits)

The spectrum runs from "the agent works it out" to "the site declares it":

| Layer | What the agent gets | Who does the work | Source |
| --- | --- | --- | --- |
| **Pixels / computer use** | Screenshots in; mouse and keyboard actions out | Agent (vision model), no site cooperation | Anthropic computer use tool, a client-side tool with actions such as `screenshot`, `left_click`, `key` and `mouse_move`: https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool ; OpenAI Responses `computer` tool: https://developers.openai.com/api/docs/guides/tools-computer-use |
| **Browser-extension agents (DOM, screenshots, injected JS)** | Screenshots plus DOM and actions through content scripts | Agent | Claude in Chrome "takes screenshots of the tabs it's working in", with injection classifiers and action confirmations: https://support.claude.com/en/articles/12902428-using-claude-in-chrome-safely . domfarolino cites agent extensions "injecting JavaScript" and `chrome.debugger` as the norm: https://github.com/WebKit/standards-positions/issues/670 |
| **Accessibility tree / ARIA / semantic HTML** | Roles, names and states of controls | Site, through ordinary a11y work that serves humans too | Lighthouse "Accessibility for agents": "Agents review the accessibility tree to identify interactive elements" (https://developer.chrome.com/docs/lighthouse/agentic-browsing/accessibility-for-agents). The spec says observations may include "parts of the accessibility tree" and points to Chromium Annotated Page Content. **WebKit's position is that this layer is where the fix belongs** ("close it in the platform's shared layers (HTML and ARIA)") |
| **WebMCP declarative** | Forms as typed tools, with the browser filling and the user (or autosubmit) submitting | Site, through attributes on existing forms | Section 3 |
| **WebMCP imperative** | Named, described, JSON-Schema-typed functions running in the page with the user's session | Site, through JavaScript | Section 2 |
| **Content and discovery files** | Text and links, not actions | Site | llms.txt v2.1 (markdown overview at `/llms.txt` or any subpath; `.md` page twins; `rel="describedby"`): https://llmstxt.org/ . Agentic Resource Discovery `ard.json` (catalogues MCP servers, A2A agents and agent skills at `/.well-known/ard.json`): https://developer.chrome.com/docs/lighthouse/agentic-browsing/ard |
| **Agent Skills** | Instructions, scripts and references (`SKILL.md` with `name`/`description` frontmatter, loaded progressively) | Site or vendor, delivered out of band | https://agentskills.io/specification . WebMCP issue #161 asks whether pages should expose a "skill" that coordinates tools, and the draft Agentic Web WG charter lists "skills scoped to the page". (vibehyper's hyperplot tenant already publishes an Agent Skill under `/.well-known/agent-skills/`, per the project CLAUDE.md.) |
| **Backend MCP server** | Tools, resources and prompts over JSON-RPC (stdio or Streamable HTTP) | Site runs a server, with its own auth | https://modelcontextprotocol.io/ ; Chrome compare page above |

**Chrome scores all of this.** Lighthouse has an "Agentic browsing audits" category
(https://developer.chrome.com/docs/lighthouse/agentic-browsing/scoring) with: Registered WebMCP tools; Forms
missing declarative WebMCP (flags `<form>` without both `toolname` and `tooldescription`, and for now
"informational and does not result in any warnings"); WebMCP schema validity; llms.txt (server error fails,
404 is N/A); ard.json; Accessibility for agents; Layout stability. Pages last updated 2026-05-05 (ard
2026-10-20). Note that Lighthouse still promotes the declarative attributes that the spec dropped in October.

The README (section "Existing web actuation techniques") positions WebMCP as an *alternative* to
screenshot and DOM actuation that "will not conflict with" it: agents fall back to general automation when
tools are insufficient. WebMCP is "not designed for ingestion by accessibility technology" (README goals;
issue #91). That clause is the root of WebKit's "fork" objection.

## 12. What this means for handrail (my analysis, not sourced fact)

- **Hypermedia already holds the semantics WebKit says belong in HTML.** An `hx-post` element carries its
  verb, URL, target and (with a label or `aria-description`) its purpose. handrail can stand on both sides
  of the debate: it *derives* WebMCP tools from declarative HTML that also serves humans and assistive
  tech, rather than adding a parallel JS layer. This matches WebKit's "parity" invariant and the draft
  WG charter's "Parity with the human interface" scope item.
- **Target `document.modelContext.registerTool()` (imperative) today**, behind a thin adapter:
  - `name` from an attribute (validated against `[A-Za-z0-9_.-]{1,128}`), `description` from an attribute or
    the accessible description, `title` from the accessible name.
  - `inputSchema` synthesized from the element's form or `hx-include` inputs. Reuse Chrome's declarative
    mapping rules (`name`, label then `toolparamdescription` then `aria-description`, `<select>` to
    `anyOf`/`enum`, `required`), so both paths produce the same schema.
  - `execute` fires the element's own htmx request with the agent's arguments, then resolves with something
    derived from the swap. Candidates: the response text, a `<script type="application/ld+json">` in the
    response (echoing the old #135 idea), or a server header. Honour `{signal}` by aborting the htmx
    request.
  - `annotations`: `readOnlyHint` for `hx-get`, and `consequentialHint` opt-in (perhaps default true for
    `hx-delete`, an attribute present in htmx 4.0.2).
  - Register after htmx processes new content and unregister on cleanup. The vendored htmx 4.0.2 build
    contains the event names `htmx:after:process`, `htmx:after:swap`, `htmx:after:settle` and
    `htmx:before:cleanup`. It does **not** contain `htmx:load`, the htmx 1/2 name. Abort a per-element
    `AbortController` on cleanup. Call `waitForToolsUntil()` (Chrome 160+, feature-detect it) around swap
    processing.
- **Native `<form hx-post toolname=...>`** is a possible zero-JavaScript path. It is risky: the declarative
  API is out of the spec, browser-filled forms submit through the native path, and htmx would need to
  intercept `agentInvoked` and call `respondWith`. Treat it as an experiment, not the core.
- **Polyfill story for the demo:** vendor `@w3c/webmcp-polyfill`'s `dist/polyfill.js` so the plate works in
  any browser, with an in-page "agent" panel calling `getTools()`/`executeTool()`. Be honest that a real
  browser agent needs Chrome or Edge with the origin trial or flag, or Opera.
- **Fix the hub placeholder copy:** `navigator.modelContext` is now `document.modelContext`.
- **Expect churn:** `window.toolManager` + `naturalLanguageProperties` (the generalized explainer), a
  `native-agent` exposure keyword, the MPA `waitForToolsUntil` cutoff (#328), and agent-identity work in the
  Agentic Web WG.

## 13. Open questions (unverified or unresolved)

1. Does Gemini in Chrome actually call WebMCP tools in Chrome stable as of 2026-12? Only third-party
   reports say "coming soon".
2. When does the Chrome origin trial end (milestone), and is anything planned for shipping by default?
   Chrome Status was not read.
3. Is the declarative `<form toolname>` path still live in Chrome 160 now that the spec has dropped it? And
   how does a browser-filled form behave when htmx intercepts its submit (`agentInvoked`,
   `respondWith`)?
4. Will the generalized explainer replace `document.modelContext` (with `window.toolManager`), and on what
   timeline? Will Chrome keep `document.modelContext` as an alias?
5. How does ChatGPT Desktop consume page tools (is there an embedded browser)? implementation-status.md
   gives no detail. The same question applies to Opera's "first browser company" claim versus that entry.
6. What does Chrome's secure-tools guidance actually recommend
   (https://developer.chrome.com/docs/ai/webmcp/secure-tools)? Not read.
7. What is the status of the W3C TAG review (w3ctag/design-reviews#1238) and of the Agentic Web WG charter
   (Advisory Committee review, start date)?
8. What exactly does "Registered WebMCP tools" / "WebMCP schema validity" in Lighthouse check, and which
   JSON Schema subset will the spec allow (the WIP gist linked from generalized-tool-calling.md)?
9. Does the polyfill's in-page path work under vibehyper's CSP (`script-src 'self'`, no inline) when
   vendored? Probably yes for `dist/polyfill.js` via `<script src>`, but untested.
