import asyncio
from typing import Protocol

import boto3
from botocore.config import Config

from ai_worker.config import Settings


class ObjectStorage(Protocol):
    async def put(self, bucket: str, key: str, data: bytes, content_type: str, sha256: str) -> None: ...


class S3Storage:
    """Writes generated media to S3-compatible storage. Keys are assigned by the control plane, so retries overwrite."""

    def __init__(self, settings: Settings):
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint,
            region_name=settings.s3_region,
            aws_access_key_id=settings.s3_access_key_id,
            aws_secret_access_key=settings.s3_secret_access_key,
            config=Config(
                s3={"addressing_style": "path" if settings.s3_force_path_style else "auto"}, retries={"max_attempts": 3}
            ),
        )

    async def put(self, bucket: str, key: str, data: bytes, content_type: str, sha256: str) -> None:
        await asyncio.to_thread(
            self._client.put_object,
            Bucket=bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
            Metadata={"sha256": sha256},
        )
