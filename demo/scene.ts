import stats from './stats.ts';

const normalize = (text: string, lines: string[]): string => {
  const suffix = lines.at(-2)?.includes('Session 1')
    ? '5e7f-7692-b99c-07afe21c1fed'
    : '81c2-7f10-a6dd-dc91be820449';

  return text.replace(/(?<=temp\/)[\da-f-]{36}/u, `019b76da-${suffix}`);
};

export default [
  {cols: 62, rows: 16, marker: 'Session 2', steps: [['/new', '\r']], normalize},
  {
    cols: 62,
    rows: 19,
    marker: 'Eligible',
    name: 'cleanup',
    steps: [['Freed 1.25 MB', '\r']],
    setup: async ({agent, cwd}: {agent: string; cwd: string}): Promise<string[]> => [
      '--session',
      await stats(agent, cwd),
    ],
    normalize: (text: string): string => text.replace(/256\.\d+ KB/u, '256.54 KB'),
  },
];
