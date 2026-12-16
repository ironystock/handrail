// The example page's own script. The page works without handrail: only the last
// two statements use it, and only if it is there.
(() => {
  'use strict';

  // Dialogs. A button names the dialog it opens or closes.
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-opens], [data-closes]');
    if (!button) return;
    if (button.dataset.opens) document.getElementById(button.dataset.opens).showModal();
    else document.getElementById(button.dataset.closes).close();
  });

  // The server sends this event (HX-Trigger) once a new issue is saved.
  document.addEventListener('issue-created', () => document.getElementById('new-issue').close());

  const byId = (id) => document.getElementById(id);

  // Everything below reaches the page as text, never as HTML. Values can come
  // from an agent or from other users.
  const element = (name, text) => {
    const e = document.createElement(name);
    e.textContent = text;
    return e;
  };

  const describe = ({ kind, label, row, section }) =>
    [`${kind} “${label ?? '(no label)'}”`, row && `in row “${row}”`, section && `in “${section}”`].filter(Boolean).join(' ');

  // A set that sends nothing has no entries, so its new value is shown here. False, empty text and an empty list are
  // values too, and must not be left out.
  const valueText = (value) => {
    if (typeof value === 'boolean') return value ? 'ticked' : 'not ticked';
    const text = Array.isArray(value) ? value.join(', ') : String(value);
    return text === '' ? '(empty)' : text;
  };

  const fill = (ask) => {
    byId('confirm-sentence').textContent = ask.sentence;

    const facts = [
      ['Action', ask.do],
      ['Control', describe(ask.control)],
      ['New value', ask.value === undefined ? null : valueText(ask.value)],
      ['Submitted with', ask.submitter && describe(ask.submitter)],
      ['Request', ask.request && `${ask.request.method} ${ask.request.path}`],
      ['Sent to another site', ask.request?.origin],
      ['Asked by', ask.via === 'webmcp' ? 'an agent in the browser' : 'an agent in this page'],
    ].filter(([, value]) => value);
    byId('confirm-facts').replaceChildren(
      ...facts.flatMap(([name, value]) => [element('dt', name), element('dd', value)]));

    const entries = ask.entries ?? [];
    byId('confirm-sends').hidden = entries.length === 0;
    byId('confirm-entries').replaceChildren(...entries.map((entry) => {
      const tr = document.createElement('tr');
      const name = element('th', entry.label || entry.name);
      name.scope = 'row';
      tr.append(name, element('td', entry.value === '' ? '(empty)' : String(entry.value)), element('td', entry.setByAgent ? 'Yes' : 'No'));
      if (entry.setByAgent) tr.className = 'by-agent';
      return tr;
    }));
  };

  // The confirm handler (spec §10.3). It answers true only for a click by a
  // person on Approve, and not in the dialog's first half second, when it could
  // be the end of a double-click meant for something else. Escape, Decline and
  // closing the dialog any other way all decline. Focus starts on Decline, so a
  // stray Enter can't approve.
  const showConfirm = (ask, { signal }) => new Promise((resolve) => {
    const dialog = byId('confirm');
    if (signal.aborted || dialog.open) {
      resolve(false);
      return;
    }
    const done = new AbortController();
    const finish = (answer) => {
      done.abort(); // removes every listener below
      if (dialog.open) dialog.close();
      resolve(answer);
    };
    const opened = performance.now();
    const onTrustedClick = (id, answer, after) => byId(id).addEventListener('click', (event) => {
      if (event.isTrusted && event.timeStamp - opened >= after) finish(answer);
    }, { signal: done.signal });

    fill(ask);
    onTrustedClick('confirm-yes', true, 500);
    onTrustedClick('confirm-no', false, 0);
    // The browser sends close later, so it can arrive when the next question is
    // already open. That one is not about this question.
    dialog.addEventListener('close', () => {
      if (!dialog.open) finish(false);
    }, { signal: done.signal });
    signal.addEventListener('abort', () => finish(false), { signal: done.signal });
    dialog.showModal();
  });

  window.htmx?.handrail?.use({ confirm: showConfirm });

  // Only where there is WebMCP. The browser's agent is not one this page wrote, so it gets a rule of its own: no
  // ownership transfer, which the server accepts only from a person anyway, and no delete that wouldn't ask a person
  // first. Delete asks, and through WebMCP only a person can answer. request.path is the whole path, so it starts with
  // the base path the server puts every route under (-base), which the page gives in <html data-base>.
  if (window.htmx?.handrail && document.modelContext) {
    const transfer = `${document.documentElement.dataset.base ?? ''}/transfer`;
    window.issuesPublished = htmx.handrail.publish({
      allow: ({ request, sentence }) => request?.path !== transfer && !(request?.method === 'DELETE' && !sentence),
    }).catch((error) => console.warn('handrail: nothing was published to WebMCP.', error));

    // handrail looks for named tools, such as create_issue in the New issue dialog, when htmx processes or swaps, and
    // publishes only those a person could see. Opening or closing a dialog is neither, so tell htmx about both.
    document.addEventListener('toggle', (event) => {
      if (event.target instanceof HTMLDialogElement) htmx.process(event.target);
    }, true);
  }
})();
