# UI SDK (vercel-labs/ui): source read for handrail

Written 2026-12-13. Read-only source study, nothing installed or run.

## Provenance

- Repo: https://github.com/vercel-labs/ui. Shallow clone of `main` HEAD at clone time (`123792385d262fed6243714fc47d47025ed40097`), into a session scratch directory (not included in this repo). Permalink base: https://github.com/vercel-labs/ui/blob/123792385d262fed6243714fc47d47025ed40097/
- **Commit `123792385d262fed6243714fc47d47025ed40097`**, committed 2026-12-10T17:28:21Z, "fix(core): return focus to a menu's trigger after a press on blank space (#2169)".
- All package.json files at that commit say `0.1.0-beta.25`. The newest tag the GitHub API lists is `@ui-sdk/web@0.1.0-beta.25`. I did not check whether HEAD is the same tree as that tag.
- GitHub API, fetched 2026-12-13: created 2026-10-26T17:39:27Z, `pushed_at` 2026-12-12T16:00:57Z (later than my HEAD, so there may be newer commits), license Apache-2.0, about 9.0k stars. Description: "A library of behaviors for agents to build and drive the next generation of user interfaces."
- The npm scope is `@ui-sdk/*`, and the docs live at https://ui-sdk.dev. The internal name is "ui-sdk" and the README title is "UI SDK".
- Permalink base, used for the line refs below: `https://github.com/vercel-labs/ui/blob/123792385d262fed6243714fc47d47025ed40097/`. A ref like `packages/core/src/page/agent/agent.ts:4100` means that file at that commit.
- How each claim is sourced:
  - **[src]** I read it in the source at file:line.
  - **[docs]** The repo's own README or docs claim it. Not verified, since I ran nothing.
  - **[inf]** My inference.

---

## 1. What it is, in one paragraph

ui-sdk is a headless behavior library: keyboard, focus, selection, dismissal, popups, drag and drop, and ARIA. It also ships about 50 unstyled components built from those behaviors, with one core package and six framework adapters. **[src]** README.md, AGENTS.md.

The agent part is a small page-level bridge, `@ui-sdk/core/agent`. It discovers every live ui-sdk component instance on the page and exposes three generic tools (`snapshot`, `query`, `act`). An agent can then read component state and call component API methods by accessible name, instead of clicking pixels or walking the accessibility tree. The bridge can also register those three tools with the browser's own agent through WebMCP (`document.modelContext.registerTool`).

The "agents build UIs" half is a shipped Agent Skill (`packages/core/skills/ui-sdk`) plus a testing kit (`@ui-sdk/core/testing`) that checks a component against WAI-ARIA patterns.

## 2. Packages and exports

| Package | Version | Peer deps | Notes |
|---|---|---|---|
| `@ui-sdk/core` | 0.1.0-beta.25 | none (zero runtime deps) | ~70 subpath exports. **[src]** `packages/core/package.json` |
| `@ui-sdk/react` | same | react >=19, react-dom >=19 | `createParts`, `usePrimitive`, `usePart`, one entry per component |
| `@ui-sdk/vue` | same | vue, plus @nuxt/kit, @nuxt/schema and nuxt listed as peers (I did not check whether they are optional) | |
| `@ui-sdk/svelte` | same | svelte | |
| `@ui-sdk/solid` | same | solid-js, @solidjs/web | |
| `@ui-sdk/web` | same | only `@ui-sdk/core` | Custom elements (`<ui-select>`, `<ui-button>`, …) |
| `@ui-sdk/angular` | same | @angular/core | Directives on your own elements |

Core subpath exports (`packages/core/package.json` "exports") **[src]**:
- `.` holds the root: `definePrimitive`, the behaviors (`createRovingFocus`, `createSelection`, `createListbox`, `createTypeahead`, `createPopup`, `createFocusRecovery`, `createGridFocus`, `createReorder`, `createMove`, `createResize`, `createUndoStack`, `createVirtualizer`, `bindDrag`, `announce`, …) and types. **[src]** `packages/core/src/index.ts` (411 lines).
- One entry per component: `./select`, `./menu`, `./dialog`, `./tabs`, `./combobox`, `./slider`, `./tree`, `./calendar`, and so on.
- The page-level entries:
  - `./agent` → `src/page/agent/agent.ts` (4,230 lines)
  - `./observe` → `src/page/observe/observe.ts`
  - `./history` → `src/page/history/history.ts`
  - `./overlays` and `./shortcuts`
