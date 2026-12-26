import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';

import {defaults, readSettings} from '../../app/lib/config.ts';
import {setup} from '../helpers.ts';

test('parses units, independent limits and home paths', async t => {
  const {directory} = await setup(t);
  const root = path.dirname(directory);
  const file = path.join(root, 'ext-config.json');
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

  await writeFile(file, JSON.stringify({'session-temp': {directory: '~'}}));
  assert.deepEqual(await readSettings(root), {...defaults, directory: homedir()});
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
    {cleanup: {enabled: true, extra: true}},
    ...[0, '0b', '1zz', '1.2b'].map(maxSize => ({cleanup: {temp: {maxSize}}})),
  ]) {
    await writeFile(path.join(root, 'ext-config.json'), JSON.stringify({'session-temp': value}));
    await assert.rejects(readSettings(root), TypeError);
  }
});
