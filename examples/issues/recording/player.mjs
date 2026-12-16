// A reference player for demo.json, format handrail-demo/1 (README.md). It answers the demo's requests from the
// recording alone, with no server: plain data in, plain data out, and no browser or Node API, so a page can use it as
// it is or a responder can copy it. It reads no request headers.
//
//   const player = createPlayer(recording);
//   player.answer({ method: 'GET', target: '/demo/handrail/activity' }) // { status, headers, body } or null
//
// target is the path and query, as in the URL. body is the request body as sent, form-encoded, or '' for none.
// A read (GET) is answered from the current state. A write is answered only if the current state has that write, with
// the same method, target and body, and it moves the player to the state that follows. Anything else gives null: the
// recording has no answer, and the caller must not make one up.

export const FORMAT = 'handrail-demo/1';

export function createPlayer(recording) {
  if (recording?.format !== FORMAT) throw new Error(`not a ${FORMAT} recording`);
  let state = 0;
  return {
    /** The number of the current state; 0 is the seed. */
    get state() {
      return state;
    },

    /** Whether this path is a static file (recording.static says which file), not an answer. */
    isStatic: path => Object.hasOwn(recording.static, path),

    answer({ method, target, body = '' }) {
      const here = recording.states[state];
      if (method === 'GET') return Object.hasOwn(here.reads, target) ? here.reads[target] : null;
      const write = here.writes.find(({ request }) =>
        request.method === method && request.target === target && request.body === (body ?? ''));
      if (!write) return null;
      state = write.next;
      return write.response;
    },

    /** Back to the seed, as a new visit starts. */
    restart() {
      state = 0;
    }
  };
}
