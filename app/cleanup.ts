import {randomUUID} from 'node:crypto';
import {rename, rm, unlink} from 'node:fs/promises';
import path from 'node:path';

import {lock, stat} from './activity.ts';
import {checkRoots, scan, type Session, type Storage, unchanged, usedFile} from './storage.ts';

interface Totals {
  bytes: number;
  directories: number;
  files: number;
}

const empty = (): Totals => ({bytes: 0, directories: 0, files: 0});

const bytes = (session: Session, includeSessions: boolean): number =>
  (session.temp?.size ?? 0) + (includeSessions ? (session.history?.size ?? 0) : 0);

export interface Report {
  sessions: Session[];
  candidates: Session[];
  total: number;
  eligible: number;
}

export const inspect = async (storage: Storage, signal?: AbortSignal): Promise<Report> => {
  const sessions = await scan(storage, signal);
  const {age, size, includeSessions} = storage;
  const total = sessions.reduce((sum, session) => sum + bytes(session, includeSessions), 0);
  const candidates: Session[] = [];
  const now = Date.now();
  let eligible = 0;

  for (const session of sessions.toSorted(
    (a, b) => a.used - b.used || a.name.localeCompare(b.name),
  )) {
    if (session.protected || (!session.temp && !(includeSessions && session.history))) {
      continue;
    }

    const expired = age !== null && now - session.used > age;
    const overBudget = size !== null && total - eligible > size;

    if (!expired && !overBudget) {
      break;
    }

    candidates.push(session);
    eligible += bytes(session, includeSessions);
  }

  return {sessions, candidates, total, eligible};
};

const remove = async (
  storage: Storage,
  session: Session,
  totals: Totals,
  signal: AbortSignal,
): Promise<void> => {
  await checkRoots(storage);

  if (!(await unchanged(storage, session, signal)) || signal.aborted) {
    return;
  }

  const {temp, history, name} = session;

  if (temp) {
    // Detach first so a new session cannot write into a tree being removed.
    const detached = path.join(storage.directory, `.cleanup-${randomUUID()}`);
    await rename(temp.file, detached);

    try {
      await rm(detached, {recursive: true});
    } catch (err) {
      if (!(await stat(temp.file))) {
        await rename(detached, temp.file);
      }

      throw err;
    }

    totals.bytes += temp.size;
    totals.directories++;
  }

  if (history && storage.includeSessions) {
    if (temp) {
      await checkRoots(storage);

      if (
        !(await unchanged(storage, {name, history, protected: false, used: session.used}, signal))
      ) {
        return;
      }
    }

    if (signal.aborted) {
      return;
    }

    await unlink(history.file);
    totals.bytes += history.size;
    totals.files++;
  }

  const marker = usedFile(storage, name);
  const info = await stat(marker);

  if (info?.isFile() && info.ctimeMs <= session.used) {
    await unlink(marker);
  }
};

export const cleanup = async (
  storage: Storage,
  signal: AbortSignal,
  notify: (result: Totals) => void,
): Promise<void> => {
  if (!storage.enabled || (storage.age === null && storage.size === null)) {
    return;
  }

  const release = await lock(storage.state);

  if (!release) {
    return;
  }

  const totals = empty();

  try {
    const {candidates} = await inspect(storage, signal);

    for (const session of candidates) {
      if (signal.aborted) {
        break;
      }

      await remove(storage, session, totals, signal);
    }
  } finally {
    await release();

    if (totals.directories + totals.files > 0) {
      notify(totals);
    }
  }
};
