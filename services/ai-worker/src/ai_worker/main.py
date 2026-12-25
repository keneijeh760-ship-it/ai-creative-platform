import asyncio
import logging
import os
import signal

from temporalio.client import Client
from temporalio.worker import Worker

from ai_worker.activities import Activities
from ai_worker.config import Settings
from ai_worker.providers.registry import ProviderRegistry
from ai_worker.storage import S3Storage


async def run() -> None:
    settings = Settings()  # type: ignore[call-arg]
    logging.basicConfig(level=settings.log_level.upper(), format="%(asctime)s %(levelname)s %(name)s %(message)s")
    log = logging.getLogger("ai_worker")

    # Python's ssl module writes TLS session secrets to SSLKEYLOGFILE. A worker holding provider API keys must not,
    # and some Windows security software sets it to a pipe that crashes OpenSSL ("no OPENSSL_Applink").
    if os.environ.pop("SSLKEYLOGFILE", None) is not None:
        log.warning("Ignoring SSLKEYLOGFILE: TLS key logging is disabled in the AI worker")

    client = await Client.connect(settings.temporal_address, namespace=settings.temporal_namespace)
    activities = Activities(ProviderRegistry(settings), S3Storage(settings))
    worker = Worker(
        client,
        task_queue=settings.task_queue,
        activities=[activities.interpret_brief, activities.generate_image],
        max_concurrent_activities=settings.max_concurrent_activities,
    )

    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:
            signal.signal(sig, lambda *_: loop.call_soon_threadsafe(stop.set))

    log.info(
        "AI worker polling %s on %s (openai %s)",
        settings.task_queue,
        settings.temporal_address,
        "configured" if settings.openai_configured else "not configured",
    )
    async with worker:
        await stop.wait()
    log.info("AI worker stopped")


def main() -> None:
    asyncio.run(run())


if __name__ == "__main__":
    main()
