"""Healthy when Temporal has seen this container ask for work recently. The worker has no web address to ask."""

import asyncio
import os
import socket
import sys
import time

from temporalio.api.enums.v1 import TaskQueueType
from temporalio.api.taskqueue.v1 import TaskQueue
from temporalio.api.workflowservice.v1 import DescribeTaskQueueRequest
from temporalio.client import Client

# A waiting worker asks again about once a minute.
RECENT_SECONDS = 180


async def main() -> int:
    namespace = os.environ.get("TEMPORAL_NAMESPACE", "default")
    client = await Client.connect(os.environ["TEMPORAL_ADDRESS"], namespace=namespace)
    queue = await client.workflow_service.describe_task_queue(
        DescribeTaskQueueRequest(
            namespace=namespace,
            task_queue=TaskQueue(name=os.environ.get("TEMPORAL_AI_TASK_QUEUE", "ai-python")),
            task_queue_type=TaskQueueType.TASK_QUEUE_TYPE_ACTIVITY,
        )
    )
    # The SDK names a worker "<process id>@<host name>", and a container's host name is its own.
    mine = f"@{socket.gethostname()}"
    oldest = time.time() - RECENT_SECONDS
    if any(poller.identity.endswith(mine) and poller.last_access_time.seconds > oldest for poller in queue.pollers):
        return 0
    print("This worker is not asking Temporal for work", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
