/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);

// When running under plain node (e.g. Cloud Run production `npm start` / `node server.ts`),
// self-bootstrap via `node --import tsx` to enable seamless TypeScript execution and full-stack serving.
if (!process.execArgv.some((a) => a.includes('tsx')) && !process.env.__TSX_BOOTSTRAPPED__) {
  process.env.__TSX_BOOTSTRAPPED__ = 'true';
  const child = spawn(process.execPath, ['--import', 'tsx', __filename], {
    stdio: 'inherit',
    env: process.env,
  });
  process.on('SIGTERM', () => {
    if (!child.killed) child.kill('SIGTERM');
  });
  process.on('SIGINT', () => {
    if (!child.killed) child.kill('SIGINT');
  });
  child.on('error', (err) => {
    console.error('[SyncTwo] Failed to bootstrap server process:', err);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    if (signal) {
      process.exit(1);
    }
    process.exit(code ?? 0);
  });
} else {
  const { startServer } = await import('./src/server/main-server.js');
  await startServer();
}