- `./renderer` is the private contract that adapters build on. Its header says "nothing here is public API" (`packages/core/src/renderer.ts:1-9`). `./testing` is the testing kit. `./web.css` and `./layer.css` hold the optional default styles.

**Every adapter's `agent` entry is a pure re-export of core.** For example, `packages/react/src/agent.ts:1` (identical in `packages/web/src/agent.ts`, and the vue, svelte, solid and angular packages each have a `src/agent.ts`) **[src]**:
```ts
export { agentTools, createAgent, registerTools } from "@ui-sdk/core/agent"
```
So the whole agent bridge lives in core, and the bridge itself contains no React code.

## 3. How a behavior and a primitive are defined

There are two layers **[src]** (AGENTS.md "How it fits together"):

1. **Behaviors** are plain functions you call inside a primitive's `api`. Each one owns one interaction and keeps its state in the primitive's store. Example: `createRovingFocus(context, { slot, key, orientation, loop, remember, disabled, focusable, preferred, claims, move, reveal })`, in `packages/core/src/foundation/focus/roving-focus.ts:48-96` (options) and `:141` (function). Its doc comment shows the wiring:
   ```ts
   item: slot({
     selects: selects({ focused: ({ key }) => [key, null] }),
     attrs: (state, part) => ({ tabindex: part.api.roving.tabIndex(state, part) }),
     on: { keydown: (event, { el, api }) => api.roving.keydown(event, el!) },
     bind: (el, part) => part.api.roving.bind(el, part),
   })
   ```
   (`roving-focus.ts:127-132`)

   The keyboard logic is ordinary DOM code. For example, `roving-focus.ts:454-509` maps Home/End/Arrow keys to a step, with RTL handled by `stepFor(eventKey, dir, isRTL(el))`. It then calls `event.preventDefault()` and `focusOn(next.el)` or `moveTo(next.key, el)`.

   Selection works the same way. `createSelection(context, { key, set, order, multiple, selectable })` provides `choose`, `toggle`, `extend` and `toggleAll` with APG semantics (`foundation/selection/selection-model.ts:107-128`).
2. **Primitives**: `definePrimitive({ name, state, api, slots, options, controlled, commits, sync, live, asleep, formField, agent })`, in `packages/core/src/foundation/kernel/primitive.ts:85-159`.
   - `state(options)` is the initial state, kept in a tiny store with `get`, `set` and `subscribe` (`kernel/store.ts`).
   - `api(context)` returns the component's methods (`setValue`, `setOpen`, …). The context gives you `id`, `store`, `options()`, `onOptions`, `onDestroy`, `parts()`, `element(slot,key)` and `props(slot,key)` (`kernel/primitive-types.ts:450-487`).
   - `slots(slot)` defines each part. A part can have:
     - `present(state)`;
     - `attrs(state)`: pure, and run on the server too;
     - `state(state)` for render functions;
     - `press(ctx)`: click, plus Enter/Space for non-native buttons;
     - `on: { domEvent }`;
     - `bind(el, part)`: client-only, for focus, observers and positioning;
     - `connect(el)`.

     See `kernel/primitive-types.ts:143-216`.
   - `agent` is the agent surface; see §4.
   - Changes go through `createChange(context)`, defined at `kernel/input-source.ts:39` and imported as such in `switch.ts:13`. The dispatch body is in `kernel/change.ts:110-160`: it calls the user's `on<Key>Change(value, details)` with `{ reason, source, cancel() }`, writes the store if the value is uncontrolled and not canceled, and then calls `watchers.cancel` or `watchers.change` for the page-level registry.

**There is no general state-machine library.** State is a flat store plus imperative `api` methods. The one reducer-style "machine" I found is the drawer's gesture physics, `foundation/motion/machine.ts:1-7` ("It is a reducer: `next(state, event, config)` returns the next state and a list of effects… No DOM, no timers."). **[src]**

A complete small primitive, the switch (`packages/core/src/components/switch/switch.ts:84-111`) **[src]**:
```ts
const switchDefinition = /* @__PURE__ */ definePrimitive({
  name: "switch",
  options: { checked: "boolean", defaultChecked: "boolean", onCheckedChange: "callback", /* … */ },
  state: (options: SwitchOptions) => toggleState(options),
  controlled: ["checked"],
  sync: syncToggle,
  api: (context) => toggleControl<boolean>(context, createChange(context)),
  slots: (slot) => ({ ...toggleSlots("switch", slot, switchState), thumb: slot({ /* … */ }) }),
  agent: { actions: ["setChecked"] },
})
```

## 4. How it is exposed to an agent

### 4.1 The `agent` key on each primitive

