# handrail docs fact-check (2026-12-13)

Scope: this repo's HANDOFF.md, RESEARCH.md and VIBEHYPER-CONTRACT.md (as drafted before this review). Re-checked against vercel-labs/ui clone at 1237923 (+ gh api), webmcp spec clone at 1fb314b (= remote HEAD today), htmx 4.0.2 dist from npm `htmx.org@4.0.2` (sha256 of min = vibehyper vendored), a local hyperplot checkout at v0.13.0/ba2d323 via git show (read only), vibehyper.media at 3cd83eb, and live web pages.

## Verified OK (sample)
- UI SDK: main HEAD == pin 1237923 (git ls-remote, 2026-12-13); Apache-2.0; created 2026-10-26; 8,998 stars, 332 forks, 1,292 commits; npm latest=beta=0.1.0-beta.25 published 2026-12-10T10:25:54Z; agent.ts 4,230 lines; registerTools 4100-4166, agentTools 4172-4219, act description 4176; annotations; allow required; 5-min allow timeout (2382); 15 s pending wait (2355); reach=24 (2069); limit=100 (765); offPage <=50 (registry 228-231); marks.ts; secret regex (registry 235); AgentSurface keys (primitive-types 603-610); switch agent actions setChecked (switch.ts:110); all adapters' agent.ts re-export core; benchmark numbers and harness (bench.mjs 137-152; src/main.ts createAgent() with no allow); commits 868e338, cede51f, 1650182, 6fed0d1, c03baf3 dates; agent.js CDN 404, web@beta.25.js 200; X posts (via fxtwitter mirror); shadcn-ui PR #12942 merged 2026-12-03; InfoQ 2026-11-18; Geeky Gadgets quotes; Dishant Sharma quotes.
- WebMCP: spec HEAD unchanged at 1fb314b; IDL as quoted; name rule incl. - and .; InvalidStateError; tools policy default 'self'; all cited spec commits/dates; Chrome updates page last updated 2026-12-10, milestones 147-160, 152.0.7943.0 removal, 10 s cap, Chrome 160 stable 2027-01-05; OT in 149 (blog, 2026-06-09); Edge 150; Opera 2026-12-10 quote; Brave 1.102.2; polyfill 0.2.2 2026-12-10; @mcp-b/global 7.0.0 2026-12-03; Mozilla quotes; charter quotes; issues #374, #415, #328, #165, #50.
- htmx 4.0.2: registerExtension (230-238); whitelist via meta (207-212); hooks ':'->'_' (1530-1542); htmx:process:<type> (1177); actionSelector (153); process (935-960); cleanup only for _htmx (1007-1025); morph removeNode/copyAttributes (2163-2169, 2205-2228); createRequestContext/core headers; handleTriggerEvent order; RequestQueue default queue-first then drop; confirm fallback window.confirm; ajax (1599-1625); every interval key (844).
- hyperplot: v0.13.0 = cfb8226 (2026-12-11); ADR 0005 accepted 2026-11-26; ADRs 0001-0008; spec levels 1-3; Keep a Changelog 1.1.0; peer htmx.org >=4.0.2 <5 optional; 16 tags 2026-11-29..12-11; registerExtension('plot') at 1192, htmx_after_process at 1214.
- vibehyper contract: roster.mjs rules and lines, badge 8192, marks 16384, CSPs, posters hx-tool, demo-server hook, recorder GET-only, source.mjs loader, VENDORED list, headers.mjs CSP rule, 69 coupled files, index.html/demo-handrail.js line refs.

## Issues: see StructuredOutput (all should-fix or nit; no must-fix found).

## Extra checks (after advisor)
- Provenance OK: details.ts:10 ChangeSource includes "agent"; withAgentFor -> withSource("agent") (details.ts:347-356); cancel() at 184.
- No-build bundle OK: web@0.1.0-beta.25.js is a 1,420-byte lazy loader of ui-* component chunks; core.js and button.js chunks have 0 createAgent/registerTools/modelContext; /agent.js 404.
- act values cap OK: values() keeps changed fields first up to limit=100 (agent.ts:1525-1590).
- Naming NOT as stated: htmx 4.0.2 bundled single-attribute exts use bare names (hx-live, hx-prompt, hx-targets) and register as 'hx-live','hx-prompt','hx-targets','hx-csp','hx-head'... vs 'sse','ws','preload','ptag'.

