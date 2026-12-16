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

export interface Settings {
  directory: string;
  prompt: boolean;
  enabled: boolean;
  includeSessions: boolean;
  age: number | null;
  size: number | null;
}

const parse = (input: unknown): Settings => {
  const {
    directory = defaultDirectory,
    prompt = true,
    cleanup = {},
  } = record(input, ['directory', 'prompt', 'cleanup']);

  const {
    enabled = false,
    includeSessions = false,
    maxAge = '21d',
    maxSize = '16GB',
  } = record(cleanup, ['enabled', 'includeSessions', 'maxAge', 'maxSize']);

  if (
    typeof directory !== 'string' ||
    directory.includes('\u0000') ||
    typeof prompt !== 'boolean' ||
    typeof enabled !== 'boolean' ||
    typeof includeSessions !== 'boolean'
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
    enabled,
    includeSessions,
    age: limit(maxAge, {h: 3_600_000, d: 86_400_000}),
    size: limit(maxSize, {b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4}),
  };
};

export const defaults = parse({});

export const readSettings = async (agent: string): Promise<Settings> => {
  const raw = await readFile(path.join(agent, 'ext-config.json'), 'utf8');
  const {'session-temp': settings = {}} = record(JSON.parse(raw));
  return parse(settings);
};
