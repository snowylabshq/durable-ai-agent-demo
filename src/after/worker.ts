// Run: npx tsx src/after/worker.ts   (kill it any time; start it again and every run carries on)
import path from 'node:path';
import { DefaultLogger, NativeConnection, Runtime, Worker } from '@temporalio/worker';
import * as activities from './activities';
import { TASK_QUEUE, TEMPORAL_ADDRESS } from './shared';

async function run() {
  Runtime.install({ logger: new DefaultLogger('WARN') });
  const connection = await NativeConnection.connect({ address: TEMPORAL_ADDRESS });
  const worker = await Worker.create({
    connection,
    namespace: 'default',
    taskQueue: TASK_QUEUE,
    workflowsPath: path.join(__dirname, 'workflows.ts'),
    activities,
  });
  console.log(`worker[${process.pid}] polling ${TASK_QUEUE} on ${TEMPORAL_ADDRESS}`);
  await worker.run();
}
run().catch((err) => {
  console.error(err);
  process.exit(1);
});
