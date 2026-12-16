import type {Stats} from 'node:fs';
import {lstat, open, readFile, realpath} from 'node:fs/promises';
import path from 'node:path';

import {activeNames, entries, stat} from './activity.ts';
import {defaultDirectory, type Settings} from './config.ts';

export const sessionName =
  /^(?:\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z_)?[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/u;

export interface Storage extends Settings {
  name: string;
  sessions: string;
  state: string;
}

interface Item {
  file: string;
  size: number;
  modified: number;
  identity: string;
}

export interface Session {
  name: string;
  temp?: Item;
  history?: Item;
  used: number;
  protected: boolean;
}

const item = (file: string, info: Stats): Item => ({
  file,
  size: info.isDirectory() ? 0 : info.size,
  modified: info.mtimeMs,
  identity: `${info.dev}:${info.ino}:${info.ctimeMs}`,
});

const measure = async (dir: string, info: Stats, signal?: AbortSignal): Promise<Item> => {
  const result = item(dir, info);
  const pending = [dir];

  while (pending.length > 0) {
    const parent = pending.pop();

    if (!parent) {
      break;
    }

    const children = await entries(parent);

    for (let i = 0; i < children.length; i += 32) {
      signal?.throwIfAborted();
      const batch = children.slice(i, i + 32).map(entry => path.join(parent, entry.name));
      const stats = await Promise.all(batch.map(file => stat(file)));

      for (const [index, file] of batch.entries()) {
        const child = stats[index];

        if (!child) {
          continue;
        }

        if (child.dev !== info.dev) {
          throw new Error('Refusing to cross a filesystem boundary');
        }

        if (child.isDirectory()) {
          pending.push(file);
        } else if (child.isFile()) {
          result.size += child.size;
        }

        result.modified = Math.max(result.modified, child.mtimeMs);
      }
    }
  }

  return result;
};

const validHeader = async (file: string, name: string): Promise<boolean> => {
  const handle = await open(file, 'r');

  try {
    const {buffer, bytesRead} = await handle.read(Buffer.alloc(8192));
    const line = buffer.toString('utf8', 0, bytesRead).split('\n', 1)[0];

    if (!line) {
      return false;
    }

    const header = JSON.parse(line);

    return (
      header?.type === 'session' &&
      typeof header.cwd === 'string' &&
      path.isAbsolute(header.cwd) &&
      `--${header.cwd.replace(/^[/\\]/u, '').replaceAll(/[/\\:]/gu, '-')}--` ===
        path.basename(path.dirname(file)) &&
      typeof header.timestamp === 'string' &&
      Number.isFinite(Date.parse(header.timestamp)) &&
      `${header.timestamp.replaceAll(/[:.]/gu, '-')}_${header.id}` === name
    );
  } catch (err) {
    if (err instanceof SyntaxError) {
      return false;
    }

    throw err;
  } finally {
    await handle.close();
  }
};

const history = async (
  root: string,
  groups: Map<string, Session>,
  signal?: AbortSignal,
): Promise<void> => {
  for (const project of await entries(root)) {
    if (!project.isDirectory() || !/^--.*--$/u.test(project.name)) {
      continue;
    }

    const directory = path.join(root, project.name);

    for (const entry of await entries(directory)) {
      signal?.throwIfAborted();
      const name = path.basename(entry.name, '.jsonl');

      if (name === entry.name || !name.includes('_') || !sessionName.test(name)) {
        continue;
      }

      const file = path.join(directory, entry.name);
      const info = await stat(file);
      const session = groups.get(name);

      if (session || !info?.isFile() || info.nlink !== 1 || !(await validHeader(file, name))) {
        groups.set(name, {name, used: 0, protected: true});
        continue;
      }

      groups.set(name, {name, used: info.mtimeMs, protected: false, history: item(file, info)});
    }
  }
};

export const usedFile = (storage: Storage, name: string): string =>
  path.join(storage.state, `${name}.used`);

export const checkRoots = async ({directory, sessions, state}: Storage): Promise<void> => {
  for (const root of [directory, sessions, state]) {
    const info = await stat(root);

    if (info && (!info.isDirectory() || path.relative(root, await realpath(root)) !== '')) {
      throw new Error('Unsafe storage path');
    }
  }

  for (const root of [sessions, state]) {
    if (
      directory === path.parse(directory).root ||
      directory === root ||
      directory.startsWith(root + path.sep) ||
      root.startsWith(directory + path.sep)
    ) {
      throw new Error('Overlapping storage paths');
    }
  }
};

export const scan = async (storage: Storage, signal?: AbortSignal): Promise<Session[]> => {
  await checkRoots(storage);
  const groups = new Map<string, Session>();
  await history(storage.sessions, groups, signal);
  const active = await activeNames(storage.state);
  active.add(storage.name);

  for (const {name} of await entries(storage.directory)) {
    if (!sessionName.test(name) && name !== storage.name) {
      continue;
    }

    const session = groups.get(name) ?? {name, used: 0, protected: false};
    const dir = path.join(storage.directory, name);
    const info = await stat(dir);
    const marker = usedFile(storage, name);
    const recorded = await stat(marker);

    const known =
      active.has(name) ||
      (session.history && storage.directory === defaultDirectory) ||
      (recorded?.isFile() && recorded.size < 8192 && (await readFile(marker, 'utf8')) === dir);

    if (!known || !info?.isDirectory()) {
      session.protected = true;
      continue;
    }

    session.temp = await measure(dir, info, signal);
    session.used = Math.max(session.used, session.temp.modified);
    groups.set(name, session);
  }

  for (const session of groups.values()) {
    const marker = await stat(usedFile(storage, session.name));
    session.used = Math.max(session.used, marker?.ctimeMs ?? 0);
    session.protected ||= active.has(session.name) || Boolean(marker && !marker.isFile());
  }

  return [...groups.values()];
};

export const unchanged = async (
  storage: Storage,
  session: Session,
  signal: AbortSignal,
): Promise<boolean> => {
  const {temp, history: file, name} = session;
  const dir = path.join(storage.directory, name);
  const info = await stat(dir);

  if (temp && info?.isDirectory()) {
    const latest = await measure(dir, info, signal);

    if (
      latest.identity !== temp.identity ||
      latest.modified !== temp.modified ||
      latest.size !== temp.size
    ) {
      return false;
    }
  } else if (info || temp) {
    return false;
  }

  if (file) {
    const parent = await lstat(path.dirname(file.file));
    const current = parent.isDirectory() && (await stat(file.file));

    if (!current || !current.isFile() || item(file.file, current).identity !== file.identity) {
      return false;
    }
  }

  const active = await activeNames(storage.state);
  const marker = await stat(usedFile(storage, name));
  return !active.has(name) && (!marker || (marker.isFile() && marker.ctimeMs <= session.used));
};
