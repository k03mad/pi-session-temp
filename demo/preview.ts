import {homedir} from 'node:os';

import type {ExtensionAPI} from '@earendil-works/pi-coding-agent';

export default (pi: ExtensionAPI): void => {
  pi.on('session_start', async (_event, ctx) => {
    if (ctx.sessionManager.getSessionFile()) {
      ctx.ui.setEditorText('/temp');
      return;
    }

    const command = 'echo "$PI_SESSION_TEMP"';
    const {stdout, code} = await pi.exec('sh', ['-c', command]);
    const current = stdout.trim();

    if (code !== 0 || !current || current !== process.env['PI_SESSION_TEMP']) {
      throw new Error('The shell did not receive PI_SESSION_TEMP');
    }

    const {theme} = ctx.ui;

    const block = (label: string, value: string): string[] => [
      theme.fg('accent', theme.bold(label)),
      `$ ${command}`,
      theme.fg('success', value.replace(homedir(), '~')),
    ];

    // /new clears the transcript, so keep the first result for the comparison.
    process.env['PI_DEMO_FIRST_TEMP'] ??= current;
    const first = process.env['PI_DEMO_FIRST_TEMP'];
    const lines = block('Session 1', first);

    if (first === current) {
      ctx.ui.setEditorText('/new');
    } else {
      lines.push('', ...block('Session 2', current));
    }

    ctx.ui.setWidget('temp-preview', lines);
  });
};
