// 36-rows: the row and the section a control is in (§5.4).

const ROW = 'tr,li,article,[role="row"]';
const CELL = 'td,th,[role="cell"],[role="gridcell"],[role="rowheader"],[role="columnheader"]';
const REGION = 'section,fieldset,dialog,[role="region"]';
const HEADING = 'h1,h2,h3,h4,h5,h6,[role="heading"]';

function cellsOf(row) {
  return [...domOf(row).querySelectorAll(CELL)].filter(cell => around(cell, ROW) === row);
}

/** Other than a link, which is often the name. A hidden control counts as absent, as it does everywhere else. */
function holdsControl(el) {
  return [...domOf(el).querySelectorAll(candidateSelector())].some(one => ![null, 'link'].includes(kindOf(one)) && !isHidden(one));
}

/** el's text is a control's own. A form's isn't: it often wraps the whole row. For <details> that is the summary. */
const isControlText = el => el instanceof HTMLFormElement || el.localName === 'details' ? false
  : el.matches('details > summary') || (el.matches(candidateSelector()) && kindOf(el) !== null);

/** { el, id, name, cells }: name is uncut, cells holds the whole text of each cell. */
function readRow(el) {
  const cells = cellsOf(el).map(cell => ({ cell, text: readText(cell, { visible: true }) }));
  const name = cells.find(({ cell, text }) => text && domOf(cell).matches('th[scope="row" i]'))?.text
    ?? cells.find(({ cell, text }) => text && !holdsControl(cell))?.text
    ?? readText(el, { visible: true, skip: isControlText });
  return { el, id: domOf(el).getAttribute('id') ?? '', name, cells: cells.map(({ text }) => text).filter(Boolean) };
}

function rowOf({ el, page }) {
  const row = around(el, ROW);
  if (!row) return null;
  if (!page.rows.has(row)) page.rows.set(row, readRow(row));
  return page.rows.get(row);
}

/** `test` is sameText or hasWords. A row matches by its name, or by the whole text of one cell. */
function rowMatches(row, text, test) {
  return row !== null && [row.name, cut(row.name, ROW_MAX), ...row.cells].some(own => own !== '' && test(own, text));
}

/** The section's label, uncut, or ''. */
function sectionOf({ el, page }) {
  for (let at = around(el, REGION); at; at = around(at, REGION)) {
    const label = regionLabel(at);
    if (label) return label;
  }
  return headingBefore(el, page);
}

/**
 * The closest heading before el whose container also holds el, so that a heading inside a neighbouring card doesn't
 * count. A <header> or <hgroup> isn't a container: its heading speaks for what it stands in. A dialog is a boundary.
 */
function headingBefore(el, page) {
  const dialog = around(el, 'dialog');
  let count = 0; // of the headings before el, by binary search
  for (let end = page.headings.length; count < end;) {
    const middle = (count + end) >> 1;
    if (page.headings[middle].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) count = middle + 1;
    else end = middle;
  }
  for (let i = count - 1; i >= 0; i--) {
    const heading = page.headings[i];
    if (heading.contains(el)) continue;
    if (dialog && !dialog.contains(heading)) return '';
    let container = domOf(heading.parentElement);
    while (container?.matches('header,hgroup')) container = domOf(container.parentElement);
    if (!container?.contains(el)) continue;
    const text = readText(heading, { visible: true });
    if (text) return text;
  }
  return '';
}
