import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';

import {
  type ExtensionAPI,
  type ExtensionContext,
  getAgentDir,
} from '@earendil-works/pi-coding-agent';

const PROMPT = `# Temp

Store temp files in $PI_SESSION_TEMP/tasks/<task>/ unless instructed otherwise.
Use 1–3 snake_case words for <task>. Create the directory only when needed.
Pass absolute paths to read, write and edit, not environment variables.`;

const DEFAULTS = {directory: path.join(homedir(), '.pi', 'temp'), prompt: true};

interface Settings {
  directory: string;
  prompt: boolean;
}

const expandDirectory = (directory: string): string => {
  if (directory === '~') {
    return homedir();
  }

  if (directory.startsWith('~/') || directory.startsWith(`~${path.sep}`)) {
    return path.join(homedir(), directory.slice(2));
  }

  if (!path.isAbsolute(directory)) {
    throw new TypeError('Expected an absolute directory');
  }

  return directory;
};

const readSettings = async (ctx: ExtensionContext): Promise<Settings> => {
  try {
    const raw = await readFile(path.join(getAgentDir(), 'ext-config.json'), 'utf8');
    const config = JSON.parse(raw);

    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      throw new TypeError('Expected a JSON object');
    }

    const {'session-temp': settings = {}} = config;

    if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) {
      throw new TypeError('Expected an object');
    }

    const {directory = DEFAULTS.directory, prompt = DEFAULTS.prompt} = settings;

    if (
      typeof directory !== 'string' ||
      directory.includes('\u0000') ||
      typeof prompt !== 'boolean'
    ) {
      throw new TypeError('Invalid session-temp settings');
    }

    return {directory: expandDirectory(directory), prompt};
  } catch (err) {
    if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) {
      ctx.ui.notify('session-temp: Cannot read ext-config.json. Using defaults.', 'warning');
    }

    return DEFAULTS;
  }
};

export default function sessionTemp(pi: ExtensionAPI): void {
  let previous: string | undefined;
  let current: string | undefined;
  let prompt = false;

  const restore = (): void => {
    if (current !== undefined && process.env['PI_SESSION_TEMP'] === current) {
      if (previous === undefined) {
        delete process.env['PI_SESSION_TEMP'];
      } else {
        process.env['PI_SESSION_TEMP'] = previous;
      }
    }

    current = undefined;
    prompt = false;
  };

  pi.on('session_start', async (_event, ctx) => {
    restore();
    const {sessionManager} = ctx;
    const file = sessionManager.getSessionFile();
    const name = file ? path.basename(file, '.jsonl') : sessionManager.getSessionId();

    if (!name || name === '.' || name === '..' || path.basename(name) !== name) {
      throw new Error('Invalid Pi session name');
    }

    const {directory, prompt: enabled} = await readSettings(ctx);
    previous = process.env['PI_SESSION_TEMP'];
    current = path.join(directory, name);
    process.env['PI_SESSION_TEMP'] = current;
    prompt = enabled;
  });

  pi.on('before_agent_start', ({systemPromptOptions: options}) => {
    if (
      !prompt ||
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