From `kernel/primitive.ts:141-158` and the type `AgentSurface` in `kernel/primitive-types.ts:603-610` **[src]**:
```ts
agent?: {
  actions?: string[]          // api methods an agent may call
  closed?: boolean            // value must be one of its items
  items?: (api) => unknown    // items as data when not in state.items
  reveals?: boolean           // closed items hide other components (tabs, accordion)
  shown?: (state) => boolean  // visible to agents only sometimes
  secret?: boolean            // value never read (PIN)
}
```
Without `actions`, the bridge offers the api methods whose names match a verb regex: `/^(set[A-Z]|(open|close|toggle|select|clear|next|previous|first|last|play|pause|show|hide|expand|collapse|increment|decrement|reset|submit|add|remove|insert)([A-Z]|$))/` (`page/agent/agent.ts:128-129`).

Examples of the `agent` key in shipped components:
- accordion: `{ actions: ["setValue","open","close","toggle","openAll","closeAll"], closed: true, reveals: true }`
- combobox: `{ actions: ["setOpen","setValue","clear","setQuery"], closed: true }`
- command: `{ actions: ["run","setValue","setQuery","setPages"] }`

All found with `grep "agent: {" components/`.

### 4.2 Discovery: the kernel's `watchers` hook and the registry

- The kernel keeps an empty `watchers` object with `add`, `change`, `commit` and `cancel` hooks. Each instance joins it when its framework "keeps" (commits) it. Instances made before any watcher existed are queued in a WeakRef set and replayed later (`kernel/watchers.ts:28-49, 54-122`). **[src]**
- `install()` fills those hooks and replays the queued instances (`page/observe/registry.ts:740-758`). `createAgent()` calls it first thing (`agent.ts:1182`). I did not read the `observe` entry's call path, but the docs say it does the same. A page that imports neither pays "one property read per change and per commit" (`watchers.ts:21-27`).
- Each instance gets a ref `c${++count}` (`registry.ts:142`) and a stable identity key, `${component}|${label}|${row}|${sections}` (`registry.ts:333`).
  - When a component leaves, its ref is queued under that key (`registry.ts:160-183`).
  - A component that comes back with the same key reclaims the old ref (`registry.ts:337-348`).
  - The last state of a departed component is kept as an `offPage: true` entry, up to 50 (`registry.ts:187-232`).
- **Labels come from the accessible name** (`nameOf` → `accessibleName`, `page/observe/marks.ts:90-140`). **"Row" text** is the other text in the component's row, like the member name beside a row menu (`registry.ts:578-597`). The agent addresses components by these words.

### 4.3 The three tools

`agentTools` is a JSON Schema array exported verbatim (`page/agent/agent.ts:4172-4219`) **[src]**:

- **`snapshot`** takes `{}` and lists visible components. Each entry has ref, kind, label, row, state keys (value, checked, open, plus min, max, step, placeholder, query, multiple, required and errors when set), items when there are few, text, buttons, `pending`/`error` for running actions, `section`, `confirm`, `offPage` and `actions`. The list caps at 100 and ends with `{ref:"more"}` and `{ref:"closed"}` summary entries (`agent.ts:3959-3984`; serializer `describe()` at `agent.ts:972-1146`; shape type `AgentComponent` at `agent.ts:54-90`).
- **`query`** takes `{ text?, within?, kind?, closed?, from? }`. It finds components or list items by whole-word text match. `within` pages through one list, 50 at a time. `closed: true` opens closed tabs and sections to look, then restores them (`agent.ts:4012-4018`).
- **`act`** takes `{ steps: [{ ref, action, args? }] }`. This is the core idea: **a whole task in one call**. The tool description says (`agent.ts:4176`):
  > "Does a whole task in one call, the save included. Steps run in order and stop at the first that fails, so a save last runs only when every change took. Plan every step from the task's words without looking first…"

  The action is any listed api method, plus three synthetic ones:
  - `press [buttonText]` clicks a button. Menus and dialogs open themselves to find it.
  - `expect [value]` is an assertion step with no side effect.
  - `click` is an alias for press.

  `act` returns `{ ok, error?: {step, message}, steps: [{step, ref, result?, warning?, changes?, gone?}], open?, appeared, values }` (`agent.ts:3597-3679`).

Names resolve fuzzily but safely. `ref` may be a ref (`c3`), a label, row text, an item label, a kind (`"dialog"`), or a section path (`"Billing > Auto renew"`). Matching is whole-word and ignores case and accents. **Ambiguity is refused with a list of candidates, never guessed**. The comment explains why: labels are page text that other users can write (`agent.ts:1277-1406`).

