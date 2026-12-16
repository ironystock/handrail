# The demo's recording

`demo.json` is a real run of the example's demo (`/demo`), written down so that a site with no server can answer
the page's requests: every answer in it came from the Go server in this directory's parent, run with
`-base /demo/handrail`. Nothing in it is written by hand.

`player.mjs` is a reference player: a small function from a request to the recorded answer, or to `null` when the
recording has none. It uses no browser or Node API.

## Making and checking it

In `client/`, with Go and a browser installed, as for the example's tests:

- `npm run record` records the demo again and rewrites `demo.json`.
- `npm run record:check` records it and only compares; it exits 1 if the file differs.

The recorder is `client/test/recorder.mjs`. It starts the server under the base, opens `/demo/handrail/demo` in a real
browser and presses Run with the mouse, as `client/test/example-demo.test.mjs` does. It does this twice from the seed:
once the person approves the delete, once they decline. It presses Reset wherever a person can while the demo is
idle: before Run (state 0), after an approval (state 3) and after a decline (state 2).

Two tests keep it honest. `example-recording.test.mjs` records again and fails if the bytes differ.
`example-replay.test.mjs` plays the file back with no server: static files from the repo, and everything else from
the player only. A request the recording can't answer, a write out of order, or a request outside the base fails it.

Recording is byte-stable: the server never reads the clock, ids restart from the seed, keys are sorted, and the one
header that names the recorder's origin is cut to a path. On 2026-12-16, Edge 158 and Playwright's Chromium 160 gave
the same bytes, with `client/hx-handrail.js` and with the minified file. So did a one-off run, in both browsers, that
held the dialog open for 6.5 s so that the activity list polled during each run.

## Format `handrail-demo/1`

| Field | What it holds |
|---|---|
| `format` | `handrail-demo/1` |
| `client`, `htmx` | the version in `client/package.json`, and `htmx.version` in the page, when it was recorded |
| `base` | `/demo/handrail`: every path in the file starts with it |
| `page` | the document the demo opens |
| `static` | the files the page loads, by path, and where each is in the repo. They are files, not answers |
| `probes` | the reads the recorder also asks for in every state (below) |
| `states` | the server's states, in order. State 0 is the seed |
| `runs` | `approve` and `decline`: what the page sent in that run, in order |

A **state** is `{ reads, writes }`. `reads` maps a target to its answer, for every GET the page made in that state and
every probe. `writes` lists the writes the page made from that state, each `{ request, response, next }`, where
`next` is the state it leads to.

A **request** is `{ method, target, body, headers }`. `target` is the path and query. `body` is the body as sent,
form-encoded, or `''`. `headers` holds every `HX-*` header the browser sent; `HX-Current-URL` is recorded without its
origin.

An **answer** is `{ status, headers, body }`, with the headers `Content-Type`, `Location` and any `HX-*`. Header
names are written in one fixed case, and every object's keys are sorted.

Each entry in `runs` is `{ state, request }`: the state the request was answered in, or, for a write, the state it
left. The request that follows Reset's redirect is in the run too.

## Timing and polling

The page polls `GET /demo/handrail/activity` every 5 s, so how many reads a run makes depends on how long it takes.
The format doesn't count reads: a state answers each read it has, as often as it is asked.

- **States.** The recorder sends the page's requests to the server one at a time, so it knows which state answered
  each. Any method but GET is a write, and a write moves to the next state.
- **Probes.** At the start and right after each write, the recorder asks for each target in `probes` itself, so a
  poll that falls in a state during a replay but didn't when it was recorded still has an answer. A read the page
  made must give the answer the state already has for that target, so an answer that depended on request headers
  would fail.
- **Same answers, same state.** Two states whose probes give the same answers are one state. That is how Reset leads
  back to state 0, so a replay can run the demo again, as the replay test does. It assumes the probes show all of the server's state. Here the
  page shows the issues, settings, owner and activity log; the next issue number isn't shown, but no two states in
  this recording differ in it alone.
- **Runs.** A run leaves out the activity list's polls (`isPoll` in `client/test/recording.mjs`: an htmx GET of
  `/activity` from `ul#activity` that no agent step caused), because whether one falls inside a run depends on timing.

## Playing it

`createPlayer(recording)` starts at state 0. `answer({ method, target, body })` answers a GET from the current
state's `reads`. It answers a write only if the current state has one with the same method, target and body, and
then moves to its `next` state. Anything else gives `null`, and the caller must not invent an answer.

The player reads no request headers. Every write the agent made was sent with `HX-Handrail: agent`, and the answers
show it (the activity log says "request says: agent"). The replay test checks that the page sends the same headers.

The recording leaves out the server's `Content-Security-Policy`. The replay test sends the one in `server.go`.

## Limits

- Only what the scripted run and Reset send is recorded, and only the page and `/activity` are probed. A visitor's
  search, rename, label change or link to an issue gets `null`.
- Reset is a native form POST answered `303 See Other`, not an htmx request or `fetch`. In Chromium 160, Playwright
  didn't route the request that follows a fulfilled redirect, so the replay test follows it itself. A responder that hooks only htmx and
  `fetch` won't see Reset at all [inf], going by the contract's description of the hub's responder.
- The hub hands an htmx POST body to its handler as `URLSearchParams` (`VIBEHYPER-CONTRACT.md` §3.1). Its string
  should be the form encoding recorded here, since htmx sends the same object [inf]; untested on the hub.
