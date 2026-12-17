import {randomUUID} from 'node:crypto';
import {mkdir, realpath, truncate, utimes, writeFile} from 'node:fs/promises';
import path from 'node:path';

export default async (profile: string, cwd: string): Promise<string> => {
  const agent = await realpath(profile);

  if (
    !path.basename(path.resolve(agent, '../..')).startsWith('pi-demo.') ||
    !agent.endsWith('/.pi/agent')
  ) {
    throw new Error('Use the pi-session-temp cleanup scene');
  }

  const directory = path.join(agent, 'temp');
  let current = '';
  const bucket = `--${cwd.replace(/^[/\\]/u, '').replaceAll(/[/\\:]/gu, '-')}--`;
  const sessions = path.join(agent, 'sessions', bucket);
  const cleanup = {enabled: true, includeSessions: true, maxSize: '512MB'};
  const settings = {'session-temp': {directory, cleanup}};
  await writeFile(path.join(agent, 'ext-config.json'), JSON.stringify(settings), {flag: 'wx'});
  await mkdir(sessions, {recursive: true});
  await mkdir(path.join(agent, 'session-temp'));

  for (const [index, mb] of [48, 96, 24, 72, 32, 16, 0, 0, 0, 0, 0, 0].entries()) {
    const date = new Date(Date.now() - (index * 3 + 1) * 86_400_000);
    const timestamp = date.toISOString();
    const id = randomUUID();
    const name = `${timestamp.replaceAll(/[:.]/gu, '-')}_${id}`;
    const file = path.join(sessions, `${name}.jsonl`);
    const header = {type: 'session', version: 3, id, timestamp, cwd};

    const entry = {
      type: 'custom',
      id: '00000001',
      parentId: null,
      timestamp,
      customType: 'demo',
      data: 'x'.repeat(256 * 1024),
    };

    await writeFile(file, `${JSON.stringify(header)}\n${JSON.stringify(entry)}\n`);
    await utimes(file, date, date);

    if (mb) {
      const temp = path.join(directory, name);
      const sample = path.join(temp, 'sample');
      await mkdir(temp, {recursive: true});
      await writeFile(sample, '');
      await truncate(sample, mb * 1024 ** 2);
      await writeFile(path.join(agent, 'session-temp', `${name}.used`), temp);
    }

    if (!index) {
      current = file;
    }
  }

  return current;
};
