import assert from 'node:assert/strict';
import fs, {mkdir, readdir, readFile, rename, writeFile, utimes} from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import path from 'node:path';
import {test} from 'node:test';

import {cleanup, inspect} from '../../app/lib/cleanup.ts';
import {fixture, setup} from '../helpers.ts';

test('reclaims the oldest temp directory and orphans only when a configured limit is exceeded', async t => {
  const storage = await setup(t);
  const notify = t.mock.fn();
  const {name} = await fixture(storage, 1, '123456');
  await writeFile(path.join(storage.directory, 'orphan'), 'xyz');
  await mkdir(path.join(storage.directory, 'orphan-dir'));
  await cleanup(storage, t.signal, notify);
  assert.equal(notify.mock.callCount(), 0);
  const latest = await fixture(storage, 2, '12345');
  const report = await inspect(storage);
  assert.equal(report.temp.total, 11);

  assert.deepEqual(
    [...report.temp.candidates].map(s => s.name),
    [name],
  );

  await cleanup(storage, t.signal, notify);
  assert.deepEqual(await readdir(storage.directory), [latest.name]);

  assert.deepEqual(notify.mock.calls[0]?.arguments, [
    {directories: 2, files: 0, tempFiles: 1, bytes: 9},
    'temp.maxSize',
  ]);
});

test('paired history deletion counts temp bytes once, excludes the current session and preserves recent history', async t => {
  const storage = await setup(t);
  const old = await fixture(storage, 1, '123456789');
  const latest = await fixture(storage, 2);
  const active = await fixture(storage, 3);
  storage.name = active.name;
  t.mock.timers.enable({apis: ['Date'], now: Date.UTC(2020, 0, 3)});
  storage.cleanup.sessions = {age: 86_400_000, size: null};
  const report = await inspect(storage);
  assert.equal(report.temp.eligible, 9);
  assert.deepEqual(report.temp.triggers, []);
  assert.equal(report.history.candidates.size, 1);
  const notify = t.mock.fn();
  await cleanup(storage, t.signal, notify);
  assert.equal(notify.mock.calls[0]?.arguments[1], 'sessions.maxAge');
  assert.deepEqual(await readdir(storage.directory), [latest.name, active.name]);
  const remaining = await readdir(path.dirname(old.file));
  assert.equal(remaining.length, 2);
  storage.cleanup.sessions = {age: null, size: 1};
  await cleanup(storage, t.signal, notify);
  assert.deepEqual(await readdir(storage.directory), [active.name]);
});

test('skips a file changed between inspection and deletion and stops before the next candidate on abort', async t => {
  const storage = await setup(t);
  const first = await fixture(storage, 1, '123456');
  const second = await fixture(storage, 2, '123456');
  await utimes(first.file, 1, 1);
  await utimes(second.file, 1, 1);
  storage.cleanup.temp = {age: null, size: 1};
  const controller = new AbortController();
  const {lstat} = fs;
  let seen = false;

  const probe = t.mock.method(fs, 'lstat', async (file: string) => {
    if (file === first.file) {
      if (seen) {
        await writeFile(file, 'new history');
        controller.abort();
      }

      seen = true;
    }

    return lstat(file);
  });

  syncBuiltinESMExports();

  t.after(() => {
    probe.mock.restore();
    syncBuiltinESMExports();
  });

  const notify = t.mock.fn();
  await cleanup(storage, controller.signal, notify);
  assert.ok(controller.signal.aborted);
  assert.equal(notify.mock.callCount(), 0);

  const remaining = await readdir(storage.directory);
  assert.deepEqual(remaining.toSorted(), [first.name, second.name].toSorted());
});

test('preserves a replacement history created while deleting its paired temp directory', async t => {
  const storage = await setup(t);
  const {dir, file} = await fixture(storage, 1);
  storage.cleanup.temp = null;
  storage.cleanup.sessions = {age: null, size: 1};
  const replacement = path.join(path.dirname(storage.sessions), 'replacement');
  await writeFile(replacement, 'new history');
  const {rm} = fs;

  const remove = t.mock.method(
    fs,
    'rm',
    async (target: string, options: Parameters<typeof rm>[1]) => {
      await rm(target, options);

      if (target === dir) {
        await rename(replacement, file);
      }
    },
  );

  syncBuiltinESMExports();

  t.after(() => {
    remove.mock.restore();
    syncBuiltinESMExports();
  });

  const notify = t.mock.fn();
  await cleanup(storage, t.signal, notify);
  assert.deepEqual(await readdir(storage.directory), []);
  assert.equal(await readFile(file, 'utf8'), 'new history');

  assert.deepEqual(notify.mock.calls[0]?.arguments, [
    {directories: 1, files: 0, tempFiles: 0, bytes: 5},
    'sessions.maxSize',
  ]);
});

test('expires sessions by last activity even when the oldest name was resumed', async t => {
  const storage = await setup(t);
  const resumed = await fixture(storage, 1);
  const expired = await fixture(storage, 2);
  const now = new Date(Date.UTC(2020, 0, 4));
  await utimes(resumed.file, now, now);
  t.mock.timers.enable({apis: ['Date'], now});
  storage.cleanup.temp = null;
  storage.cleanup.sessions = {age: 86_400_000, size: null};
  const report = await inspect(storage);

  assert.deepEqual(
    [...report.history.candidates].map(item => item.name),
    [expired.name],
  );

  await cleanup(storage, t.signal, t.mock.fn());
  assert.deepEqual(await readdir(storage.directory), [resumed.name]);
  assert.deepEqual(await readdir(path.dirname(resumed.file)), [path.basename(resumed.file)]);
});

test('disabled scopes and sessions without any limits leave data alone', async t => {
  const storage = await setup(t);
  const {dir, file} = await fixture(storage, 1, '12345678901');
  const history = await readFile(file);
  const limits = storage.cleanup.temp;
  storage.cleanup.enabled = false;
  const notify = t.mock.fn();
  await cleanup(storage, t.signal, notify);
  const disabled = await inspect(storage);
  assert.equal(disabled.temp.total, 11);
  assert.equal(await readFile(path.join(dir, 'result'), 'utf8'), '12345678901');
  assert.deepEqual(await readFile(file), history);
  storage.cleanup.enabled = true;
  storage.cleanup.temp = null;
  await cleanup(storage, t.signal, notify);
  assert.equal(notify.mock.callCount(), 0);
  const report = await inspect(storage);
  assert.equal(report.temp.total, 11);
  storage.cleanup.temp = limits;
  await cleanup(storage, t.signal, notify);
  assert.deepEqual(await readdir(storage.directory), []);
  assert.deepEqual(await readFile(file), history);
  assert.equal(notify.mock.callCount(), 1);
});