Errors are written as prose meant to steer the model:
- `"Use a ref, or put its section first…"` (`agent.ts:1404`);
- `"… isn't available to agents here. Ask the person."` (`agent.ts:1419`);
- `"Send it again with the N steps after it"` (`agent.ts:3657`).

### 4.4 Action dispatch, and observing results

- **Calls are serialized.** `inTurn` queues every `act` and `query`, so a call waiting on a human confirm blocks later calls. Per the comment, that stops "an agent [pressing] that confirm itself" (`agent.ts:3899-3907`).
- **Provenance.** Every api call runs inside `withAgentFor`, which wraps `withSource("agent", …)`. Each resulting change then reaches `on<Key>Change` with `details.source === "agent"`, and the app can `details.cancel()` it.
  - `ChangeSource = "mouse" | "touch" | "pen" | "keyboard" | "virtual" | "programmatic" | "agent"` (`kernel/details.ts:9-10`).
  - `withAgentFor` is at `kernel/details.ts:348-356`; `asAgent` is at `agent.ts:1248-1254`.
- **`press` is a real DOM click.** `pressing()` finds the button element and returns `{ click: () => button.click() }` (`agent.ts:1820`). It refuses `:disabled` and `aria-disabled` buttons first (`agent.ts:1802-1815`). **[src]** **[inf]** So a ui-sdk Button wrapping a native `<button hx-post>` would fire htmx's own click trigger.
- **Results come from state diffs.**
  - `capture()` snapshots every entry's `instance.get()`, plus its names and rows (`agent.ts:1489-1507`).
  - After each step, `since()` diffs state keys, row-text changes, components that left (`gone`) and ones that appeared (`agent.ts:1615-1690`).
  - The call's `values` lists every field's final value, capped at 100 (`agent.ts:1525`).
- **Waiting.**
  - `frames()` waits two rAFs, or 32 ms in a hidden tab (`agent.ts:165-175`).
  - A set step that hasn't "taken" is retried for up to `patience = 30` double-frames, about 1 s, because "a parent can take a controlled value after work of its own, like a React action". Then it fails with `"setValue on Region (c3) didn't take: it is still …"` (`agent.ts:178, 3342-3377`).
  - Async button actions mark the part `pending` until their promise settles (`kernel/action.ts:1-50`). The bridge polls pending for up to 15 s (`agent.ts:2354-2356`), and otherwise reports `"… is still running."` (`agent.ts:3322-3323`).
  - After a `press`, the step waits on `settle()` of the pressed button's own action, meaning the promise its ui-sdk `onClick` returned, if any. A rejected action fails the step (`"Pressed "Save", and its action failed: …"`). One still pending after the wait returns `"Its action is still running."`, and then two more frames pass (`agent.ts:3490-3525`).
  - So the bridge does model async work, but only work a ui-sdk component knows about: a returned promise, `pending`/`error` state, or a controlled value that lands within about 1 s. **[src]**
- **No rollback.** A failed step stops the call, and earlier steps stay applied. **[docs]** `apps/docs/content/docs/agents/connect-an-agent/reference.mdx` "Result".

### 4.5 Permissions and marks

There are three HTML attributes and nothing else (`page/observe/marks.ts:1-7, 21-43`) **[src]**:
- `data-agent-confirm="<sentence>"`: a step touching this subtree needs a person. Without an `allow` callback it fails with `Needs a person: "<text>". Ask them to … themselves.` (`agent.ts:2548-2551`). With `allow`, the step waits for the answer, up to a 5-minute timeout (`agent.ts:2376-2424`).
- `data-agent-hidden`: the bridge never sees this subtree. Steps naming it get "isn't available to agents here".
- `data-agent-secret`: values read as `"[redacted]"`. Password, card and OTP fields are secret automatically (`registry.ts:235`).

`createAgent({ allow, timeout })`. `allow(step: AgentAction, { signal })` returns a boolean or a promise of one, and runs before every step (`agent.ts:1170-1181, 4070-4073`).

### 4.6 WebMCP

