// Starts one workflow per ticket. In production the helpdesk webhook does this.
// Run: npx tsx src/after/start.ts [remindAfter] [expireAfter]
import { WorkflowExecutionAlreadyStartedError } from '@temporalio/client';
import type { Duration } from '@temporalio/common';
import { getClient } from './client';
import { TASK_QUEUE, workflowIdFor } from './shared';
import { supportTicketWorkflow } from './workflows';
import { SEED_TICKETS } from '../shared/types';

async function run() {
  const client = await getClient();
  const [remindAfter = '20 seconds', expireAfter = '2 minutes'] = process.argv.slice(2) as Duration[];
  for (const ticket of SEED_TICKETS) {
    try {
      await client.workflow.start(supportTicketWorkflow, {
        taskQueue: TASK_QUEUE,
        workflowId: workflowIdFor(ticket.id), // one run per ticket: a duplicate webhook can't start a second one
        args: [{ ticket, remindAfter, expireAfter }],
      });
      console.log(`started ${workflowIdFor(ticket.id)}`);
    } catch (err) {
      if (err instanceof WorkflowExecutionAlreadyStartedError) console.log(`${workflowIdFor(ticket.id)} already running, not started twice`);
      else throw err;
    }
  }
}
run().catch((err) => {
  console.error(err);
  process.exit(1);
});
