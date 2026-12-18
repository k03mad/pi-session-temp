import {rm, unlink} from 'node:fs/promises';

import {
  checkRoots,
  removeEmptyProjects,
  scan,
  scanOrphans,
  type Session,
  type Storage,
  unchanged,
} from './storage.ts';

interface Totals {
  bytes: number;
  directories: number;
  tempFiles: number;
  files: number;
}

const empty = (): Totals => ({bytes: 0, directories: 0, tempFiles: 0, files: 0});

const modified = (session: Session): number => session.history?.modified ?? 0;

const bytes = (session: Session, includeSessions: boolean): number =>
  (session.temp?.size ?? 0) + (includeSessions ? (session.history?.size ?? 0) : 0);

export interface Report {
  sessions: Session[];
  candidates: Session[];
  total: number;
  eligible: number;
  trigger: string;
}

export const inspect = async (storage: Storage, signal?: AbortSignal): Promise<Report> => {
  const sessions = await scan(storage, signal);
  const {age, size, includeSessions} = storage;
  const total = sessions.reduce((sum, session) => sum + bytes(session, includeSessions), 0);
  const candidates: Session[] = [];
  const triggers = new Set<string>();
  const now = Date.now();
  let eligible = 0;

  for (const session of sessions.toSorted(
    (a, b) => modified(a) - modified(b) || a.name.localeCompare(b.name),
  )) {
    if (session.name === storage.name || session.protected || (!session.temp && !includeSessions)) {
      continue;
    }

    const expired = age !== null && now - modified(session) > age;
    const overBudget = size !== null && total - eligible > size;

    if (!expired && !overBudget) {
      break;
    }

    if (expired) {
      triggers.add('maxAge');
    }

    candidates.push(session);
    eligible += bytes(session, includeSessions);
  }

  if (size !== null && total > size) {
    triggers.add('maxSize');
  }

  return {sessions, candidates, total, eligible, trigger: [...triggers].join(',')};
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

  const {temp, history} = session;

  if (temp) {
    if (temp.directory) {
      await rm(temp.file, {recursive: true});
      totals.directories++;
    } else {
      await unlink(temp.file);
      totals.tempFiles++;
    }

    totals.bytes += temp.size;
  }

  if (history && storage.includeSessions) {
    if (temp) {
      await checkRoots(storage);

      if (!(await unchanged(storage, {name: session.name, history}, signal))) {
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
};

export const cleanup = async (
  storage: Storage,
  signal: AbortSignal,
  notify: (result: Totals, trigger: string) => void,
): Promise<void> => {
  if (!storage.enabled || (storage.age === null && storage.size === null)) {
    return;
  }

  const {sessions, candidates, trigger} = await inspect(storage, signal);

  if (!trigger) {
    return;
  }

  const totals = empty();

  try {
    const orphans = await scanOrphans(storage, sessions, signal);

    for (const session of [...candidates, ...orphans]) {
      if (signal.aborted) {
        break;
      }

      await remove(storage, session, totals, signal);
    }

    if (storage.includeSessions && !signal.aborted) {
      await removeEmptyProjects(storage, signal);
    }
  } finally {
    if (totals.directories + totals.tempFiles + totals.files > 0) {
      notify(totals, trigger);
    }
  }
};