`registerTools(agent, { allow })` is at `agent.ts:4100-4166` **[src]**:
```ts
const context = (globalThis.document as { modelContext?: { registerTool: … } } | undefined)?.modelContext
for (const tool of agentTools) {
  context?.registerTool({
    ...tool,
    annotations: {
      readOnlyHint: tool.name === "snapshot",
      untrustedContentHint: true,
      consequentialHint: tool.name === "act",
    },
    execute: async (input, context) => { /* snapshot, or act/query through a second `allow` */ },
  }, { signal: controller.signal })
}
return () => controller.abort()
```
- It uses **`document.modelContext` only**, with no `navigator.modelContext` fallback. **[src]**
- A grep of the whole repo for `modelContext|webmcp|outputSchema|toolname`, excluding only `.git`, with no output cap, found:
  - In shipped source, only `packages/core/src/page/agent/agent.ts`.
  - Elsewhere: core tests (`packages/core/test/agent*.test.ts`), docs (`apps/docs/...`, the skill's `SKILL.md`, `agent-ready.md` and `testing.md`), `tests/docs/core.spec.ts` and `pnpm-lock.yaml`. I did not examine the lockfile hit.

  A second grep, for `\bmcp\b|@modelcontextprotocol`, hits only `benchmarks/agent/{README.md, harness/bench.mjs, harness/browser.mjs}` and `pnpm-lock.yaml`. The benchmark hits are the "Playwright MCP"-shaped browser tools and the `--strict-mcp-config` flag. No shipped package contains an MCP server or depends on MCP.
- `allow` is mandatory here ("The browser's agent isn't one you wrote", `agent.ts:4092-4095`). Thrown errors are converted to `{ ok:false, error }`, because a throw reaches the browser agent "as an error with no message" (`agent.ts:4129-4143`).
- It registers 3 fixed generic tools, not one tool per action. It does not use `outputSchema`, `title`, or the declarative (form) API.
- WebMCP context, checked 2026-12-13 at https://developer.chrome.com/docs/ai/webmcp/updates:
  - Chrome 150 deprecated `navigator.modelContext` in favour of `document.modelContext`, and Chrome 152 removed it.
  - Chrome 151: `registerTool` returns a Promise.
  - Chrome 153: `execute` receives an AbortSignal.
  - Chrome 154: `consequentialHint`.
  - Chrome 159: `outputSchema`.
  - Chrome 160: `waitForToolsUntil`.

  The same page still links a Chrome "Declarative API" doc. A third-party post says the declarative, form-based API was removed from the spec "for now" on 2026-10-08 (PR #338): https://max.nardit.com/articles/webmcp-register-tools-document-modelcontext. That is unverified against the spec repo.
- **[docs]** The guide says ChatGPT's desktop app discovers these tools as "Site tools" in its built-in browser (`apps/docs/content/docs/agents/connect-an-agent/guide.mdx:258-299`, linking https://learn.chatgpt.com/docs/webmcp). Not verified.

### 4.7 Other integration paths (docs)

- **Your own model on the server.** Pass `agentTools` to the AI SDK's `streamText` as tools without `execute`. The browser runs each call on `agent[tool](input)` in `useChat`'s `onToolCall`, then `addToolOutput` (`connect-an-agent/run-on-your-server.mdx`). **[docs]**
- **`agent.subscribe` / `observe`.** Every change, by a person or the agent, arrives as `{ref, component, id, label, row, key, value, previous, reason, source}` (`observe/registry.ts:35-60`; `observe/observe.ts:27-50`). This lets the model hear what the human changed between turns. **[src]**
- **`createHistory(agent)`** gives `seek(n)`, `undoSource("agent")` (revert only the agent's changes) and `stageChanges` (put suggested values on the real controls). See `page/history/history.ts:119-135` and `connect-an-agent/history-and-undo.mdx:186-259`. **[src]/[docs]**

## 5. How React binds

- `usePrimitive(primitive, options)` creates the instance with id `ui-sdk-${useId()}`. It creates it `unwatched` and calls `keep(instance)` in `useLayoutEffect`. Per the comment, "only then do the agent and `observe` hear it…, so StrictMode's second initializer call… never does" (`packages/react/src/use-primitive.tsx:164-197`). **[src]**
- It previews the state for transitions and syncs controlled options in a layout effect.
- Parts render through `usePart(handle, slot, …)` (`use-primitive.tsx:1198`), which merges `attrs`, the event handlers and refs. `createParts(primitive, { slot: "tag" })` generates `Root`/`Input`/… components (`use-primitive.tsx:1517`).
- **Element binding goes through a React callback ref.** `heldRef(part)` wraps core's `ref(part, host)` from `@ui-sdk/core/renderer`. It binds on attach, and releases a microtask after detach unless the element re-attached (`use-primitive.tsx:576-612`):
  ```ts
  held = (el) => {
    releasing = !el
    if (el) { /* commit pending props */ return bindTo(el) }
    queueMicrotask(() => { if (releasing) bindTo(null) })
  }
  ```
- **Re-rendering does not use `useSyncExternalStore`**; the outline grep found none. `usePartState` keeps a `useReducer` counter as a force-render (`use-primitive.tsx:827`). It subscribes to the part through core's `subscribe(part, …)` inside `useLayoutEffect`, and re-checks whether the part's selected state changed before re-rendering (`use-primitive.tsx:974-994`).
- The React-specific code is lifecycle, preview and transitions, prop merging, refs and re-render scheduling. That is about 1.7k lines in `use-primitive.tsx`, out of 14.7k lines in the package. Behavior, state, ARIA and the agent bridge all live in core.

## 6. React-specific vs framework-agnostic: could the core drive plain DOM or htmx?

**Yes, it runs without React. As shipped, no, it cannot drive plain DOM or htmx.**

Why it is framework-agnostic:
- Core has zero runtime dependencies (AGENTS.md "Rules"; core package.json has no `dependencies`).
- The agent bridge is pure DOM plus the core registry (agent.ts imports only core modules, `agent.ts:7-48`). Adapters re-export it unchanged.
- `@ui-sdk/web` has no framework at all: custom elements built on `customElements.define`, `connectedCallback` and ElementInternals (`packages/web/src/define-element.ts:1294-1357, 1527-1580`).
- `@ui-sdk/core/testing`'s `mount` renders a primitive "without a framework: every slot in the markup becomes a plain element" (`packages/core/src/testing/mount.ts:1-4`).
- The shipped skill documents a no-bundler page: `<script type="module" src="https://ui-sdk.dev/web@<version>.js">` (`packages/core/skills/ui-sdk/references/web-components.md:11-22`). **[docs]**

Why it does not see plain DOM:
- The bridge only sees `definePrimitive` instances that registered through `watchers`.
- The agent-ready checklist says so outright (`packages/core/skills/ui-sdk/references/agent-ready.md`, item 2): "`snapshot()` lists only ui-sdk components. These are invisible, so an agent can't fill or press them: a plain `<button>`… a bare `<input>`, `<textarea>` or `<select>`". **[docs]**
- It also states, in item 3: "Agent changes call the component's API, not keyboard or pointer handlers, so checks in `onKeyDown` or `onClick` never see them." **[docs]**

**Implications for htmx [inf]:**
- A server-rendered htmx page made of ui-sdk web components (`<ui-field><ui-input><input></ui-input></ui-field>`, `<ui-button><button hx-post=…>`) would probably work with `createAgent`. Swapped-in custom elements upgrade on `connectedCallback`, and refs survive by identity key.
- Plain hypermedia markup (`<form hx-post>`, `<button hx-delete>`) is invisible to it.
- An htmx request is invisible to the bridge's waiting logic. The bridge waits on a ui-sdk Button's returned promise, `pending` state, or a controlled value (§4.4). A native `<button hx-post>` click inside `<ui-button>` returns no promise to ui-sdk, so the step would probably finish after two frames, before the response arrives. An `hx-post` whose swap replaces the component would later show up as `gone` plus `appeared`, not as a value change. **[inf, untested]**

## 7. The agent benchmark harness

Location: `benchmarks/agent/`. README, `harness/{bench,browser,task,tool}.mjs`, and `src/screens/*` with one screen per library **[src]**.

- **Task:** one fixed "project settings" screen (3 tabs, 24 member rows each with a menu, a confirm dialog, an accordion of switches). The prompt (`harness/task.mjs:5-11`) asks the agent to:
  - rename the project to Atlas;
  - set visibility to Internal;
  - make Priya Shah an admin;
  - remove Tom Becker and confirm;
  - turn Email "Deploy failures" on and "Weekly digest" off, leaving Slack alone;
  - save.

  `isCorrect` (`task.mjs:57-81`) requires exactly one save with exactly those values.
- **Arms** (`bench.mjs` `frameworks`): for React, Vue and Svelte, competitor libraries (Base UI, Ark UI, Reka UI, Bits UI) with browser tools, ui-sdk with browser tools, and ui-sdk with agent tools.
- **How the agent interacts:**
  - Claude Code CLI with `-p <prompt> --system-prompt … --tools Bash --allowedTools "Bash(node tool.mjs:*)" --strict-mcp-config`, run in an empty temp dir (`bench.mjs:137-152`).
  - The only command allowed is `node tool.mjs <port> <tool> [json]`, which POSTs to a localhost server holding a Playwright page (`tool.mjs:1-8`, `browser.mjs:45-129`).
  - "Browser tools" imitate Playwright MCP: `ariaSnapshot({mode:"ai"})`, `click <ref>`, `type <ref> <text>`, `press <key>`, each returning the new snapshot after 150 ms (`browser.mjs:8-29`).
  - "Agent tools" call `window.__agent[name](input)`, where `__agent = createAgent()` is created before mount when `?agent` is set (`browser.mjs:31-38`, `src/main.ts:10-13`). The prompt pastes the tool descriptions from `agentTools` verbatim (`task.mjs:25-37`).
- **Metrics:** tool calls (including `done`), characters returned, wall time, tokens (input + cache read + cache create + output), cost from Claude Code's JSON, and correctness (`bench.mjs:155-167`; README "What is measured").
- **Published results [docs]:** README, "Medians of three runs per row, with Sonnet through Claude Code, on November 24, 2026. Every run was correct."
  - React: ui-sdk + agent tools took **2 calls, 2.3k chars, 13 s, 21.8k tokens, $0.021**.
  - Base UI + browser tools took 17 calls, 41.0k chars, 56 s, 291.1k tokens, $0.138.
  - ui-sdk + browser tools (17 calls, $0.140) matched the competitors.
  - README: "the difference comes from the agent tools."
- **Caveats [inf]:**
  - One task and one screen, n=3, authored by the vendor.
  - The agent arm runs `createAgent()` with no `allow`, and the screens use no `data-agent-*` marks (grep of `benchmarks/agent/src` finds none). So the agent pressed the confirm dialog itself, and the permission path was not exercised.
  - The gain appears to come from compound `act` plus name-based addressing, not from the component library. The ui-sdk browser-tools row (17 calls, about the same as the competitors) points that way.
  - "Tool calls" counts the final `done`, so "2 calls" is probably one real `act` call plus `done`. I did not see the per-call logs.

## 8. Design ideas worth stealing (what makes it work) [inf, from the source above]

1. **A few generic tools beat one tool per action.** Three tools with stable descriptions keep the model's context small, and `act` batches a whole task into one call with an expect/save-last discipline.
2. **Address controls by human words, not selectors.** Use the accessible name, row text and section path. Refuse ambiguity with a list of candidates, and treat page text as untrusted.
3. **Drive the component's semantic API, not synthetic events.** Every change carries `source: "agent"` through the app's normal change callbacks, so the app can tell agent changes apart, cancel them, or undo only those.
4. **Return the observation with the action.** Each `act` result includes changes, gone and appeared components, and every field's value. No follow-up snapshot is needed.
5. **Human-in-the-loop as markup.** Three `data-agent-*` attributes, an async `allow`, a serialized queue so an agent can't approve its own confirm, and a timeout.
6. **Remember off-page state.** Closed tabs and sections stay queryable without opening them.

---

## Open questions

- Is HEAD `1237923` the same as the `0.1.0-beta.25` tags, and what landed between 2026-12-10 and `pushed_at` 2026-12-12?
- How does `@ui-sdk/web` behave under htmx 4 swaps (innerHTML, outerHTML, morph)? Does the instance get destroyed and rebuilt (new ref reclaimed by key), or moved (`elementMoved`)? This needs a live test.
- WebMCP spec status of the declarative/form API: the Chrome docs still link it, while a third-party source says the spec removed it on 2026-10-08. Check the spec repo directly. It matters because a declarative `<form toolname>` API would be the most hypermedia-native option.
- The hub placeholder copy and `demo-handrail.js` say `navigator.modelContext`, which Chrome removed in 152. That should be corrected when handrail's concept is settled. I made no edits here.
- The ChatGPT desktop "Site tools" support for WebMCP is claimed in ui-sdk docs only; not verified.
- The benchmark numbers are vendor-run, n=3, on one task. Not reproduced.

---

## 9. What an htmx/hypermedia equivalent would need

These points are grounded in §4–7. The htmx event names below come from the build vibehyper vendors at `site/assets/vendor/htmx.min.js` (htmx 4.0.2, identical to npm `htmx.org@4.0.2` `dist/htmx.min.js`), which contains `htmx:before:request`, `htmx:after:request`, `htmx:before:swap`, `htmx:after:swap`, `htmx:after:settle`, `htmx:response:error`, `htmx:confirm`, `htmx:after:process`, `htmx:before:cleanup` and `registerExtension`. I have not checked their semantics.

1. **A registry of what the page offers, built from the hypermedia itself.**
   - ui-sdk only sees its own primitives (§6). The htmx equivalent must see plain server-rendered controls:
     - `<form hx-post>` and its fields;
     - `<button|a hx-get/post/put/patch/delete>`;
     - native `<input>`, `<select>`, `<textarea>`, `<details>`, `<dialog>`.
   - Rebuild or patch the registry when htmx processes or cleans up nodes (around `htmx:after:process` and `htmx:before:cleanup`).
   - Give each entry a ref plus an identity key, as ui-sdk's `component|label|row|sections` (`registry.ts:333`) does, so a ref survives an `outerHTML`/morph swap of the same control.
2. **Names from the accessible name and row text, not ids.**
   - Reuse the approach of `nameOf` and `rowOf` (labels, `aria-labelledby`, legend, row text).
   - Use the same whole-word, refuse-if-ambiguous resolution (`agent.ts:1277-1406`).
   - The server already writes these labels, which is the hypermedia advantage.
3. **Few generic tools rather than one tool per element.**
   - ui-sdk registers 3 fixed tools (`snapshot`, `query`, `act`) and gets 2-call task completion in its own benchmark.
   - The hub placeholder concept registers one tool per `hx-tool` element: "Any `hx-post` that carries an `hx-tool` name is registered as a tool", `site/examples/handrail/index.html:82`. Its `demo-handrail.js` is a fake responder that registers nothing; its `navigator.modelContext` is display copy. One tool per element scales poorly as the tool count grows, and it has no batched-task story.
   - A hybrid is plausible: generic `snapshot`/`act` plus optional named "intent" tools for author-curated `hx-tool` actions.
4. **Act on HTML semantics, then wait for the server.**
   - `press` should stay a real `el.click()`, as ui-sdk's does (`agent.ts:1820`), so htmx's own trigger, `hx-confirm` and validation run unchanged.
   - `setValue` should set the native value and dispatch `input`/`change`, so `hx-trigger="change"` and the like fire. ui-sdk instead calls component APIs. There is no API layer here, so DOM events are the API.
   - Completion has to follow the request lifecycle. Wait from the request start, through response and swap, to settle; treat a response error as a step failure. This is the htmx analogue of ui-sdk waiting on a Button action's promise or `pending` state (`agent.ts:3490-3518`). ui-sdk only waits on work its own components report, so it does not cover an htmx request (§6).
   - Then diff the registry, as `since()` does: changes, gone, appeared, values.
5. **Provenance.**
   - Every agent-initiated request should be marked, for example with a request header the server can read. That parallels `source: "agent"` reaching `on<Key>Change` (`kernel/details.ts:9-10, 348-356`).
   - Then the **server** can authorize, log, or refuse. That is the hypermedia-native version of `allow`/`cancel()`, and arguably stronger, because the enforcement point is server-side.
6. **Marks and permissions as attributes.**
   - Adopt or align with `data-agent-confirm`, `data-agent-hidden` and `data-agent-secret` (`marks.ts:21`). The server renders them, so policy ships with the HTML.
   - Add a client `allow(step,{signal})` hook, a mandatory one for WebMCP as in `agent.ts:4100-4106`.
   - Serialize calls so a pending human confirm blocks the agent (`agent.ts:3899-3907`).
   - Interplay with `hx-confirm`/`htmx:confirm` needs design. **[open]**
7. **Observation between turns.** A subscribe stream of human-made changes (field edits, swaps), as `observe` does, so the model knows what the person did.
8. **WebMCP registration done right.**
   - Use `document.modelContext.registerTool` with `{ signal }` and await its Promise. Set `annotations` (`readOnlyHint`, `untrustedContentHint`, `consequentialHint`); `outputSchema` is optional.
   - Unregister on abort, and convert throws to structured errors, as ui-sdk does (`agent.ts:4129-4143`).
   - The placeholder copy names `navigator.modelContext`, which Chrome removed in 152 (Chrome WebMCP updates page, above).
   - Also export the tool schemas as data, like `agentTools`, so a server-side model (AI SDK, Claude API) can use the same tools through a browser relay.
9. **Off-page memory and the "closed" story.** Collapsed `<details>`, inactive tabs, and content behind `hx-get` lazy panels. ui-sdk's `reveals`/`closed`/`offPage` machinery has a hypermedia analogue: "this region loads from URL X". That could even be fetched without rendering. **[inf]**
10. **A benchmark of the same shape.** One hypermedia screen and one task, comparing browser tools with handrail tools, Playwright-MCP-style, measuring calls, chars, time, tokens and correctness. Unlike ui-sdk's harness, also exercise the confirm path. That would give a like-for-like comparison with ui-sdk's published numbers.
