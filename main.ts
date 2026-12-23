// MusTod Steady Basket — sandbox entrypoint (predicted-stocks-week-01).
// The race itself is traded live by node/bot.mjs on the entrant's own
// machine. Inside the make.fun sandbox there is no network and no secret,
// so this program has exactly one job: hand the bind receipt
// (PREDICTED.json, committed at the repo root) to the grader by copying it
// from the mounted repo into the output directory.

import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const repoDir = process.env.MAKEFUN_BOT_DIR ?? '/bot';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
try {
  copyFileSync(join(repoDir, 'PREDICTED.json'), join(outDir, 'PREDICTED.json'));
  console.log('PREDICTED.json copied to output');
} catch (err) {
  console.error(`bind receipt copy failed: ${(err as Error).message}`);
  process.exit(1);
}
