import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';

import {defaults, readSettings} from '../../app/lib/config.ts';
import {setup} from '../helpers.ts';

test('parses units, independent limits and home paths, disabling legacy cleanup', async t => {
  const {directory} = await setup(t);
  const root = path.dirname(directory);
  const file = path.join(root, 'ext-config.json');
  const legacy = t.mock.fn();
  await writeFile(file, '{}');
  assert.deepEqual(await readSettings(root), defaults);

  await writeFile(
    file,
    JSON.stringify({
      'session-temp': {
        directory: '~/tmp',
        prompt: false,
        cleanup: {
          enabled: true,
          temp: {maxAge: '1.5 H', maxSize: '0.5kb'},
          sessions: {maxAge: null, maxSize: null},
        },
      },
    }),
  );

  assert.deepEqual(await readSettings(root), {
    directory: path.join(homedir(), 'tmp'),
    prompt: false,
    cleanup: {enabled: true, temp: {age: 5_400_000, size: 512}, sessions: null},
  });

  await writeFile(
    file,
    JSON.stringify({'session-temp': {directory: '~', cleanup: {enabled: true, maxAge: '1d'}}}),
  );

  const settings = await readSettings(root, legacy);
  assert.equal(settings.directory, homedir());
  assert.equal(settings.cleanup.enabled, false);
  assert.equal(legacy.mock.callCount(), 1);
});

test('rejects invalid keys, paths, units and fractional bytes', async t => {
  const {directory} = await setup(t);
  const root = path.dirname(directory);

  for (const value of [
    false,
    [],
    1,
    {extra: true},
    {directory: 'relative'},
    {directory: 0},
    {directory: 'x\0'},
    {prompt: 0},
    {cleanup: {enabled: 1}},
    ...[0, '0b', '1zz', '1.2b'].map(maxSize => ({cleanup: {temp: {maxSize}}})),
  ]) {
    await writeFile(path.join(root, 'ext-config.json'), JSON.stringify({'session-temp': value}));
    await assert.rejects(readSettings(root), TypeError);
  }
});
