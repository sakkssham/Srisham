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
  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
} else {
  await import('./src/server/main-server.js');
}
