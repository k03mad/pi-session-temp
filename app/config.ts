import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';

export const defaultDirectory = path.join(homedir(), '.pi', 'temp');

const record = (value: unknown, keys?: string[]): Record<string, unknown> => {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (keys && Object.keys(value).some(key => !keys.includes(key)))
  ) {
    throw new TypeError('Invalid session-temp settings');
  }

  return value as Record<string, unknown>;
};

const limit = (value: unknown, units: Record<string, number>): number | null => {
  if (value === null) {
    return null;
  }

  const match = typeof value === 'string' && /^(\d+(?:\.\d+)?)\s*([a-z]+)$/iu.exec(value.trim());
  const amount = match && match[2] && Number(match[1]) * (units[match[2].toLowerCase()] ?? 0);

  if (!amount || !Number.isSafeInteger(amount) || amount < 1) {
    throw new TypeError('Invalid cleanup limit');
  }

  return amount;
};

export interface Limits {
  age: number | null;
  size: number | null;
}

const limits = (value: unknown, age: string, size: string): Limits | null => {
  if (value === null) {
    return null;
  }

  const {maxAge = age, maxSize = size} = record(value, ['maxAge', 'maxSize']);

  const parsed = {
    age: limit(maxAge, {h: 3_600_000, d: 86_400_000}),
    size: limit(maxSize, {b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4}),
  };

  return parsed.age === null && parsed.size === null ? null : parsed;
};

export interface Settings {
  directory: string;
  prompt: boolean;
  cleanup: {
    enabled: boolean;
    temp: Limits | null;
    sessions: Limits | null;
  };
}

const parse = (input: unknown, onLegacy?: () => void): Settings => {
  const {
    directory = defaultDirectory,
    prompt = true,
    cleanup = {},
  } = record(input, ['directory', 'prompt', 'cleanup']);

  const options = record(cleanup);

  const legacy = ['includeSessions', 'maxAge', 'maxSize'].some(key => Object.hasOwn(options, key));

  if (legacy) {
    onLegacy?.();
  }

  const {
    enabled = false,
    temp = {},
    sessions = null,
  } = record(legacy ? {} : options, ['enabled', 'temp', 'sessions']);

  if (
    typeof directory !== 'string' ||
    directory.includes('\u0000') ||
    typeof prompt !== 'boolean' ||
    typeof enabled !== 'boolean'
  ) {
    throw new TypeError('Invalid session-temp settings');
  }

  const root =
    directory === '~' || directory.startsWith('~/') || directory.startsWith(`~${path.sep}`)
      ? path.join(homedir(), directory.slice(2))
      : directory;

  if (!path.isAbsolute(root)) {
    throw new TypeError('Expected an absolute directory');
  }

  return {
    directory: path.resolve(root),
    prompt,
    cleanup: {
      enabled,
      temp: limits(temp, '7d', '50GB'),
      sessions: limits(sessions, '30d', '50GB'),
    },
  };
};

export const defaults = parse({});

export const readSettings = async (agent: string, onLegacy?: () => void): Promise<Settings> => {
  const raw = await readFile(path.join(agent, 'ext-config.json'), 'utf8');
  const {'session-temp': settings = {}} = record(JSON.parse(raw));
  return parse(settings, onLegacy);
};
