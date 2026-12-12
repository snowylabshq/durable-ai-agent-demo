// The same faults against the Temporal version, plus repeated kill -9 of the worker.
// Needs a dev server: temporal server start-dev --port 7244 --ui-port 8244
// Run: npx tsx scripts/after-scenario.ts | tee runs/after.log
import fs from 'node:fs';
import path from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { DATA, kill9, log, resetFiles, runOnce, sleep, startProc, waitFor } from './lib';
import { setFaults } from '../src/shared/faults';
import { getClient } from '../src/after/client';
import { workflowIdFor } from '../src/after/shared';
import { statusQuery } from '../src/after/workflows';
import { SEED_TICKETS } from '../src/shared/types';

const WORKER = 'src/after/worker.ts';
const ENV = { CRM_LATENCY_MS: '1500' }; // same slow CRM as the before run
const WORKER_LOG = path.join(__dirname, '../runs/after-worker.log');

async function main() {
  resetFiles(['outbox.jsonl', 'faults.json', 'oncall.jsonl']);
  fs.rmSync(WORKER_LOG, { force: true });
  const client = await getClient();
  const step = async (id: string) =>
    client.workflow.getHandle(workflowIdFor(id)).query(statusQuery).then((s) => s.step).catch(() => 'unknown');
  const all = async (ids: string[], want: string[]) => (await Promise.all(ids.map(step))).every((s) => want.includes(s));

  log('FAULTS: the model hangs on its 1st call; returns fenced JSON on its 2nd classify call');
  setFaults({ llm_hang: 1, llm_bad_json: 1 });
  let worker: ChildProcess = startProc(WORKER, ENV, WORKER_LOG);
  await sleep(4000);
  log(await runOnce('src/after/start.ts', ['90 seconds', '10 minutes']));
  log('a duplicate webhook delivers the same 8 tickets again:');
  log(await runOnce('src/after/start.ts', ['90 seconds', '10 minutes']));

  let kills = 0;
  for (let i = 0; i < 5; i++) {
    await sleep(3000);
    await kill9(worker);
    kills++;
    log(`KILL -9 worker (#${kills}) mid-run`);
    await sleep(1000);
    worker = startProc(WORKER, ENV, WORKER_LOG);
  }
  const ids = SEED_TICKETS.map((t) => t.id);
  await waitFor(() => all(ids, ['awaiting_approval']), 180_000, 'all drafted');
  log('all 8 tickets drafted and waiting for approval');

  log('FAULT: the helpdesk API answers 429 to the next 3 sends');
  setFaults({ helpdesk_429: 3 });
  log(await runOnce('src/after/approve.ts', ['T-1001', 'T-1002', 'T-1003', 'T-1004', 'T-1005', 'T-1006', 'T-1007']));
  await sleep(1500);
  await kill9(worker);
  kills++;
  log(`KILL -9 worker (#${kills}) while replies are being sent`);
  await sleep(1000);
  worker = startProc(WORKER, ENV, WORKER_LOG);
  log('T-1008 is not approved (the support lead is out)');

  const oncall = () => (fs.existsSync(path.join(DATA, 'oncall.jsonl')) ? fs.readFileSync(path.join(DATA, 'oncall.jsonl'), 'utf8') : '');
  await waitFor(() => oncall().includes('T-1008'), 180_000, 'T-1008 approval reminder');
  log('reminder reached on-call; the lead approves T-1008');
  log(await runOnce('src/after/approve.ts', ['T-1008']));
  await waitFor(() => all(ids, ['done']), 180_000, 'all done');
  await sleep(1000);

  log('RESULT (what each workflow did vs what the customer received):');
  console.log(await runOnce('src/after/status.ts'));
  log(`worker killed with SIGKILL ${kills} times during the run`);
  log('worker log (activity retries; written straight to a file so SIGKILL loses nothing):');
  console.log(fs.readFileSync(WORKER_LOG, 'utf8').split('\n').filter((l) => /^(classifyTicket|sendReply|draftReply|worker\[)/.test(l)).join('\n'));
  log('on-call notifications:');
  console.log(fs.readFileSync(path.join(DATA, 'oncall.jsonl'), 'utf8').trim());

  log('attempts per activity, from the event history:');
  for (const id of ids) {
    const history = await client.workflow.getHandle(workflowIdFor(id)).fetchHistory();
    const names = new Map<string, string>();
    const attempts: string[] = [];
    for (const e of history.events ?? []) {
      if (e.activityTaskScheduledEventAttributes) names.set(String(e.eventId), e.activityTaskScheduledEventAttributes.activityType?.name ?? '?');
      if (e.activityTaskStartedEventAttributes) {
        const a = e.activityTaskStartedEventAttributes;
        attempts.push(`${names.get(String(a.scheduledEventId))}×${a.attempt}`);
      }
    }
    console.log(`${id}  ${attempts.join('  ')}`);
  }
  await kill9(worker);
  process.exit(0);
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
