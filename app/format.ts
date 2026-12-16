import {stripVTControlCharacters} from 'node:util';

import type {Theme, ThemeColor} from '@earendil-works/pi-coding-agent';

import type {Report} from './cleanup.ts';
import type {Storage} from './storage.ts';

export const count = (value: number, singular: string, plural = `${singular}s`): string =>
  `${value} ${value === 1 ? singular : plural}`;

export const formatBytes = (bytes: number): string => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];

  const unit =
    bytes > 0 ? Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024))) : 0;

  return `${Number((bytes / 1024 ** unit).toFixed(2))} ${units[unit]}`;
};

const duration = (age: number | null): string => {
  if (age === null) {
    return 'off';
  }

  const hours = age / 3_600_000;
  return hours % 24 === 0 ? `${hours / 24}d` : `${hours}h`;
};

const usageColor = (ratio: number): ThemeColor => {
  if (ratio >= 1) {
    return 'error';
  }

  return ratio >= 0.8 ? 'warning' : 'success';
};

export const formatReport = (
  storage: Storage,
  report: Report,
  theme?: Theme,
  width = 80,
): string => {
  const {age, size, name, includeSessions, enabled} = storage;
  const {sessions, total, candidates, eligible} = report;
  const current = sessions.find(session => session.name === name);
  const temp = sessions.reduce((sum, session) => sum + (session.temp?.size ?? 0), 0);
  const history = sessions.reduce((sum, session) => sum + (session.history?.size ?? 0), 0);
  const dirs = sessions.filter(session => session.temp).length;
  const files = sessions.filter(session => session.history).length;

  const fg = (color: ThemeColor, text: string): string => theme?.fg(color, text) ?? text;
  const value = (bytes: number): string => fg('accent', formatBytes(bytes));
  const indent = width < 48 ? 11 : 14;
  const lines: string[] = [];

  const row = (label: string, text: string, detail?: string): void => {
    const heading = label === 'Storage' || label === 'Cleanup';
    const left = fg(heading ? 'text' : 'muted', label.padEnd(indent)) + text;
    const right = detail ? fg('dim', ' · ') + detail : '';

    if (detail && stripVTControlCharacters(left + right).length > width) {
      lines.push(left, ' '.repeat(indent) + detail);
    } else {
      lines.push(left + right);
    }
  };

  row('Storage', value(temp + history));
  row('Temp', value(temp), fg('muted', count(dirs, 'directory', 'directories')));
  row('History', value(history), fg('muted', count(files, 'file')));

  row(
    'Current',
    value(current?.temp?.size ?? 0) + fg('muted', ' temp'),
    value(current?.history?.size ?? 0) + fg('muted', ' history'),
  );

  lines.push('');

  if (!enabled) {
    row('Cleanup', fg('muted', 'off'));
    return lines.join('\n');
  }

  row('Cleanup', fg('success', 'on'));
  row('Scope', fg('muted', includeSessions ? 'temp + history' : 'temp only'));
  row('Max age', fg('accent', duration(age)));

  if (size === null) {
    row('Max size', fg('muted', 'unlimited'));
  } else {
    const ratio = total / size;
    const color = usageColor(ratio);
    const usage = value(total) + fg('dim', ' / ') + fg('text', formatBytes(size));

    row('Max size', usage, fg(color, `${Number((100 * ratio).toFixed(1))}%`));

    const length = Math.min(36, width - indent);

    if (theme && length >= 8) {
      const filled = Math.min(length, Math.round(ratio * length));

      lines.push(
        ' '.repeat(indent) + fg(color, '━'.repeat(filled)) + fg('dim', '─'.repeat(length - filled)),
      );
    }
  }

  row('Eligible', value(eligible), fg('muted', count(candidates.length, 'session')));

  return lines.join('\n');
};
