import {rm, unlink} from 'node:fs/promises';

import {checkRoots, scan, type Session, type Storage, unchanged} from './storage.ts';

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
    (a, b) => a.opened - b.opened || a.name.localeCompare(b.name),
  )) {
    if (session.name === storage.name || session.protected || (!session.temp && !includeSessions)) {
      continue;
    }

    const expired = age !== null && now - session.opened > age;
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

  const {temp, history} = session;

  if (temp) {
    await rm(temp.file, {recursive: true});
    totals.bytes += temp.size;
    totals.directories++;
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
  notify: (result: Totals) => void,
): Promise<void> => {
  if (!storage.enabled || (storage.age === null && storage.size === null)) {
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
    if (totals.directories + totals.files > 0) {
      notify(totals);
    }
  }
};
