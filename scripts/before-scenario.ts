// Reproduces the failure modes of the "before" version, with real process kills and injected faults.
// Run: npx tsx scripts/before-scenario.ts | tee runs/before.log
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { DATA, kill9, log, resetFiles, runOnce, sleep, startProc, waitFor } from './lib';
import { setFaults } from '../src/shared/faults';

const CRON = 'src/before/cron.ts';

async function main() {
  resetFiles(['before.db', 'before.db-wal', 'before.db-shm', 'outbox.jsonl', 'faults.json', 'oncall.jsonl']);
  log(await runOnce('src/before/seed.ts', ['T-1001', 'T-1002', 'T-1003', 'T-1004', 'T-1005']));
  const db = new DatabaseSync(path.join(DATA, 'before.db'));
  db.exec('PRAGMA busy_timeout = 5000');
  const status = (id: string) => (db.prepare('SELECT status FROM tickets WHERE id = ?').get(id) as { status: string }).status;

  log('FAULTS: the model hangs on its 1st call (no answer, ever); returns fenced JSON on its 2nd classify call');
  setFaults({ llm_hang: 1, llm_bad_json: 1 });

  let cron = startProc(CRON);
  await waitFor(() => status('T-1002') === 'awaiting_approval', 30_000, 'T-1002 drafted');
  log('KILL -9 the cron process (a deploy, an OOM kill, a node restart)');
  await kill9(cron);
  log('state at the moment of the kill:');
  console.log(await runOnce('src/before/status.ts'));
  await sleep(1000);
  log('restart the cron process; three new tickets arrive');
  cron = startProc(CRON);
  log(await runOnce('src/before/seed.ts', ['--add', 'T-1006', 'T-1007', 'T-1008']));
  await waitFor(() => status('T-1008') === 'awaiting_approval', 30_000, 'T-1008 drafted');

  log('FAULT: the helpdesk API answers 429 to the next send');
  setFaults({ helpdesk_429: 1 });
  log(await runOnce('src/before/approve.ts', ['T-1002', 'T-1006']));
  await waitFor(() => status('T-1006') === 'done', 30_000, 'T-1006 done');
  await kill9(cron);

  log('restart the cron process on a slow CRM day (lookup takes 1.5s, the tick is 1s)');
  cron = startProc(CRON, { CRM_LATENCY_MS: '1500' });
  await sleep(1500);
  log(await runOnce('src/before/approve.ts', ['T-1007']));
  await waitFor(() => status('T-1007') === 'done', 30_000, 'T-1007 done');
  await sleep(3000);
  log('T-1008 is never approved (the support lead is out)');

  log('wait 60s: does anything notice the stuck tickets?');
  await sleep(60_000);
  await kill9(cron);
  log('RESULT (status in the DB vs what the customer received):');
  console.log(await runOnce('src/before/status.ts'));
  log(`on-call notifications: none (the before version has no alerting)`);
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
