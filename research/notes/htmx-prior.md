# handrail: htmx-prior notes

htmx 4 extension API, prior art on agent-first hypermedia, and hyperplot as a repo model.
Researched 2026-12-13. Local files were read only, with one exception: I ran two pure HCON-parse
snippets with `node -e`, extracted from htmx's own source. No repo was cloned and no web content was executed.

**Evidence tiers used below**
- **[src]**: read in the local source, with file:line.
- **[read]**: fetched and read in full.
- **[excerpt]**: search-result snippet only, not read in full. Treat as a lead.
- **[null]**: searched and not found. That only means these queries found nothing, not that nothing exists.
- **[inference]**: my reasoning. It is not stated by any source.

---

## 0. Source baseline

- **Unminified htmx 4.0.2.** It was read from npm `htmx.org@4.0.2` `dist/htmx.js` (installed in a local hyperplot checkout; byte-identical, sha256 `2d0a5a6e…85d3`, to https://github.com/bigskysoftware/htmx/blob/b3ad39a947fe6ee48dd5e9958959e24964dac430/dist/htmx.js , tag v4.0.2) (2374 lines, `this.version = '4.0.2'` at :185). Its `dist/htmx.min.js` is **sha256-identical** to vibehyper's vendored `site/assets/vendor/htmx.min.js` (`fd25ba3f…aabd`). So every `htmx.js:NNN` cite below describes exactly what vibehyper ships. [src]
- **The npm 4.0.2 package also ships:**
  - `dist/skills/*.md`, the htmx team's own Agent Skills, including `htmx-extension-authoring.md`;
  - `dist/htmax.js`, htmx bundled with sse, ws, preload, browser-indicator, download, hx-pending, hx-targets, hx-live, history-cache, upsert and alpine-compat (`htmax.js:2376` sets `htmx.version += "-htmax"`);
  - `dist/ext/*` (sse, ws, ptag, preload, live, upsert, …). [src]
- **The vendored hyperplot files** (`site/assets/vendor/hyperplot/hx-plot*.js`, `.css`) are sha256-identical to hyperplot's `client/` at `ba2d323` (2026-12-11, two README commits after v0.13.0; https://github.com/ironystock/hyperplot/tree/ba2d3231b5dc00bc9892749aa2379a49e20573b7/client). [src]
- **Official docs:** the htmx Extension Authoring Guide, https://four.htmx.org/docs/extension-authoring-guide (Firecrawl cache 2026-12-11) [read]. Its hook tables and internal-API list match the source. The bundled skill (`dist/skills/htmx-extension-authoring.md`) is more complete: it adds `htmx_confirm`, `htmx_response_error`, the morph hooks and `htmx_process_<type>`. [src]

---

## 1. htmx 4 extension API, precisely (from htmx.js 4.0.2)

### 1.1 Registration
- **`registerExtension(name, ext)`** (`htmx.js:230-238`):
  - returns `undefined` on success, so `init` being called is the acceptance signal;
  - returns `false` and does nothing if `config.extensions` is non-empty and doesn't list `name` (split on `/,\s*/`), or if `name` is already registered;
  - otherwise calls `ext.init(internalAPI)` once, then pushes **every own key** of `ext` into `#extMethods` (a Map from key to an array of fns).
  - There is no `hx-ext` attribute: an extension is page-global once registered.
- **The whitelist** comes from `<meta name="htmx-config" content='{"extensions":"sse,ptag,plot"}'>`. It is read once in the constructor (`htmx.js:207-212`). The registered name, not the file name, is what counts (skill doc :67-71).
- **Hook dispatch** is `#triggerExtensions` (`htmx.js:1530-1542`). The event name has `:` replaced by `_` (`htmx:config:request` becomes `htmx_config_request`). Fns run in registration order. Returning `false` or setting `detail.cancelled = true` cancels, and then the DOM event is not dispatched (`trigger()` checks `detail.cancelled`, :1587-1597).
  - **Every htmx event** is hookable this way, including events other extensions emit through `api.triggerHtmxEvent`.
  - **Extension-only hooks**, never dispatched to the DOM: `htmx_before_morph_node`, `htmx_before_morph_attr`, `htmx_after_implicitInheritance` and `htmx_process_<type>` (skill doc :141-143; `#processPartials` :1153-1182 calls `#triggerExtensions(templateElt, 'htmx:process:' + type, {ctx, tasks})` for any `<template hx type="X">` other than `partial`).
- **`handle_swap(style, target, fragment, swapSpec)`** is called only for swap styles core doesn't know (`htmx.js:1456-1470`). The first truthy return wins; an array return becomes `newContent`.
- **Internal API** (`htmx.js:155-177`):
  - `HCON`, `attributeValue`, `parseTriggerSpecs`, `determineMethodAndAction`, `createRequestContext`, `collectFormData`, `getAttributeObject`, `insertContent`, `morph`, `isSoftMatch`;
  - `initSecurity(ttPolicy, syncFn, asyncFn)`, `onTrigger(elt, spec, handler)`, `htmxProp(elt)`, `triggerHtmxEvent(elt, name, detail, bubbles)`, `executeJavaScript`.
  - `#handleTriggerEvent` and `#issueRequest` are **not** exposed.
- **Public methods relevant to an extension:** `htmx.ajax(verb, path, options)` (:1599-1625), `htmx.swap(ctx)` (async, :1268), `htmx.process(root, force)` (:935), `htmx.trigger(elt, name, detail, bubbles)` (:1587), `htmx.parseInterval` (:1579), `htmx.on`, `htmx.find`, `htmx.findAll`, `htmx.timeout`.

### 1.2 Lifecycle
- **Element init.** `process(root)` (:935-960):
  - fires `htmx:before:process`, then installs `hx-on` handlers;
  - calls `#initializeElement` only for elements matching `#actionSelector`, which is `[hx-action],[hx-get],[hx-post],[hx-put],[hx-patch],[hx-delete],[hx-query]` plus the `data-hx-` prefixed forms (:153), and for boosted `a`/`form`;
  - fires `htmx:after:process` on the root.
  - `#initializeElement` (:365-373) fires `htmx:before:init`, sets `elt._htmx = {listeners, triggerSpecs, initialized, eventHandler}` and `data-htmx-powered`, wires triggers, then fires `htmx:after:init`.
  - **Consequence:** `htmx_after_init` fires only for request-bearing elements. An attribute on any other element (a wrapper, a plain form with only `toolname`) needs a scan in `htmx_after_process`, as hx-plot does (`hx-plot.js:1214`). [src]
- **Content inserted by a swap** is processed after settle (`htmx.js:1502-1507`: `this.process(elt)` for each new node).
- **Cleanup.** `#cleanup(elt, force)` (:1007-1025):
  - walks `elt` and its `[data-htmx-powered]` descendants, and fires `htmx:before:cleanup` only on those with `_htmx`;
  - clears intervals, timeouts and observers, removes listeners, then fires `htmx:after:cleanup`.
  - **Called from:** swap removal (delete :1390, innerHTML :1416, textContent :1421, outerHTML :1427, outerSync :1434), morph `#removeNode` (:2163-2169), and `process(root, true)` (:941).
  - **Also on morph attribute change:** `#copyAttributes` sets `needsReinit` when any `hx-*` attribute is added, changed or removed, then calls `#cleanup(destination, true)`, which deletes `_htmx` so the element re-initializes (:2205-2228).
  - **Scope limit:** `htmx:before:cleanup` fires only for elements that have `_htmx`. A tool found by an `htmx_after_process` scan on a *non-request* element gets no cleanup unless the extension first calls `api.htmxProp(elt)`, which creates `_htmx` and sets `data-htmx-powered` (:353-359). hx-ws does this (`ext/hx-ws.js`, `api.htmxProp(element).ws ??= {}`).
  - **Not covered:** elements removed by non-htmx script get no cleanup. A tool registry must also check `isConnected` at call time, or observe mutations. [src]

### 1.3 The request pipeline and its hook points
`createHtmxEventHandler` (:375-384) runs `createRequestContext`, then `await #handleTriggerEvent(ctx)`, catching into `htmx:error`.

1. **`#createRequestContext(elt, evt)`** (:386-430) reads `hx-select`, `hx-select-oob`, `hx-target`, `hx-swap`, `hx-push-url`, `hx-replace-url`, `hx-confirm`, `hx-validate` and `hx-config` (merged into `ctx.request`, but `mode` is forced back to config, :425-428).
   - It builds `ctx.request = {validate, action, anchor, method, headers, abort, credentials:'same-origin', signal, mode}`.
   - Core headers (:436-447) are `HX-Request`, `HX-Source` (tag#id of the element), `HX-Current-URL`, `Accept: text/html`, plus `HX-Boosted`. `HX-Target` is added when a target resolves.
2. **`#handleTriggerEvent(ctx)`** (:471-545):
   - returns if `!elt.isConnected`;
   - for GET/DELETE, only the element itself as a form; otherwise `elt.form || elt.closest("form")`;
   - `#collectFormData` (:1808-1832) **returns `undefined` on failed validation, and the request silently stops with no event**;
   - merges `hx-vals` (sets `ctx.vals`), then **`ctx.values`** (each key replaces the body's, :496-501), then `hx-headers`;
   - sets `ctx.request.{form, submitter, body: FormData}`;
   - fires **`htmx:config:request`**, where the body is still `FormData`;
   - then `javascript:` actions, query-string encoding for GET/DELETE, or `URLSearchParams` unless the encoding is multipart.
3. **`#issueRequest(ctx)`** (:547-640):
   - **queue admission first.** `hx-sync` (:688-706) and `RequestQueue.admit` (:95-118) return `run`/`queued`/`dropped`, and the function returns immediately unless `run` (:555-559).
     - **The default strategy is `queue first`, with no `hx-sync` needed** (:690). With one request in flight, the next call on the same element (or sync element) queues, and any call after that is **silently dropped** (:110-117). This applies to every tool call, including on elements that also poll.
     - **A queued call** still runs later and fires `htmx:finally:request`; only the caller's promise resolved early.
     - **A dropped call** never issues a request and never reaches `finally`.
   - `hx-confirm`: fires `htmx:confirm` with `{ctx, issueRequest, dropRequest}`. If no handler cancels it, it falls back to `window.confirm(...)` (:567-576), **a blocking native dialog**.
   - then timeout, indicators and disabled elements;
   - **`ctx.fetch ||= window.fetch.bind(window)`** (:583), then fires `htmx:before:request`, then `await ctx.fetch(ctx.request.action, ctx.request)`;
   - after the response: `ctx.response = {raw, status, headers}`, `ctx.hx = {...HX-* response headers}`, `htmx:before:response` (cancellable; hx-sse takes the stream here), `ctx.text = await response.text()`, `htmx:after:request`, `htmx:response:error` on status 400 and above;
   - then `HX-Refresh`/`HX-Redirect`, `HX-Retarget`/`HX-Reswap`/`HX-Reselect`, status-code handling, `await this.swap(ctx)`;
   - `finally` (:621-639): awaits `ctx.extensionPromise` (an extension can hold the request open, as hx-sse.js:390 and hx-download.js:41 do), then the `HX-Trigger` events, then **`htmx:finally:request`**, then indicator cleanup and `requestQueue.continue`.
4. **`swap(ctx)`** (:1268-1327) makes the fragment, processes OOB and `<template hx type=partial>` tasks, the main task and `htmx:before:swap` `{ctx, tasks}` (cancellable). It updates history, inserts content (`htmx:before:settle`/`after:settle` per task), then fires `htmx:after:swap` and `htmx:finally:swap`.

**Where an extension plugs in.**
- **Request:** `htmx_config_request` edits the body `FormData`, headers or action.
- **Transport:** `htmx_before_request` sets `ctx.fetch` to any function returning a `Response` (or a Promise of one), or cancels.
- **Response:** `htmx_before_response` takes over the stream; `htmx_after_request` edits `ctx.text`.
- **Swap:** `htmx_before_swap`/`after_swap`, or `handle_swap` for new styles; `htmx_process_<type>` handles custom `<template hx type>` payloads.
- **Per-request state** lives on `ctx`; **per-element state** on `elt._htmx` via `api.htmxProp` (skill doc :334-337, :367-368). [src]

### 1.4 "Issue a request as the element would": three real routes
| Route | How | Keeps | Loses / caveats |
|---|---|---|---|
| **A. The element's own handler** | `api.htmxProp(elt).eventHandler(evt)` (the closure from :375) | Everything: same `createRequestContext`, form collection, validation, `hx-vals`, `hx-include`, `hx-headers`, `hx-sync`, `hx-confirm`, indicators, swap. `ctx.sourceEvent === evt`. | Bypasses the trigger wrapper (`hx-trigger` filters, `delay`, `throttle`, `once`, `changed`, :744-866). The returned promise resolves early if the call was queued or dropped, or if validation failed. |
| **B. Dispatch an event the element listens for** | `htmx.trigger(elt, name, {args})` or `api.triggerHtmxEvent`. The element lists it in `hx-trigger`, or the extension adds it at init with `api.onTrigger(elt, 'htmx:handrail:call', api.htmxProp(elt).eventHandler)`, which goes into `triggerSpecs` and `listeners` so cleanup removes it. | Everything in A, **plus** trigger filters and modifiers. **This is hyperplot's pattern:** it emits `htmx:plot:select`, the author writes `hx-trigger="htmx:plot:select"`, and `htmx_config_request` reads `ctx.sourceEvent.detail` and writes `hp-*` into the body (`hx-plot.js:270-279`, `:1079-1091`, `:716`; `docs/htmx.md:725-776`). | Fire-and-forget. `htmx.trigger` and `triggerHtmxEvent` build the event internally and return a boolean (:1587-1597), so the caller never holds `ctx.sourceEvent`. Correlate on the **`detail` object you pass** (`ctx.sourceEvent.detail === myDetail`), or dispatch your own `CustomEvent` and keep it. |
| **C. `htmx.ajax(verb, path, {source: elt, values, event, target, swap, headers, …})`** | :1599-1625. It builds the ctx from the source element's attributes, then **`Object.assign(ctx, options)`**, so custom keys and `values` (merged at :496-501) land on ctx, and even `fetch` would. | The element's target, swap, select, confirm and `hx-config`. Returns `#handleTriggerEvent`'s promise. | The caller must pass verb and path, from `api.determineMethodAndAction(elt, {})`. `hx-sync` still applies (the queue is keyed on the source), so the same early-resolve caveat holds. No trigger filters. |

- **Arguments in** [src]: `ctx.values` (route C) or `htmx_config_request` writing `ctx.request.body.set(k, v)` from `ctx.sourceEvent.detail` (route B).
  - Open policy question: should the agent's args override form fields, or fail when they conflict? hyperplot's `params()` never overrides an existing body or URL value (`hx-plot.js:1079-1091`).
- **Result out** [src]: capture in `htmx_after_request` or `htmx_finally_request` (`ctx.response.status`, `ctx.text`, `ctx.hx`), keyed on the call's `ctx` (tag it with a property via `Object.assign` in route C, or match the event or `detail` in route B).
  - **Some cases never reach `finally`:** a dropped call, a validation failure, a disconnected element, and a `config:request` cancel. These need a timeout, or a check made when the caller's promise settles without the ctx having been seen.
  - **A queued call** does reach `finally` later, so the result must come from the hook, not from the returned promise.
  - `ctx.request.abort` and `ctx.request.signal` exist (:416-418), so a WebMCP `signal` can be wired to `ctx.request.abort()`.
- **[inference] Sync window for `respondWith`.** `htmx:config:request` fires **synchronously** within the triggering event's dispatch, unless `hx-vals` or `hx-headers` use `js:` (awaited, :494-505) or the trigger has `delay`/`throttle`. So an extension could call a synchronous-only method on the source event (such as declarative WebMCP's `SubmitEvent.respondWith`, §2.2) from `htmx_config_request`. Whether `respondWith` must be called synchronously is **unverified**.
- **Generic "snapshot/act" shape** [inference from src]: the per-element-tool shape (the hub placeholder) is one option. An extension could instead enumerate affordances generically:
  - **snapshot:** every `[data-htmx-powered]` element, with `api.determineMethodAndAction(elt, {})`, `elt._htmx.triggerSpecs`, its target, and a label from the accessible name;
  - **act:** invoke one by reference through route A or C.
  This is the htmx analogue of ui-sdk's `snapshot`/`act`/`query` (§2.2), and it needs no author markup.
- **hx-confirm seam** [src]: an extension handling `htmx_confirm` can call `detail.issueRequest()` or `detail.dropRequest()` and return `false` to suppress `window.confirm`. That is the natural place for a human-in-the-loop policy on agent calls. WebMCP's `consequentialHint` annotation (§2.2) is the matching agent-side signal [inference].

### 1.5 Attribute conventions (the task's `hx-<ext>-*` premise is wrong for htmx 4)
- **htmx 4 extensions namespace with a colon:** `hx-sse:connect`, `hx-sse:close`, `hx-ws:connect` (`ext/hx-sse.js:9,297,337`; `ext/hx-ws.js:472`), and hyperplot's `hx-plot:autosize`, `hx-plot:brush`.
  - **Alternative spellings:** `data-hx-` (`config.prefix`, default `"data-hx-"`, :188) and `config.metaCharacter` replacing `:` (:2361-2367).
  - **hyperplot spells every variant explicitly** (`hx-plot.js:343-358`; spec §6.2).
  - **`attributeValue` handles suffixes:** `:inherited` and `:append`. Inheritance is explicit in 4.x (`implicitInheritance:false`, :204).
- **Events** are `htmx:<ext>:<action>` (`htmx:plot:select`, `htmx:sse:error`). Config is `htmx.config.<ext>`, plus per request the `<ext>` key of `hx-config` (hx-sse pattern; hyperplot ADR 0005 "Names" table). Registered names are lowercase (`sse`, `ptag`, `plot`); files are `hx-<name>.js`.
- **So for handrail:** attributes like `hx-handrail:tool` / `hx-handrail:describe` (or a short ext name), events `htmx:handrail:call` / `htmx:handrail:result`, config `htmx.config.handrail`.
  - **The hub placeholder's `hx-tool` doesn't follow the convention.** It is still an `hx-` attribute, so changing it in a morph triggers re-init (:2210), which is useful for re-registering a tool.
  - **[inference]** A *plain* `hx-tool` would also squat a core-looking name; prefer the namespaced form.

### 1.6 Whole-second polling caveat: root cause
- **What happens** [src]. HCON was extracted from htmx.js and run. `parseTriggerSpecs` and `parseInterval` were hand-copied from :322-331 and :1579-1585 for the repro; the `every` branch at :844 was checked by grep.
  - `#parseTriggerSpecs` (:322-331) spreads `HCON.parse(rest)` onto the spec. HCON treats a **bare dotted key as a path** (:41-47, "bare a.b → {a:{b:…}}").
  - So `every 1.5s` parses to `{name:"every","1":{"5s":true}}`. The `every` branch takes `Object.keys(spec).find(k => k !== 'name')` (:844). Integer-like keys sort first in JS, so it gets `"1"`, and `parseInterval("1")` is **1 ms**: the element polls every millisecond.
- **What works** (verified): `every 2s` gives 2000, and `every 1500ms` gives 1500, because there is no dot.
- **Modifiers are fine:** `delay:1.5s` gives 1500, because the value side isn't path-split.
- The vibehyper rule ("whole-second intervals only") is safe. The exact rule is "**no `.` in an `every` interval; use `ms`**". Whether a later 4.x fixes it is unchecked (open question).

### 1.7 Gotchas relevant to handrail (from hyperplot's `docs/htmx.md:1167-1235`, at `ba2d323`)
- No `hx-ext`.
- 4xx/5xx responses swap: set `noSwap:[204,304,"4xx","5xx"]`.
- Don't `defer` htmx or its own extensions, because a deferred htmx 4.0.2 can start before a deferred extension registers.
- Morphs strip attributes the server didn't send (use `morphIgnore`).
- `load` fires before other extensions read their attributes (use `load delay:1ms`).
- **Tool-registry implication [inference]:** a registry must tolerate re-init churn on morph, and each registration fires a separate `toolchange` (WebMCP issue #374, in spec Issues Index [read]).

---

## 2. Prior art: agent-first hypermedia

### 2.1 Read in full
- **"Hypermedia Friendly Model Context Protocol App Architecture"**, by Sung Oh (not Carson Gross), htmx.org essay, 2026-03-18. https://htmx.org/essays/mcp-apps-hypermedia/ [read]
  - The direction is **the reverse of WebMCP**: an MCP App's iframe UI calls the *host's* server tools.
  - They tried htmx and chose **fixi** because htmx is "heavily geared towards processing HTTP requests" (history, push-url). Fixi's `fx:config` lets them replace `cfg.fetch` with `app.callServerTool({name, arguments})` for any `fx-action="tool:…"`. Form fields become the arguments, and the tool returns `structuredContent.html`, which fixi swaps.
  - Credits Carson Gross for encouraging the post.
  - **[inference]** htmx 4's `ctx.fetch` override in `htmx_before_request` (:583; the preload ext uses it, skill doc :283-289) is the same seam. An htmx 4 extension could offer `hx-post="tool:name"`-style MCP-Apps transport alongside WebMCP publishing.
- **"HATEOAS is for Humans"**, Carson Gross, intercoolerjs.org, 2016-05-08. https://intercoolerjs.org/2016/05/08/hatoeas-is-for-humans.html [read, partial: the TLDR and the opening sections only]
  - Quote: "Humans are uniquely positioned to take advantage of the power of HATEOAS in a way that machines are not (yet) because they have agency."
  - The "(yet)" is the hook for an agent-first hypermedia argument.
- **"Hypermedia Clients"**, Carson Gross, 2023-01-28. https://htmx.org/essays/hypermedia-clients/ [read]
  - Argues that creating a good hypermedia *client* is "the really hard part", and that we should "lean towards using (and extending) existing clients", i.e. the browser.
  - **[inference]** Supports handrail's stance of extending the browser for agents, rather than a parallel JSON API for them.
- **WebMCP spec**, W3C Web ML CG Draft Community Group Report, **10 December 2026**. https://webmachinelearning.github.io/webmcp/ [read; IDL Index]
  - The IDL: `partial interface Document { [SecureContext, SameObject] readonly attribute ModelContext modelContext; }`.
  - `ModelContext : EventTarget` has `registerTool(ModelContextTool, {exposedTo, signal})`, `waitForToolsUntil(promise)`, `getTools({fromOrigins})`, `executeTool(Tool, inputObject, {signal}) → Promise<DOMString>`, and `ontoolchange`, `ontoolactivated`, `ontoolcancel`.
  - `ModelContextTool = {name, title?, description, inputSchema?, outputSchema?, execute(input, {signal}) → Promise<any>, annotations?}`; `ToolAnnotations = {readOnlyHint, untrustedContentHint, consequentialHint, debugging}`.
  - **Unregistration is the `signal` option.** There is no `unregisterTool`, `provideContext` or `requestUserInteraction` in this IDL.
  - **The hub placeholder's `navigator.modelContext` is stale against the spec.** It sits on `document`.
  - Corroboration only: webmcp issue #415 (one reporter, opened 2026-12-13, https://github.com/webmachinelearning/webmcp/issues/415 [read]) says that in Chrome 157 with the origin trial, `navigator.modelContext` is `undefined` and agents that look there conclude the page has no tools. reka-ui's `agent/webmcp.ts` comment [excerpt] says `document` in the current spec and `navigator` in early Chrome builds: https://github.com/unovue/reka-ui/blob/cd80fa2cce08164deaabf4779f9be163dce2397f/packages/core/src/agent/webmcp.ts
- **Chrome "Declarative API"** page (published 2026-05-18, updated 2026-09-25): https://developer.chrome.com/docs/ai/webmcp/declarative-api [read]. **These are Chrome docs, not in the CG IDL index, and they cover forms only.**
  - **Attributes:** `<form toolname tooldescription>`; per-field `toolparamdescription` (else the `<label>`, else `aria-description`); `toolautosubmit`. Removing `toolname` or `tooldescription` unregisters the tool.
  - **On invoke:** the browser focuses and fills the form.
  - **Submit events:** `SubmitEvent.agentInvoked` and `SubmitEvent.respondWith(Promise)`; call `preventDefault()` first. The resolved value goes back to the model.
  - **Activity:** `toolactivated` and `toolcancel` events fire on `document.modelContext`.
  - **Styling:** CSS `:tool-form-active` and `:tool-submit-active`.
  - Overview page: https://developer.chrome.com/docs/ai/webmcp [read] (updated 2026-10-07). It covers the origin trial from Chrome 149, the `tools` Permissions Policy (default `self`; `allow="tools"` for cross-origin iframes), and states "primarily designed for local browser workflows with a human in the loop."
  - **Open question, not a finding:** `<form hx-post=… toolname=… tooldescription=… toolautosubmit>` might already work with no extension. htmx's `submit` trigger calls `preventDefault` (:712-717) and issues the request. What would be missing is `respondWith`, so the agent gets no htmx response back. If so, handrail narrows to three things:
    1. a thin bridge (`agentInvoked` leads to `respondWith(promise resolved from htmx_finally_request)`);
    2. non-form elements (a button with `hx-post`), via imperative `registerTool`;
    3. lifecycle (re-register on swap, unregister on cleanup).
    Untested.

- **ACM Hypertext 2026 (37th ACM Conference on Hypertext), "A Cost Model for Token Consumption of Hypermedia and the Model-Context-Protocol in Agentic Loops"**, https://dl.acm.org/doi/full/10.1145/3800935.3830851 [read: page summary only, not the full paper]
  - Hypermedia means dynamic discovery; MCP means static tool lists.
  - Cost splits into *representational* efficiency (tokens per piece of information) and *architectural* efficiency (number of tool calls), with quadratic token growth as task complexity rises.
  - The authors suggest architectural efficiency dominates, and call for empirical validation.
  - **Most rigorous HATEOAS-for-LLMs source found.**

### 2.2 Excerpt only (leads; not read in full)
- **HATEOAS-for-agents essays** (claims are the search snippets only):
  - Nordic APIs, "HATEOAS: The API Design Style That Was Waiting for AI": https://nordicapis.com/hateoas-the-api-design-style-that-was-waiting-for-ai/
  - Code On Time, 2025-12, "Why HATEOAS is the Native Language of AI": https://codeontime.com/blog/2025/12/hateoas-is-the-native-language-of-ai
  - "From HATEOAS to MCP: Guiding AI Agents Through State Machines" ("if you control what tools the agent can see, you control what it can do"): https://thecout.com/blog/mcptooling/
  - J. Hamilton, "HATEOAS as the Cure for MCP Tool Bloat?": https://jaystevenhamilton.medium.com/hateoas-as-the-cure-for-mcp-tool-bloat-7c60dfdbde05
  - CEUR-WS Vol-4084 short9 (2025), LLM-agent systems with HATEOAS: https://ceur-ws.org/Vol-4084/short9.pdf
- **ui-sdk.dev WebMCP page:** `registerTools(agent, {allow})` exposes `snapshot`, `act` and `query` on `document.modelContext` from `@ui-sdk/react/agent`. That is generic tools over a component graph, not one tool per action. https://ui-sdk.dev/docs/agents/connect-an-agent/webmcp. **This is a lead for the sibling (UI SDK) slice;** not chased here.
- **Generative UI with hypermedia:**
  - P. Alvarez Vecino, "AI is the new UI: Generative UI with FastHTML" (the LLM server sends complete HTML, not JSON): https://medium.com/@pol.avec/ai-is-the-new-ui-generative-ui-with-fasthtml-e8cfcc98e5b5
  - FastHTML + HTMX GenUI tutorial: https://awesomegenerativeui.com/resources/fasthtml-genui-tutorial
  - MLOps Community, "Finding the Holy Grail of AI Agent UIs: … to A2UI". **A counterpoint:** the snippet says "HTMX couples the agent too…" (truncated). https://home.mlops.community/public/blogs/finding-the-holy-grail-of-ai-agent-uis-from-ai-orchestrated-development-to-a2ui
  - CopilotKit generative-ui (AG-UI, A2UI, MCP Apps examples): https://github.com/CopilotKit/generative-ui
  - MCP-UI (named in the Sung Oh essay as the React-leaning toolkit): https://mcpui.dev/
- **Polyfills and agent-side helpers:**
  - `@mcp-b/global`, a `navigator.modelContext` polyfill (per webmcpnet/awesome-webmcp; https://github.com/webmcpnet/awesome-webmcp)
  - `hadarge/webmcp-agent-skill`, the agent-side instruction file from issue #415: https://github.com/hadarge/webmcp-agent-skill
  - Fastly, "WebMCP on Demand" (edge-annotated forms): https://www.fastly.com/blog/instantly-ai-agent-ready-webmcp-on-demand
- **htmx and AI tooling:** htmx discussion #3568 (llms.txt support): https://github.com/bigskysoftware/htmx/discussions/3568. This is docs for agents, not an agent runtime.
- **jonasneves/webmcp,** a browser runtime that keeps a tool surface live with app state: https://github.com/jonasneves/webmcp
- **zapstudio `webmcp`,** a framework-agnostic `document.modelContext` wrapper: https://www.zapstudio.dev/docs/webmcp
- **TanStack AI WebMCP tools:** https://tanstack.com/ai/latest/docs/tools/webmcp
- **redoc's `agent-tools/webmcp.ts`** (one shared signal unregisters all): https://github.com/redocly/redoc/blob/8c3cd6f5ec3a463be36653802e312b4bc5bcc1ec/src/services/agent-tools/webmcp.ts
- **wmcp.dev,** a WordPress plugin adding declarative attributes to form plugins (via the yigitkonur/awesome-webmcp list): https://github.com/yigitkonur/awesome-webmcp
- **webmcp issue #234,** a production Rails + Inertia + Svelte app on the Chrome 149 origin trial: https://github.com/webmachinelearning/webmcp/issues/234
- **Carson Gross on AI.** "I think AI is gonna be very hard on HTMX" is from a **secondary** takeaways page (https://neciudan.dev/takeaways/hypermedia-at-scale-with-carson-gross), unverified against the talk. Related essays not read: https://htmx.org/essays/working-with-ai/, https://htmx.org/essays/code-is-cheap/, https://htmx.org/essays/universities-and-ai/.
- **htmx ships agent-facing docs:** `llms.txt` and `llms-full.txt` linked from four.htmx.org pages [read, in the authoring-guide header], plus `dist/skills/*` [src]. These are for agents *authoring* htmx, not agents *using* htmx pages.

### 2.3 Searched, not found [null]
- **Queries** (Firecrawl web plus developer index, 2026-12-13): "htmx webmcp navigator.modelContext hx-post tool github"; "htmx extension WebMCP registerTool modelContext hx-post agent tools"; "htmx 'webmcp' OR 'modelContext' extension declarative hx"; "Datastar hypermedia AI agents MCP data-star"; "Datastar MCP agent OR Hotwire Turbo MCP agent tools webmcp"; "Turbo Stimulus Hotwire WebMCP modelContext controller agent tools"; "htmx MCP server hypermedia agent tools HTML fragments github"; "generative UI htmx LLM generates HTML fragments hypermedia agent".
- **No htmx-specific WebMCP extension surfaced. No Datastar, Hotwire/Turbo or Stimulus agent or WebMCP integration surfaced. No htmx-specific MCP server or runtime surfaced** (only skills or docs for *writing* htmx with AI, and GenUI tutorials).
- **Framework integrations that did surface:** React (ui-sdk, TanStack), Vue (reka-ui), Svelte/Inertia (issue #234) and WordPress (wmcp.dev).
- **[inference]** The hypermedia-framework slot looks open as of these searches.

---

## 3. hyperplot as the repo model (hyperplot at `ba2d323`, 2026-12-11; 2 commits after tag v0.13.0 = `cfb8226`)

- **Layout** (`docs/adr/0006-monorepo-layout.md` table; `CLAUDE.md:35-60`):

  | Path | Contents |
  |---|---|
  | `client/` | the extension (npm `htmx-ext-plot`), plus `hx-plot.css`, two companion scripts, `build.mjs` (size budget), Node tests, `browser/` Playwright tests |
  | `spec/` | `spec.md` (1805 lines, "Spec version 1", RFC 2119), `conformance/` fixtures plus `params.json`, `hpcheck/` (stdlib Python checker) |
  | `plot/` | the Go reference server (goldens in `plot/testdata/`) |
  | `hx/`, `scale/`, `internal/` | Go helpers; `hx` = htmx server helpers: polling tags, SSE `Stream`, `Partial`, `Size`, `Selected`/`Brushed` gesture readers |
  | `examples/` | Go basic, gallery, variants, charttypes, dashboard, sensors and builds; 14 one-file `recipes/`; `python/` and `node/` servers |
  | `docs/` | DESIGN.md (4953 lines), `htmx.md` (1314-line integration guide), `implementing-a-server.md` (875-line Python walk-through), `adr/0001-0008`, `brand/`, `design/`, and `*_test.go` files that test the docs |
  | `.github/` | the files listed below |

- **Product framing.** ADR 0005 (`docs/adr/0005-htmx-community-first.md`, accepted 2026-11-26): "The htmx extension is the product; Go is its reference server".
  - A language-neutral wire spec with three cumulative conformance levels (static, live, interactive; `spec/spec.md:93-124`) and versioning rules (§2.3).
  - The "Names" table fixes: npm `htmx-ext-<x>`, file `hx-<x>.js`, registered name, `hx-<x>:<attr>` attributes, `htmx:<x>:*` events, `htmx.config.<x>`, no custom swap style, and "authors write `plot`; servers read and write `hp`".
  - **Submission path:** host the docs in-repo, publish to npm, then one PR adding a bullet to `www/src/content/extensions/community.md` on bigskysoftware/htmx branch `four`.
  - The ADR states (unverified here) that the htmx team asked third-party extensions to stay off-site, citing Carson Gross closing bigskysoftware/htmx#3906 on 2026-09-22. **A direct template for handrail.**
- **The contract rule** (`CLAUDE.md:13-34`): spec.md and DESIGN.md change together, and any wire change updates the fixtures and needs a version decision.
- **Extension source shape** (`client/hx-plot.js`, 1252 lines, banner `/*! hx-plot 0.13.0 | MIT */`):
  - one IIFE, standalone or htmx mode decided once (`mode()`, :1179-1193);
  - `registerExtension('plot', ext)`, with `init: start` (so it does nothing if the whitelist refuses it, spec §6.1);
  - the hooks object (:1195-1235);
  - events go through `api.triggerHtmxEvent`, falling back to `CustomEvent` (:376-380);
  - a single global, `globalThis.hyperplot`, as the double-load guard (an own-property check);
  - test-only exports behind `__HYPERPLOT_TEST__` (:281-295).
- **Tests.**
  - Client: `node --test` with `fakedom.mjs` (dom, swap, brush, tween, conformance tests), plus `client/browser/*.browser.mjs` (11 files plus `harness.mjs`, seen by name only) on playwright-core.
  - Go: table tests, Examples, fuzz, benches, goldens.
  - The docs' code blocks are compiled or run by `docs/snippets_test.go` and `wire_test.go`, and links are checked (`CLAUDE.md:162-186`; the test files were seen by name only).
- **CI** (`.github/workflows/ci.yml`, **the only workflow; no release automation seen**):
  - lint: LF-only, a zero-dependencies check, gofumpt, vet, staticcheck, golangci-lint;
  - test: an OS × Go matrix with race and coverage, plus a golden-drift check;
  - fuzz smoke;
  - client: Node 22/24 `node --test`, `npm ci --ignore-scripts`, `npm run size`, the examples/node tests;
  - python: unittest for the example and the checker;
  - conformance: hpcheck against the fixture renderers and live servers.
  - **Supporting files:** `.github/` also holds CODEOWNERS, CODE_OF_CONDUCT, CONTRIBUTING, GOVERNANCE, SECURITY, PULL_REQUEST_TEMPLATE, ISSUE_TEMPLATE (bug and feature), and dependabot.yml. `Makefile` targets: help, test, py, nodeex, conformance, client, size, browser, race, vet, hygiene, lint, fmt, fuzz, golden, bench, cover, demo, check. `lefthook.yml` holds the git hooks.
- **Releases.**
  - CHANGELOG follows Keep a Changelog 1.1.0 plus SemVer, with "pre-1.0 minors may break, marked **Breaking**" (`CHANGELOG.md:1-8`).
  - Tags v0.2.0 (2026-11-29) through v0.13.0 (2026-12-11), 16 tags; first commit 2026-11-26; 196 commits. These are local git tags only; GitHub Releases were not checked.
  - The client `package.json` version tracks the module (0.13.0). `htmx.org >=4.0.2 <5` is an *optional* peer dependency (`client/package.json`).
  - **npm is not published yet** (`client/README.md`, "Installing"); Go serves the embedded copies via package `client`.
- **What handrail would copy [inference]:**
  - `client/` (the extension is the product), `spec/` (a wire spec: tool attributes, the request headers marking agent calls, result events, plus conformance fixtures), a reference server package (Go `hx`-style helpers to tell agent from human calls and return tool-friendly fragments);
  - `examples/` (Go plus Python/Node to prove language neutrality), `docs/htmx.md`-style patterns and gotchas, ADRs from day one;
  - the same CI shape and the same names table.

---

## 4. Takeaways for handrail's design (inference, flagged)
1. **The htmx 4 seams for an agent extension are all public or internal-API.**
   - **Discover:** an `htmx_after_process` scan, plus `htmx_after_init` for request elements.
   - **Invoke:** route B (event plus `onTrigger`, the hyperplot way) or route C (`htmx.ajax` with `source`).
   - **Inject args:** `htmx_config_request` or `ctx.values`.
   - **Return results:** `htmx_finally_request` keyed on ctx, plus a timeout for queue drops and validation failures.
   - **Human gate:** `htmx_confirm`.
   - **Lifecycle:** `htmx_before_cleanup` fires on swap removal, morph removal and `hx-*` attribute change, but only for elements with `_htmx` (call `api.htmxProp` on non-request tool elements).
   - **Queueing:** expect the default `queue first` to queue or drop rapid agent calls.
   - **Alternate transport:** `ctx.fetch` (MCP Apps / `tool:`).
2. **Target `document.modelContext`** (spec, 2026-12-10). Feature-detect `navigator` only as a legacy fallback. Unregister via `AbortSignal`.
3. **Chrome's declarative form API already overlaps.** handrail's value is likely in what it lacks: non-form elements, returning the htmx response (`respondWith` / execute result), swap-aware re-registration, consequential-action gating via `hx-confirm`, and a server-side contract (a request header for agent-invoked calls, tool-shaped fragments). The hub copy "The server can't tell" is a design choice, not a given: htmx already sends `HX-Source`, and an `HX-Agent`-style header is trivial.
4. **Two directions, one seam.** "Page publishes tools to the in-browser agent" (WebMCP) and "page inside an agent host calls host tools" (MCP Apps, per the Sung Oh essay) both route through ctx and fetch hooks.
5. **Use the colon-namespaced attribute convention,** not `hx-tool`.

---

## Open questions
1. Does `<form hx-post toolname tooldescription toolautosubmit>` already work as a WebMCP tool with no extension, and what does the agent get back without `respondWith`? Untested.
2. Must `SubmitEvent.respondWith` be called synchronously during dispatch (as `FetchEvent.respondWith` must)? Unverified. It decides whether `htmx_config_request` is early enough.
3. `document.modelContext` vs `navigator.modelContext` in *shipping* Chrome (157 origin trial) and in polyfills such as `@mcp-b/global`: the spec says `document`; issue #415 and the reka-ui comment corroborate this; the polyfill state is unverified.
4. Tool shape: one tool per element (the hub placeholder, `hx-tool`) or a generic snapshot/act/query surface (the ui-sdk shape)?
5. Do agent-supplied arguments override, merge with, or conflict-fail against the element's form fields and `hx-vals`?
6. Should the server see a marker for agent-invoked requests (an `HX-Agent`-style header, mirroring `SubmitEvent.agentInvoked`), contrary to the hub copy "The server can't tell"?
7. Does a later htmx 4.x fix the `every 1.5s` → 1 ms bug? Not checked; htmx 4.0.2 is assumed throughout.
8. The ADR 0005 claim that Carson Gross closed bigskysoftware/htmx#3906 on 2026-09-22 and asked for third-party extensions off-site was not verified against GitHub.
9. GitHub Releases for hyperplot were not checked; only the local tags were.
10. The hub placeholder's `hx-tool` attribute doesn't follow htmx 4's `hx-<ext>:<attr>` convention. Rename it?

## Housekeeping
- **Extra file in this folder:** while extracting, I also wrote the scraped WebMCP spec markdown (4377 lines) beside these notes in the session scratch directory. It is not part of this repo; read the spec itself at https://github.com/webmachinelearning/webmcp/blob/1fb314bc5a3c1acdacc9ee43791354432b897941/index.bs instead.
