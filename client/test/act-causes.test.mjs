// Rules that only show in a corner: which triggers hear a step. The conformance cases (spec/conformance/) have the rest.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open } from './helpers.mjs';
import { act, press, ready, settled } from './acting.mjs';

test('§9.2 which triggers hear a step: those are asked about, or refused, before anything is dispatched', async t => {
  const button = '<button type="button" class="y">Go</button>';
  const details = '<details><summary>Go</summary>x</details>';
  const unfold = { do: 'open', label: 'Go', kind: 'details' };
  const cases = [['click', true], ['click from:self', false], ['click from:outside', false], ['click from:window', true], ['click target:.x', false], ['click target:.y', true],
    ['change', false], ['click[true]', true], ['click[true\n]', true], ['toggle', false, details, unfold], ['toggle capture', true, details, unfold]];
  for (const [trigger, isHeard, inner = button, step = press('Go', { kind: 'button' })] of cases) {
    const page = await open(t, `<div hx-post="/x" hx-swap="none" hx-confirm="Sure?" hx-trigger="${trigger}">${inner}</div>`, { scripts: ready('window.clicks = 0; addEventListener("click", () => { clicks += 1; }, true);') });
    const { error } = await act(page, step);
    assert.deepEqual([error?.code, await page.evaluate(() => clicks)], isHeard ? ['needs-person', 0] : [undefined, 1], trigger);
    assert.deepEqual(await settled(page), [], trigger);
  }
});
