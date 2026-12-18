import type {Dirent, Stats} from 'node:fs';
import {lstat, open, readdir, realpath, rmdir} from 'node:fs/promises';
import path from 'node:path';

import type {Settings} from './config.ts';

export const isCode = (err: unknown, code: string): boolean =>
  err instanceof Error && 'code' in err && err.code === code;

const stat = async (file: string): Promise<Stats | undefined> => {
  try {
    return await lstat(file);
  } catch (err) {
    if (!isCode(err, 'ENOENT')) {
      throw err;
    }

    return undefined;
  }
};

const entries = async (dir: string): Promise<Dirent[]> => {
  const info = await stat(dir);

  if (!info) {
    return [];
  }

  if (!info.isDirectory()) {
    throw new Error('Expected a directory, not a file or symlink');
  }

  return readdir(dir, {withFileTypes: true});
};

export const sessionName =
  /^(?:\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z_)?[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/u;

export interface Storage extends Settings {
  name: string;
  sessions: string;
}

interface Item {
  file: string;
  directory: boolean;
  size: number;
  modified: number;
  identity: string;
}

export interface Session {
  name: string;
  temp?: Item;
  history?: Item;
  protected: boolean;
}

const item = (file: string, info: Stats): Item => ({
  file,
  directory: info.isDirectory(),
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
    if (!(err instanceof SyntaxError)) {
      throw err;
    }
  } finally {
    await handle.close();
  }

  return false;
};

const projects = async (root: string): Promise<string[]> => {
  const children = await entries(root);

  return children
    .filter(entry => entry.isDirectory() && /^--.*--$/u.test(entry.name))
    .map(entry => path.join(root, entry.name));
};

const history = async (
  root: string,
  groups: Map<string, Session>,
  signal?: AbortSignal,
): Promise<void> => {
  for (const directory of await projects(root)) {
    for (const entry of await entries(directory)) {
      signal?.throwIfAborted();
      const name = path.basename(entry.name, '.jsonl');

      if (name === entry.name || !name.includes('_') || !sessionName.test(name)) {
        continue;
      }

      const file = path.join(directory, entry.name);
      const info = await stat(file);

      if (
        groups.has(name) ||
        !info?.isFile() ||
        info.nlink !== 1 ||
        !(await validHeader(file, name))
      ) {
        groups.set(name, {name, protected: true});
        continue;
      }

      groups.set(name, {name, protected: false, history: item(file, info)});
    }
  }
};

export const checkRoots = async ({directory, sessions}: Storage): Promise<void> => {
  for (const root of [directory, sessions]) {
    const info = await stat(root);

    if (info && (!info.isDirectory() || path.relative(root, await realpath(root)) !== '')) {
      throw new Error('Unsafe storage path');
    }
  }

  if (
    directory === path.parse(directory).root ||
    directory === sessions ||
    directory.startsWith(sessions + path.sep) ||
    sessions.startsWith(directory + path.sep)
  ) {
    throw new Error('Overlapping storage paths');
  }
};

export const removeEmptyProjects = async (storage: Storage, signal: AbortSignal): Promise<void> => {
  await checkRoots(storage);

  for (const directory of await projects(storage.sessions)) {
    signal.throwIfAborted();

    try {
      await rmdir(directory);
    } catch (err) {
      if (!isCode(err, 'ENOTEMPTY') && !isCode(err, 'EEXIST') && !isCode(err, 'ENOENT')) {
        throw err;
      }
    }
  }
};

export const scan = async (storage: Storage, signal?: AbortSignal): Promise<Session[]> => {
  await checkRoots(storage);
  const groups = new Map<string, Session>();
  await history(storage.sessions, groups, signal);

  if (!groups.has(storage.name)) {
    groups.set(storage.name, {name: storage.name, protected: true});
  }

  for (const session of groups.values()) {
    const {name} = session;

    if (!session.history && name !== storage.name) {
      continue;
    }

    const dir = path.join(storage.directory, name);
    const info = await stat(dir);

    if (info?.isDirectory()) {
      session.temp = await measure(dir, info, signal);
    } else if (info) {
      session.protected = true;
    }
  }

  return [...groups.values()];
};

export const scanOrphans = async (
  storage: Storage,
  sessions: Session[],
  signal: AbortSignal,
): Promise<Session[]> => {
  await checkRoots(storage);
  const known = new Set(sessions.map(session => session.name));
  const orphans: Session[] = [];
  const root = await stat(storage.directory);

  for (const {name} of await entries(storage.directory)) {
    signal.throwIfAborted();

    if (known.has(name)) {
      continue;
    }

    const file = path.join(storage.directory, name);
    const info = await stat(file);

    if (!info || info.dev !== root?.dev || (!info.isFile() && !info.isDirectory())) {
      continue;
    }

    const temp = info.isDirectory() ? await measure(file, info, signal) : item(file, info);
    orphans.push({name, temp, protected: false});
  }

  return orphans;
};

export const unchanged = async (
  storage: Storage,
  session: Pick<Session, 'name' | 'temp' | 'history'>,
  signal: AbortSignal,
): Promise<boolean> => {
  const {temp, history: file, name} = session;
  const dir = path.join(storage.directory, name);
  const info = await stat(dir);

  if (temp && info && (temp.directory ? info.isDirectory() : info.isFile())) {
    const latest = temp.directory ? await measure(dir, info, signal) : item(dir, info);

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

  if (!file && temp?.directory) {
    // a session may have appeared since the initial scan
    const filename = `${name}.jsonl`;

    for (const project of await entries(storage.sessions)) {
      signal.throwIfAborted();

      if (
        project.name === filename ||
        (project.isDirectory() && (await stat(path.join(storage.sessions, project.name, filename))))
      ) {
        return false;
      }
    }
  }

  if (file) {
    const parent = await lstat(path.dirname(file.file));
    const current = parent.isDirectory() && (await stat(file.file));

    if (!current || !current.isFile() || item(file.file, current).identity !== file.identity) {
      return false;
    }
  }

  return true;
};
