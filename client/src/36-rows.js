// 36-rows: the row and the section a control is in (§5.4).

const ROW = 'tr,li,article,[role="row"]';
const CELL = 'td,th,[role="cell"],[role="gridcell"],[role="rowheader"],[role="columnheader"]';
const REGION = 'section,fieldset,dialog,[role="region"]';
const HEADING = 'h1,h2,h3,h4,h5,h6,[role="heading"]';

function cellsOf(row) {
  return [...row.querySelectorAll(CELL)].filter(cell => cell.parentElement.closest(ROW) === row);
}

/** A hidden control counts as absent, as it does everywhere else. */
function holdsControl(el) {
  return [...el.querySelectorAll(candidateSelector())].some(one => kindOf(one) && !isHidden(one));
}

/** el's text is a control's own. A form's isn't: it often wraps the whole row. For <details> that is the summary. */
const isControlText = el => el.localName === 'form' || el.localName === 'details' ? false
  : el.matches('details > summary') || (el.matches(candidateSelector()) && kindOf(el) !== null);

/** { el, id, name, cells }: name is uncut, cells holds the whole text of each cell. */
function readRow(el) {
  const cells = cellsOf(el).map(cell => ({ cell, text: readText(cell, { visible: true }) }));
  const name = cells.find(({ cell, text }) => text && cell.matches('th[scope="row" i]'))?.text
    ?? cells.find(({ cell, text }) => text && !holdsControl(cell))?.text
    ?? readText(el, { visible: true, skip: isControlText });
  return { el, id: el.getAttribute('id') ?? '', name, cells: cells.map(({ text }) => text).filter(Boolean) };
}

function rowOf({ el, page }) {
  const row = el.parentElement?.closest(ROW);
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
  for (let at = el.parentElement?.closest(REGION); at; at = at.parentElement?.closest(REGION)) {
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
  const dialog = el.parentElement?.closest('dialog');
  for (let i = page.headings.length - 1; i >= 0; i--) {
    const heading = page.headings[i];
    if (!(heading.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) || heading.contains(el)) continue;
    if (dialog && !dialog.contains(heading)) return '';
    let container = heading.parentElement;
    while (container?.matches('header,hgroup')) container = container.parentElement;
    if (!container?.contains(el)) continue;
    const text = readText(heading, { visible: true });
    if (text) return text;
  }
  return '';
}