## Issues
1. should-fix RESEARCH 3.4 route B: hx-plot.js has no api.onTrigger; its pattern is triggerHtmxEvent (hx-plot.js:376-380) + author hx-trigger + htmx_config_request params (1079-1091). onTrigger(elt,spec,handler) only fires a request if handler is htmxProp(elt).eventHandler.
2. should-fix RESEARCH 0 / HANDOFF 3.2: main HEAD == pin today; beta.25 tag = 7213cd4 (2026-12-10T10:16:50Z), pin is 9 commits ahead incl. agent.ts +18/-1 (range date value). Pin != published npm.
3. should-fix RESEARCH 3.3/3.4 + CONTRACT 3.1: ctx.request.body is FormData only up to htmx:config:request; after it, GET/DELETE -> null (moved to URL), non-multipart -> URLSearchParams (htmx.js:513-538). Hub handlers at before:request see URLSearchParams/URL query.
4. should-fix RESEARCH 3.5 / HANDOFF 2 Q3 / ADR naming: colon namespacing is for multi-attribute exts only; bundled single-attribute exts are bare hx-<ext>.
5. should-fix HANDOFF concept A: "Chrome's declarative mapping (... <select> to enum ...)" unsupported: explainer "Input schema synthesis" is TODO/TBD; Chrome page documents label/toolparamdescription/aria-description for descriptions, not enum.
6. should-fix RESEARCH 3.3 item 4: queued calls are discarded by a later replace / queue last admit (htmx.js:99-109); declined hx-confirm and cancelled before:request DO reach finally with no ctx.response. Default 60 s request timeout exists (config.defaultTimeout).
7. nit RESEARCH 0/5: the local hyperplot checkout's HEAD is 67e07a0 (2026-12-13T12:40), not ba2d323; refs at v0.13.0 hold.
8. nit RESEARCH 3.1: internal API also has isSoftMatch, initSecurity.
9. nit RESEARCH 2.2: toolparamdescription goes on form controls.
10. nit RESEARCH 2.1 milestones: Chrome updates page lists 149 = untrustedContentHint, not the OT (OT from blog 2026-06-09 and implementation-status); omits 148 toolparamtitle removal, 156 debugging.
11. nit RESEARCH 2.3: WebKit oppose comment 2026-06-03, label 2026-06-11T00:11Z.
12. nit RESEARCH 2.5/HANDOFF 4/CONTRACT 3.2: Meta Ray-Ban Display "coming soon" omitted; ChatGPT Desktop dropped in summaries.
13. nit RESEARCH 2.6: MCP-B 7.0.0 README uses document.modelContext (27x, 0 navigator).
14. nit RESEARCH 4: webmcp #234 is a single commenter's Rails+Inertia+Svelte app, not an integration.
15. nit RESEARCH 2.1: "author errors go in the result JSON" is practice; spec maps a rejected execute to OperationError (index.bs ~297-299).
16. nit RESEARCH 1.5: registerTools throw shape: act -> {ok:false,error:{step:0,message}}, snapshot/query -> {error}.
17. nit HANDOFF 3.2: permissions/your-components are under agents/connect-an-agent/.
18. nit HANDOFF 1: data-agent-secret redacts, doesn't stop.
19. nit CONTRACT 1.1: "real handles" not GEN-checked for real projects (only non-empty; fictional regex for placeholders, roster.mjs:90).
20. nit CONTRACT 2.1: LICENSE regex is /m (any line), not first line.
21. nit CONTRACT 2.2 item 9: python/tutorial launchers exist but fail "not in M4" (tools/record/README.md:28).
22. nit CONTRACT 3.2 item 3: hub script-src also allows https://challenges.cloudflare.com.

## Not re-verified
Lighthouse scoring and compare-mcp quotes; Chrome /docs/ai/agents "stale" page; reka-ui permalink, TanStack, wmcp.dev; Gross essays' quotes; ACM Hypertext paper; htmx#3906; htmx-ext-plot npm unpublished; every 1.5s -> 1 ms repro; ADR 0006 layout wording; some vibehyper refs (changelog.mjs, skillmd.mjs, rewrite.mjs, REPLAY.md, demo-replay.js, frames README, measure/weight.mjs, gotchas.json).
