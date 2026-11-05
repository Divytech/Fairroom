import { spawnSync } from 'node:child_process';

const testFiles = [
  'lib/fairroom/sprint1-engine.test.ts',
  'lib/fairroom/sprint2-engine.test.ts',
  'lib/fairroom/sprint3-engine.test.ts',
  'lib/fairroom/sprint4-engine.test.ts',
  'lib/fairroom/sprint5-engine.test.ts',
  'src/__tests__/FairRoomDashboard.test.tsx',
];

const res = spawnSync('npx', ['--yes', 'tsx', '--test', ...testFiles], {
  stdio: 'inherit',
  shell: true,
});

process.exit(res.status ?? 0);
