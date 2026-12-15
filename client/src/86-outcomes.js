// 86-outcomes: what became of one linked request (§9.4). The first row that applies wins.

/**
 * A result: { code, outcome, message, warning }. `code` is null for a success, and `outcome` is what §11.2 says about
 * the request: 'not-done', 'done' or 'unknown'.
 */
const success = (warning = null) => ({ code: null, outcome: 'done', message: null, warning });
const failure = (code, outcome, message) => ({ code, outcome, message, warning: null });

/** The outcomes that don't come from htmx:finally:request. */
const outcomes = {
  cancelled: () => failure('refused', 'not-done', 'The page or another extension cancelled the request.'),
  dropped: () => failure('dropped', 'not-done', 'The page\'s request queue discarded the request.'),
  nothingToSend: () => success(),
  streaming: link => success(link.detached ? 'detached' : 'streaming')
};

function outcomeOf(link) {
  const { ctx, denied, swap } = link;
  const { response, status, hx, request } = ctx;
  // htmx sets keepIndicators when a header made it stop before swapping: a navigation, or HX-Location.
  if (response && leavingFor(ctx)) return success();
  if (denied) return failure(denied.code, link.sent ? 'unknown' : 'not-done', denied.message);
  const hasFailed = status.startsWith('error');
  if (status !== 'swapped' && request.signal?.aborted) {
    return request.signal.reason === 'timeout'
      ? failure('timeout', 'unknown', 'The server took too long, and the page gave up waiting.')
      : failure('aborted', link.sent || response ? 'unknown' : 'not-done', 'The page cancelled the request.');
  }
  if (!response) {
    return hasFailed ? failure('network', 'unknown', 'The request failed without an answer.') : outcomes.cancelled();
  }
  const code = response.status;
  if (code >= 400) {
    return failure('http', code >= 500 ? 'unknown' : 'not-done', `The server answered ${code}.`);
  }
  if (hasFailed) return failure('not-shown', 'done', 'The server accepted it, but the page couldn\'t show the answer.');
  if (isStream(ctx)) return success('streaming');
  if (status === 'issuing' && !ctx.keepIndicators && domOf(ctx.target)?.isConnected === false) return success('detached');
  if (ctx.keepIndicators && hx?.location) return success(link.detached ? 'detached' : null);
  if (status !== 'swapped' || swap?.defaultPrevented || swap?.detail.cancelled) return success('not-swapped');
  return success(link.detached ? 'detached' : null);
}

/** Where a response sends the document with HX-Refresh or HX-Redirect, or null (§9.6, htmx.js:654-661). */
function leavingFor({ hx, keepIndicators }) {
  if (!keepIndicators) return null;
  if (hx?.refresh === 'true') return new URL(location.href);
  const url = hx?.redirect ? toUrl(hx.redirect) : null;
  if (!url || !/^https?:$/.test(url.protocol)) return null;
  const staysHere = url.hash !== '' && url.href.split('#')[0] === location.href.split('#')[0];
  return staysHere ? null : url;
}

const RESULT_MAX = 2048;

/** The server's own message (§15.2), or null. A value that isn't valid is ignored. */
function serverResult({ response }) {
  const text = response?.headers?.get(`${HEADER}-Result`);
  if (!text || text.length > RESULT_MAX || /[^\x20-\x7e]/.test(text)) return null;
  try {
    const { message, code } = JSON.parse(text);
    if (typeof message !== 'string') return null;
    return typeof code === 'string' ? { message: clean(message), code: clean(code) } : { message: clean(message) };
  } catch {
    return null;
  }
}

/** A request as a result lists it (§11.1). */
function describeLink(link) {
  const { ctx, approvedBy, followUp, isPrivate, owner } = link;
  const out = describeRequest(ctx.request.method, ctx.request.action, isPrivate || (owner instanceof Element && isHidden(owner))); // a result is the agent's
  if (ctx.response) out.status = ctx.response.status;
  const result = serverResult(ctx);
  if (result) out.result = result;
  if (approvedBy) out.approvedBy = approvedBy;
  if (followUp) out.followUp = true;
  return out;
}
