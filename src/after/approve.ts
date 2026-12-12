// Run: npx tsx src/after/approve.ts T-1001 [T-1002 ...]
import { getClient } from './client';
import { workflowIdFor } from './shared';
import { approveSignal } from './workflows';

async function run() {
  const client = await getClient();
  for (const id of process.argv.slice(2)) {
    await client.workflow.getHandle(workflowIdFor(id)).signal(approveSignal, { by: 'support-lead' });
    console.log(`approved ${id}`);
  }
}
run().catch((err) => {
  console.error(err);
  process.exit(1);
});
