import {randomUUID} from 'node:crypto';
import type {Dirent, Stats} from 'node:fs';
import {lstat, mkdir, readdir, rename, rmdir, unlink, writeFile} from 'node:fs/promises';
import path from 'node:path';

export const isCode = (err: unknown, code: string): boolean =>
  err instanceof Error && 'code' in err && err.code === code;

export const stat = async (file: string): Promise<Stats | undefined> => {
  try {
    return await lstat(file);
  } catch (err) {
    if (!isCode(err, 'ENOENT')) {
      throw err;
    }

    return undefined;
  }
};

export const entries = async (dir: string): Promise<Dirent[]> => {
  const info = await stat(dir);

  if (!info) {
    return [];
  }

  if (!info.isDirectory()) {
    throw new Error('Expected a directory, not a file or symlink');
  }

  return readdir(dir, {withFileTypes: true});
};

const owner = (): string => `${process.pid}.${randomUUID()}`;

const alive = (token: string): boolean => {
  const pid = Number(token.split('.')[0]);

  if (!Number.isSafeInteger(pid) || pid <= 0) {
    return true;
  }

  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return !isCode(err, 'ESRCH');
  }
};

export type Release = () => Promise<void>;

export const watch = async (
  state: string,
  name: string,
  temp: string,
  history?: string,
): Promise<Release> => {
  await mkdir(state, {recursive: true, mode: 0o700});

  const info = await lstat(state);

  if (!info.isDirectory()) {
    throw new Error('Unsafe activity directory');
  }

  const file = path.join(state, `${name}.${owner()}`);
  await writeFile(file, temp, {flag: 'wx', mode: 0o600});

  return async (): Promise<void> => {
    if (!(await stat(temp)) && !(history && (await stat(history)))) {
      await unlink(file);
      return;
    }

    // Renaming records the close time (ctime) without changing the session file.
    await rename(file, path.join(state, `${name}.used`));
  };
};

export const activeNames = async (state: string): Promise<Set<string>> => {
  const names = new Set<string>();

  for (const {name} of await entries(state)) {
    const dot = name.indexOf('.');

    if (dot > 0 && !name.endsWith('.used') && alive(name.slice(dot + 1))) {
      names.add(name.slice(0, dot));
    }
  }

  return names;
};

// A nonempty directory can be published atomically but never replaced by another contender.
export const lock = async (state: string): Promise<Release | undefined> => {
  const dir = path.join(state, 'cleanup');
  const owners = await entries(dir);

  if (owners.length > 0) {
    const [prior] = owners;

    if (
      owners.length !== 1 ||
      !prior?.isFile() ||
      !/^\d+\.[\da-f-]{36}$/u.test(prior.name) ||
      alive(prior.name)
    ) {
      return undefined;
    }

    try {
      await unlink(path.join(dir, prior.name));
      await rmdir(dir);
    } catch (err) {
      if (!isCode(err, 'ENOENT') && !isCode(err, 'ENOTEMPTY')) {
        throw err;
      }
    }
  }

  const token = owner();
  const staging = path.join(state, `lock-${token}`);
  await mkdir(staging, {mode: 0o700});
  await writeFile(path.join(staging, token), '', {flag: 'wx'});

  try {
    await rename(staging, dir);
  } catch (err) {
    await unlink(path.join(staging, token));
    await rmdir(staging);

    if (isCode(err, 'EEXIST') || isCode(err, 'ENOTEMPTY') || isCode(err, 'EPERM')) {
      return undefined;
    }

    throw err;
  }

  return async (): Promise<void> => {
    await rename(dir, staging);
    await unlink(path.join(staging, token));
    await rmdir(staging);
  };
};
