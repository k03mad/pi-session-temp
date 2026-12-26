import assert from 'node:assert/strict';
import fs, {link, mkdir, readdir, rm, symlink, writeFile} from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import path from 'node:path';
import {test} from 'node:test';

import {removeEmptyProjects, scan, scanOrphans, unchanged} from '../../app/lib/storage.ts';
import {fixture, setup, id} from '../helpers.ts';

test('measures nested regular files without following links and detects changes after scan', async t => {
  const storage = await setup(t);
  const {name, dir, file} = await fixture(storage, 1);
  storage.name = name;
  await mkdir(path.join(dir, 'task'));
  await writeFile(path.join(dir, 'task/out'), '1234');
  await symlink(file, path.join(dir, 'link'));
  const [item] = await scan(storage, t.signal);
  assert.ok(item?.temp);
  assert.equal(item.temp.size, 9);
  assert.ok(await unchanged(storage, item, t.signal));
  await writeFile(path.join(dir, 'task/out'), 'changed text');
  assert.ok(!(await unchanged(storage, item, t.signal)));
  const [fresh] = await scan(storage);
  assert.ok(fresh);
  await rm(file);
  assert.ok(!(await unchanged(storage, fresh, t.signal)));
  await rm(dir, {recursive: true});
  assert.ok(!(await unchanged(storage, item, t.signal)));
});

test('skips vanished files, rejects changed directory types, foreign devices and unexpected IO errors', async t => {
  const storage = await setup(t);
  const {dir, name} = await fixture(storage, 1);
  storage.name = name;
  const {lstat} = fs;
  const missing = Object.assign(new Error('gone'), {code: 'ENOENT'});
  let mode = 'missing';

  const probe = t.mock.method(fs, 'lstat', async (file: string) => {
    const info = await lstat(file);

    if (file.startsWith(dir + path.sep)) {
      if (mode === 'missing') {
        throw missing;
      }

      if (mode === 'device') {
        info.dev++;
      }

      if (mode === 'denied') {
        throw new Error('denied');
      }
    }

    if (file === dir && mode === 'replaced') {
      mode = 'file';
    } else if (file === dir && mode === 'file') {
      info.isDirectory = (): boolean => false;
    }

    return info;
  });

  const remove = t.mock.method(fs, 'rmdir', () => Promise.reject(new Error('busy')));
  syncBuiltinESMExports();

  t.after(() => {
    probe.mock.restore();
    remove.mock.restore();
    syncBuiltinESMExports();
  });

  const [entry] = await scan(storage);
  assert.equal(entry?.temp?.size, 0);
  mode = 'device';
  await assert.rejects(scan(storage), /filesystem boundary/u);
  mode = 'denied';
  await assert.rejects(scan(storage), /denied/u);
  mode = 'replaced';
  await assert.rejects(scan(storage), /Expected a directory/u);
  await assert.rejects(removeEmptyProjects(storage, t.signal), /busy/u);
});

test('distinguishes a session header read error from invalid JSON', async t => {
  const storage = await setup(t);
  await fixture(storage, 1);
  const {open} = fs;

  const mock = t.mock.method(fs, 'open', async (file: string) => {
    const handle = await open(file, 'r');
    t.mock.method(handle, 'read', () => Promise.reject(new Error('header read failed')));
    return handle;
  });

  syncBuiltinESMExports();

  t.after(() => {
    mock.mock.restore();
    syncBuiltinESMExports();
  });

  await assert.rejects(scan(storage), /header read failed/u);
});

test('protects invalid headers, hardlinks, duplicate IDs and unexpected temp files', async t => {
  const storage = await setup(t);

  const bad = [
    '',
    '{',
    '{}',
    '{"type":"session","cwd":"relative"}',
    JSON.stringify({type: 'session', cwd: '/other'}),
    JSON.stringify({type: 'session', cwd: '/work', timestamp: 'bad'}),
  ];

  for (const [i, text] of bad.entries()) {
    const {file} = await fixture(storage, i + 1);
    await writeFile(file, text);
  }

  const hard = await fixture(storage, 10);
  await link(hard.file, path.join(storage.sessions, 'hard'));
  const dup = await fixture(storage, 11);
  await mkdir(path.join(storage.sessions, '--second--'));
  await writeFile(path.join(storage.sessions, '--second--', path.basename(dup.file)), '');
  const odd = await fixture(storage, 12);
  await rm(odd.dir, {recursive: true});
  await writeFile(odd.dir, 'not a directory');

  for (const filename of ['other', `${id}.jsonl`, 'not_valid.jsonl']) {
    await writeFile(path.join(storage.sessions, '--work--', filename), '');
  }

  const sessions = await scan(storage);
  assert.equal(sessions.length, bad.length + 4);
  assert.ok(sessions.every(s => s.protected));
});

test('refuses symlink and overlapping roots and honors cancellation', async t => {
  const storage = await setup(t);
  await fixture(storage, 1);

  for (const directory of [
    storage.sessions,
    path.join(storage.sessions, 'temp'),
    path.dirname(storage.sessions),
  ]) {
    await assert.rejects(scan({...storage, directory}), /Overlapping/u);
  }

  const alias = path.join(path.dirname(storage.sessions), 'alias');
  await symlink(storage.directory, alias);
  await assert.rejects(scan({...storage, directory: alias}), /Unsafe/u);
  await assert.rejects(scan(storage, AbortSignal.abort()), {name: 'AbortError'});
});

test('orphan deletion is invalidated when session history appears and only empty project folders are removed', async t => {
  const storage = await setup(t);
  const {file, name, dir} = await fixture(storage, 1);
  await rm(file);
  await symlink(dir, path.join(storage.directory, 'link'));
  const [orphan] = await scanOrphans(storage, [], t.signal);
  assert.equal(orphan?.name, name);
  assert.ok(await unchanged(storage, orphan, t.signal));
  await writeFile(file, 'new');
  assert.ok(!(await unchanged(storage, orphan, t.signal)));
  await mkdir(path.join(storage.sessions, '--empty--'));
  await mkdir(path.join(storage.sessions, 'other'));
  await removeEmptyProjects(storage, t.signal);
  const folders = await readdir(storage.sessions);
  assert.deepEqual(folders.toSorted(), ['--work--', 'other']);
});
