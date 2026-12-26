// The worker has no web address to ask. It is healthy when Temporal has seen this container ask for work recently.
const { hostname } = require('node:os');
const { Connection } = require('@temporalio/client');

const WORKFLOW_QUEUE = 1;
// A waiting worker asks again about once a minute.
const RECENT_MS = 3 * 60_000;

async function main() {
  const connection = await Connection.connect({ address: process.env.TEMPORAL_ADDRESS, connectTimeout: 4000 });
  const { pollers } = await connection.workflowService.describeTaskQueue({
    namespace: process.env.TEMPORAL_NAMESPACE ?? 'default',
    taskQueue: { name: process.env.TEMPORAL_CONTROL_TASK_QUEUE ?? 'control-plane' },
    taskQueueType: WORKFLOW_QUEUE,
  });
  // The SDK names a worker "<process id>@<host name>", and a container's host name is its own.
  const alive = (pollers ?? []).some(
    (poller) => poller.identity?.endsWith(`@${hostname()}`) && Date.now() - Number(poller.lastAccessTime?.seconds ?? 0) * 1000 < RECENT_MS,
  );
  if (!alive) throw new Error('This worker is not asking Temporal for work');
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error.message);
    process.exit(1);
  },
);
