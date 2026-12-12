// What Temporal says each run did, next to what the customer actually received.
import { getClient } from './client';
import { workflowIdFor } from './shared';
import { statusQuery, type TicketState } from './workflows';
import { SEED_TICKETS } from '../shared/types';
import { readOutbox } from '../shared/mock-helpdesk';

async function run() {
  const client = await getClient();
  const sent = readOutbox();
  console.log('ticket  | workflow   | step              | category     | replies received');
  for (const t of SEED_TICKETS) {
    const handle = client.workflow.getHandle(workflowIdFor(t.id));
    const desc = await handle.describe().catch(() => undefined);
    let state: TicketState | undefined;
    if (desc?.status.name === 'COMPLETED') state = await handle.result();
    else if (desc) state = await handle.query(statusQuery).catch(() => undefined);
    const n = sent.filter((s) => s.ticketId === t.id).length;
    console.log(
      `${t.id.padEnd(7)} | ${(desc?.status.name ?? 'none').padEnd(10)} | ${(state?.step ?? '?').padEnd(17)} | ${(state?.classification?.category ?? '-').padEnd(12)} | ${n}`,
    );
  }
}
run().catch((err) => {
  console.error(err);
  process.exit(1);
});
