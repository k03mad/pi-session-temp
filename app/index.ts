import path from 'node:path';

import {
  type ExtensionAPI,
  type ExtensionContext,
  getAgentDir,
} from '@earendil-works/pi-coding-agent';

import {cleanup, inspect} from './lib/cleanup.ts';
import {defaults, readSettings} from './lib/config.ts';
import {count, formatBytes, formatReport} from './lib/format.ts';
import {isCode, sessionName, type Storage} from './lib/storage.ts';

const PROMPT = `# Temp

Store temp files in $PI_SESSION_TEMP/tasks/<task>/ unless instructed otherwise.
Use 1–3 snake_case words for <task>. Create the directory only when needed.
Use absolute paths in tool calls and chat, not environment variables. Shorten home to ~ in chat.`;

const runCleanup = async (
  storage: Storage,
  signal: AbortSignal,
  ctx: ExtensionContext,
): Promise<void> => {
  try {
    await cleanup(storage, signal, ({bytes, directories, tempFiles, files}, trigger) => {
      const extra = tempFiles ? `, ${count(tempFiles, 'temp file')}` : '';

      ctx.ui.notify(
        `[trigger:${trigger}] session-temp: Removed ${count(directories, 'temp directory', 'temp directories')}${extra} and ${count(files, 'session file')}. Freed ${formatBytes(bytes)}.`,
        'info',
      );
    });
  } catch {
    if (!signal.aborted) {
      ctx.ui.notify(
        'session-temp: Could not complete cleanup. Check storage paths and permissions.',
        'warning',
      );
    }
  }
};

export default function sessionTemp(pi: ExtensionAPI): void {
  let previous: string | undefined;
  let current: string | undefined;
  let storage: Storage | undefined;
  let controller: AbortController | undefined;
  let pending: Promise<void> | undefined;

  const restore = async (): Promise<void> => {
    controller?.abort();

    if (current !== undefined && process.env['PI_SESSION_TEMP'] === current) {
      if (previous === undefined) {
        delete process.env['PI_SESSION_TEMP'];
      } else {
        process.env['PI_SESSION_TEMP'] = previous;
      }
    }

    current = undefined;
    storage = undefined;
    await pending;
    pending = undefined;
    controller = undefined;
  };

  pi.on('session_start', async (_event, ctx) => {
    await restore();
    const {sessionManager} = ctx;
    const file = sessionManager.getSessionFile();
    const name = file ? path.basename(file, '.jsonl') : sessionManager.getSessionId();

    if (!name || name === '.' || name === '..' || path.basename(name) !== name) {
      throw new Error('Invalid Pi session name');
    }

    const agent = path.resolve(getAgentDir());
    let settings = defaults;

    try {
      settings = await readSettings(agent, () => {
        ctx.ui.notify(
          'session-temp: Cleanup disabled. Replace old limits in ext-config.json with cleanup.temp and cleanup.sessions.',
          'warning',
        );
      });
    } catch (err) {
      if (!isCode(err, 'ENOENT')) {
        ctx.ui.notify(
          'session-temp: Cannot read ext-config.json. Using defaults with cleanup off.',
          'warning',
        );
      }
    }

    storage = {
      ...settings,
      name,
      sessions: path.join(agent, 'sessions'),
    };

    previous = process.env['PI_SESSION_TEMP'];
    current = path.join(settings.directory, name);
    process.env['PI_SESSION_TEMP'] = current;

    if (storage.cleanup.enabled && sessionName.test(name)) {
      controller = new AbortController();
      pending = runCleanup(storage, controller.signal, ctx);
    }
  });

  pi.registerCommand('temp', {
    description: 'Show temp and session storage, cleanup limits and eligible space',
    handler: async (_args, ctx) => {
      await pending;

      if (!storage) {
        return;
      }

      try {
        const report = await inspect(storage);
        const theme = ctx.mode === 'tui' ? ctx.ui.theme : undefined;
        const width = theme && process.stdout.columns ? process.stdout.columns - 2 : undefined;
        ctx.ui.notify(formatReport(storage, report, theme, width), 'info');
      } catch {
        ctx.ui.notify(
          'session-temp: Cannot inspect storage. Check paths and permissions.',
          'warning',
        );
      }
    },
  });

  pi.on('before_agent_start', ({systemPromptOptions: options}) => {
    if (
      !storage?.prompt ||
      process.env['PI_SESSION_TEMP'] !== current ||
      options.forceSystemPrompt !== undefined ||
      options.appendSystemPrompt.includes(PROMPT)
    ) {
      return;
    }

    options.appendSystemPrompt = [options.appendSystemPrompt, PROMPT].filter(Boolean).join('\n\n');
  });

  pi.on('session_shutdown', restore);
}
