import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';

import type {ExtensionAPI} from '@earendil-works/pi-coding-agent';

import extension from '../app/index.ts';

import {setup, fixture} from './helpers.ts';

test('isolates session directories, appends the prompt once and restores the previous environment unless replaced', async t => {
  const storage = await setup(t);
  const root = path.dirname(storage.directory);
  const file = path.join(root, 'ext-config.json');
  const env: NodeJS.ProcessEnv = {...process.env, PI_CODING_AGENT_DIR: root};
  delete env['PI_SESSION_TEMP'];
  t.mock.property(process, 'env', env);
  const on = t.mock.fn();
  const registerCommand = t.mock.fn();
  const notify = t.mock.fn();
  extension({on, registerCommand} as unknown as ExtensionAPI);
  const command = registerCommand.mock.calls[0]?.arguments[1];

  const ctx = {
    sessionManager: {
      getSessionFile: (): string | undefined => undefined,
      getSessionId: (): string => storage.name,
    },
    ui: {notify},
  };

  const emit = (key: string, event: object = {}): Promise<void> =>
    on.mock.calls.find(c => c.arguments[0] === key)?.arguments[1](event, ctx);

  const prompt = {appendSystemPrompt: 'Base'};
  const before = 'before_agent_start';
  await command.handler('', ctx);
  await emit(before, {systemPromptOptions: prompt});
  assert.equal(prompt.appendSystemPrompt, 'Base');
  await emit('session_start');
  await emit(before, {systemPromptOptions: prompt});
  await emit(before, {systemPromptOptions: prompt});
  assert.equal(prompt.appendSystemPrompt.split('# Temp').length, 2);
  const forced = {forceSystemPrompt: 'forced', appendSystemPrompt: ''};
  await emit(before, {systemPromptOptions: forced});
  assert.equal(forced.appendSystemPrompt, '');
  await emit('session_shutdown');
  assert.equal(process.env['PI_SESSION_TEMP'], undefined);
  process.env['PI_SESSION_TEMP'] = 'previous';
  await writeFile(file, '{');
  await emit('session_start');
  assert.match(notify.mock.calls.at(-1)?.arguments[0], /Cannot read/u);
  await emit('session_shutdown');
  assert.equal(process.env['PI_SESSION_TEMP'], 'previous');

  await writeFile(
    file,
    JSON.stringify({
      'session-temp': {directory: storage.directory, cleanup: {enabled: true, maxAge: '1d'}},
    }),
  );

  ctx.sessionManager.getSessionFile = (): string => '/path/test.jsonl';
  await emit('session_start');
  assert.match(notify.mock.calls.at(-1)?.arguments[0], /old limits/u);
  assert.equal(process.env['PI_SESSION_TEMP'], path.join(storage.directory, 'test'));
  process.env['PI_SESSION_TEMP'] = 'external';
  await emit('session_shutdown');
  assert.equal(process.env['PI_SESSION_TEMP'], 'external');
  ctx.sessionManager.getSessionFile = (): undefined => undefined;

  for (const invalid of ['', '.', '..', '../bad']) {
    storage.name = invalid;
    await assert.rejects(emit('session_start'), /Invalid/u);
  }
});

test('waits for automatic cleanup before reporting and warns for unsafe paths', async t => {
  const storage = await setup(t);
  const root = path.dirname(storage.directory);
  t.mock.property(process, 'env', {...process.env, PI_CODING_AGENT_DIR: root});
  await fixture(storage, 1);
  await writeFile(path.join(storage.directory, 'orphan'), 'ok');
  const on = t.mock.fn();
  const registerCommand = t.mock.fn();
  const notify = t.mock.fn();
  extension({on, registerCommand} as unknown as ExtensionAPI);
  const start = on.mock.calls.find(c => c.arguments[0] === 'session_start')?.arguments[1];
  const command = registerCommand.mock.calls[0]?.arguments[1];

  const ctx = {
    mode: 'tui',
    ui: {notify, theme: {fg: (_: string, s: string): string => s}},
    sessionManager: {getSessionId: (): string => storage.name, getSessionFile: (): null => null},
  };

  const output = Object.create(process.stdout);
  Object.defineProperty(output, 'columns', {value: 80});
  t.mock.getter(process, 'stdout', () => output);

  for (const directory of [storage.directory, storage.sessions]) {
    await writeFile(
      path.join(root, 'ext-config.json'),
      JSON.stringify({
        'session-temp': {directory, cleanup: {enabled: true, temp: {maxSize: '1b'}}},
      }),
    );

    await start({}, ctx);
    await command.handler('', ctx);

    if (directory === storage.directory) {
      await command.handler('', {...ctx, mode: 'print'});
      await fixture(storage, 2);
      await start({}, ctx);
      await command.handler('', ctx);
    }
  }

  const messages = notify.mock.calls.map(c => c.arguments[0]);
  assert.match(messages[0], /temp file/u);
  assert.match(messages[1], /Storage/u);
  assert.match(messages[2], /Storage/u);
  assert.doesNotMatch(messages[3], /temp file/u);
  assert.match(messages[5], /Could not complete/u);
  assert.match(messages[6], /Cannot inspect/u);
});
