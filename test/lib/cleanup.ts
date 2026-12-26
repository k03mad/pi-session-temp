import assert from 'node:assert/strict';
import fs, {mkdir, readdir, writeFile, utimes} from 'node:fs/promises';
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

test('disabled scopes and sessions without any limits leave data alone', async t => {
  const storage = await setup(t);
  await fixture(storage, 1);
  storage.cleanup.enabled = false;
  const notify = t.mock.fn();
  await cleanup(storage, t.signal, notify);
  storage.cleanup.enabled = true;
  storage.cleanup.temp = null;
  await cleanup(storage, t.signal, notify);
  assert.equal(notify.mock.callCount(), 0);
  const report = await inspect(storage);
  assert.equal(report.temp.total, 5);
});
