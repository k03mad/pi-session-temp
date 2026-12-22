import {rm, unlink} from 'node:fs/promises';

import type {Limits} from './config.ts';
import {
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

export interface Plan {
  total: number;
  eligible: number;
  candidates: Set<Session>;
  triggers: string[];
}

export interface Report {
  sessions: Session[];
  temp: Plan;
  history: Plan;
}

const plan = (
  sessions: Session[],
  scope: 'temp' | 'sessions',
  limits: Limits | null,
  current: string,
  now: number,
  paired?: Set<Session>,
): Plan => {
  const key = scope === 'sessions' ? 'history' : 'temp';
  const candidates = new Set<Session>();
  const triggers = new Set<string>();
  let total = 0;
  let eligible = 0;

  for (const session of sessions) {
    const item = session[key];

    if (item) {
      total += item.size;

      // deleting history also frees its temp directory before the temp budget applies
      if (paired?.has(session)) {
        candidates.add(session);
        eligible += item.size;
      }
    }
  }

  if (limits) {
    const {age, size} = limits;

    if (size !== null && total - eligible > size) {
      triggers.add(`${scope}.maxSize`);
    }

    for (const session of sessions) {
      const item = session[key];

      if (!item || session.name === current || session.protected || candidates.has(session)) {
        continue;
      }

      const expired = age !== null && now - modified(session) > age;

      if (!expired && (size === null || total - eligible <= size)) {
        break;
      }

      if (expired) {
        triggers.add(`${scope}.maxAge`);
      }

      candidates.add(session);
      eligible += item.size;
    }
  }

  return {total, eligible, candidates, triggers: [...triggers]};
};

export const inspect = async (storage: Storage, signal?: AbortSignal): Promise<Report> => {
  const sessions = await scan(storage, signal);
  sessions.sort((a, b) => modified(a) - modified(b) || a.name.localeCompare(b.name));
  const {cleanup, name} = storage;
  const now = Date.now();
  const history = plan(sessions, 'sessions', cleanup.sessions, name, now);
  const temp = plan(sessions, 'temp', cleanup.temp, name, now, history.candidates);

  return {sessions, temp, history};
};

const remove = async (
  storage: Storage,
  session: Session,
  removeHistory: boolean,
  totals: Totals,
  signal: AbortSignal,
): Promise<void> => {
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

  if (history && removeHistory) {
    if (temp && !(await unchanged(storage, {name: session.name, history}, signal))) {
      return;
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
  const {enabled, temp, sessions} = storage.cleanup;

  if (!enabled || (!temp && !sessions)) {
    return;
  }

  const report = await inspect(storage, signal);
  const {history} = report;
  const trigger = [...report.temp.triggers, ...history.triggers].join(',');

  if (!trigger) {
    return;
  }

  const totals = empty();

  try {
    const candidates = new Set([...history.candidates, ...report.temp.candidates]);

    if (report.temp.triggers.length > 0) {
      for (const orphan of await scanOrphans(storage, report.sessions, signal)) {
        candidates.add(orphan);
      }
    }

    for (const session of candidates) {
      if (signal.aborted) {
        break;
      }

      await remove(storage, session, history.candidates.has(session), totals, signal);
    }

    if (history.triggers.length > 0 && !signal.aborted) {
      await removeEmptyProjects(storage, signal);
    }
  } finally {
    if (totals.directories + totals.tempFiles + totals.files > 0) {
      notify(totals, trigger);
    }
  }
};
