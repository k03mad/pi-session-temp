import {mkdir, mkdtemp, realpath, rm, utimes, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {TestContext} from 'node:test';

import type {Storage} from '../app/lib/storage.ts';

export const id = '00000000-0000-0000-0000-000000000001';

export const setup = async (t: TestContext): Promise<Storage> => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'session-temp-')));
  t.after(() => rm(root, {recursive: true, force: true}));

  return {
    directory: path.join(root, 'temp'),
    sessions: path.join(root, 'sessions'),
    name: id,
    prompt: true,
    cleanup: {enabled: true, temp: {age: null, size: 10}, sessions: null},
  };
};

export const fixture = async (
  storage: Storage,
  day: number,
  data = 'hello',
): Promise<{file: string; name: string; dir: string}> => {
  const timestamp = new Date(Date.UTC(2020, 0, day)).toISOString();
  const name = `${timestamp.replaceAll(/[:.]/gu, '-')}_${id}`;
  const project = path.join(storage.sessions, '--work--');
  const file = path.join(project, `${name}.jsonl`);
  const dir = path.join(storage.directory, name);
  await mkdir(project, {recursive: true});
  await mkdir(dir, {recursive: true});
  await writeFile(file, `${JSON.stringify({type: 'session', timestamp, id, cwd: '/work'})}\n`);
  await utimes(file, new Date(timestamp), new Date(timestamp));
  await writeFile(path.join(dir, 'result'), data);
  return {file, name, dir};
};
