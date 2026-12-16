import path from 'node:path';

import {
  type ExtensionAPI,
  type ExtensionContext,
  getAgentDir,
} from '@earendil-works/pi-coding-agent';

import {isCode, type Release, watch} from './app/activity.ts';
import {cleanup, inspect} from './app/cleanup.ts';
import {defaults, readSettings} from './app/config.ts';
import {count, formatBytes, formatReport} from './app/format.ts';
import {sessionName, type Storage} from './app/storage.ts';

const PROMPT = `# Temp

Store temp files in $PI_SESSION_TEMP/tasks/<task>/ unless instructed otherwise.
Use 1–3 snake_case words for <task>. Create the directory only when needed.
Pass absolute paths to read, write and edit, not environment variables.`;

const runCleanup = async (
  storage: Storage,
  signal: AbortSignal,
  ctx: ExtensionContext,
): Promise<void> => {
  try {
    await cleanup(storage, signal, ({bytes, directories, files}) => {
      ctx.ui.notify(
        `session-temp: Removed ${count(directories, 'temp directory', 'temp directories')} and ${count(files, 'session file')}. Freed ${formatBytes(bytes)}.`,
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
  let release: Release | undefined;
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
    const close = release;
    release = undefined;

    try {
      await close?.();
    } catch {
      // A stale marker is ignored once its owner exits.
    }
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
      settings = await readSettings(agent);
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
      state: path.join(agent, 'session-temp'),
    };

    previous = process.env['PI_SESSION_TEMP'];
    current = path.join(settings.directory, name);
    process.env['PI_SESSION_TEMP'] = current;

    if (!sessionName.test(name)) {
      return;
    }

    try {
      release = await watch(storage.state, name, current, file);
    } catch {
      ctx.ui.notify('session-temp: Cannot track active sessions. Skipping cleanup.', 'warning');
      return;
    }

    controller = new AbortController();
    pending = runCleanup(storage, controller.signal, ctx);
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
