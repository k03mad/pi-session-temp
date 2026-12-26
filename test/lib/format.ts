import assert from 'node:assert/strict';
import {test} from 'node:test';

import type {Theme} from '@earendil-works/pi-coding-agent';

import {inspect} from '../../app/lib/cleanup.ts';
import {formatBytes, formatReport} from '../../app/lib/format.ts';
import {setup, fixture} from '../helpers.ts';

test('reports current storage, thresholds and eligible space with and without a theme', async t => {
  const storage = await setup(t);
  const empty = await inspect(storage);
  storage.cleanup.enabled = false;
  assert.match(formatReport(storage, empty), /Cleanup +off/u);
  storage.cleanup.enabled = true;
  const {name} = await fixture(storage, 1, '12345678');
  storage.name = name;
  const report = await inspect(storage);
  assert.match(formatReport(storage, report), /80%/u);
  assert.equal(formatBytes(1536), '1.5 KB');
  const theme = {fg: (color: string, s: string) => `[${color}]${s}`} as Theme;
  storage.cleanup.sessions = {age: 86_400_000, size: null};

  for (const [size, color] of [
    [5, 'error'],
    [10, 'warning'],
    [25, 'success'],
  ] as const) {
    storage.cleanup.temp = {age: 3_600_000, size};
    const output = formatReport(storage, report, theme, 40);
    assert.ok(output.includes(`[${color}]━`));
    assert.match(output, /unlimited/u);
    assert.match(output, /1d/u);
    assert.match(output, /1h/u);
  }
});
