CREATE TYPE "AssetLocality" AS ENUM ('LOCAL_ONLY', 'INDEXED_CLOUD', 'CLOUD_MASTER');

ALTER TABLE "assets"
  ADD COLUMN "locality" "AssetLocality" NOT NULL DEFAULT 'CLOUD_MASTER',
  ADD COLUMN "file_name" TEXT,
  ADD COLUMN "duration_seconds" DOUBLE PRECISION,
  ADD COLUMN "codec" TEXT,
  ADD COLUMN "frame_rate" TEXT,
  ADD COLUMN "media_index_version" INTEGER,
  ADD COLUMN "media_index" JSONB,
  ADD COLUMN "index_artifact_key" TEXT,
  ALTER COLUMN "bucket" DROP NOT NULL,
  ALTER COLUMN "object_key" DROP NOT NULL;

ALTER TABLE "assets"
  ADD CONSTRAINT "assets_locality_storage_check"
  CHECK (
    ("locality" = 'LOCAL_ONLY' AND "bucket" IS NULL AND "object_key" IS NULL)
    OR
    ("locality" = 'INDEXED_CLOUD' AND "bucket" IS NOT NULL AND "object_key" IS NULL AND "index_artifact_key" IS NOT NULL)
    OR
    ("locality" = 'CLOUD_MASTER' AND "bucket" IS NOT NULL AND "object_key" IS NOT NULL)
  ),
  ADD CONSTRAINT "assets_local_source_check"
  CHECK (("source" = 'LOCAL_IMPORT') = ("locality" IN ('LOCAL_ONLY', 'INDEXED_CLOUD'))),
  ADD CONSTRAINT "assets_index_version_check"
  CHECK (
    ("media_index" IS NULL AND "media_index_version" IS NULL)
    OR
    ("media_index" IS NOT NULL AND "media_index_version" IS NOT NULL AND "media_index_version" > 0)
  );

CREATE INDEX "assets_project_id_locality_created_at_idx"
  ON "assets"("project_id", "locality", "created_at" DESC);
