import { spawnSync } from 'node:child_process';

const checks = [
  [process.execPath, ['--experimental-strip-types', 'tests/contract.test.ts']],
  [process.execPath, ['--import', 'tsx', 'tests/ui.test.tsx']]
];

for (const [command, args] of checks) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) {
    console.error(`Could not start ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}
