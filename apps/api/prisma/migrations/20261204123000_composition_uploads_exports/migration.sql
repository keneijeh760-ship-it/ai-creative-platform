-- Creative Editor graph: composition/timeline, uploads, exports (graph_schema_version 2).

CREATE TYPE "TrackKind" AS ENUM ('VIDEO', 'AUDIO');
CREATE TYPE "UploadStatus" AS ENUM ('PENDING', 'COMPLETED', 'EXPIRED', 'ABORTED');
CREATE TYPE "ExportStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');
CREATE TYPE "InterchangeFormat" AS ENUM ('FCPXML', 'PREMIERE_XML', 'CAPCUT_JSON', 'STILLS_ZIP');

CREATE TABLE "compositions" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Main',
    "frame_rate_numerator" INTEGER NOT NULL DEFAULT 30,
    "frame_rate_denominator" INTEGER NOT NULL DEFAULT 1,
    "width" INTEGER NOT NULL DEFAULT 1920,
    "height" INTEGER NOT NULL DEFAULT 1080,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "compositions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "compositions_project_id_key" ON "compositions"("project_id");

CREATE TABLE "tracks" (
    "id" UUID NOT NULL,
    "composition_id" UUID NOT NULL,
    "kind" "TrackKind" NOT NULL,
    "name" TEXT NOT NULL,
    "sort_index" INTEGER NOT NULL,
    "muted" BOOLEAN NOT NULL DEFAULT false,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tracks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tracks_composition_id_sort_index_key" ON "tracks"("composition_id", "sort_index");
CREATE INDEX "tracks_composition_id_kind_idx" ON "tracks"("composition_id", "kind");

CREATE TABLE "clips" (
    "id" UUID NOT NULL,
    "track_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "sort_index" INTEGER NOT NULL,
    "start_numerator" INTEGER NOT NULL,
    "start_denominator" INTEGER NOT NULL,
    "duration_numerator" INTEGER NOT NULL,
    "duration_denominator" INTEGER NOT NULL,
    "in_point_numerator" INTEGER NOT NULL DEFAULT 0,
    "in_point_denominator" INTEGER NOT NULL DEFAULT 1,
    "out_point_numerator" INTEGER,
    "out_point_denominator" INTEGER,
    "label" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clips_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "clips_track_id_sort_index_key" ON "clips"("track_id", "sort_index");
CREATE INDEX "clips_asset_id_idx" ON "clips"("asset_id");

CREATE TABLE "upload_intents" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "billing_account_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "status" "UploadStatus" NOT NULL DEFAULT 'PENDING',
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "kind" "AssetKind" NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "bucket" TEXT NOT NULL,
    "object_key" TEXT NOT NULL,
    "asset_id" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "upload_intents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "upload_intents_object_key_key" ON "upload_intents"("object_key");
CREATE UNIQUE INDEX "upload_intents_asset_id_key" ON "upload_intents"("asset_id");
CREATE INDEX "upload_intents_project_id_status_created_at_idx" ON "upload_intents"("project_id", "status", "created_at" DESC);

CREATE TABLE "export_jobs" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "status" "ExportStatus" NOT NULL DEFAULT 'QUEUED',
    "format" "InterchangeFormat" NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "output_asset_id" UUID,
    "workflow_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "export_jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "export_jobs_workflow_id_key" ON "export_jobs"("workflow_id");
CREATE INDEX "export_jobs_project_id_created_at_idx" ON "export_jobs"("project_id", "created_at" DESC);

ALTER TABLE "compositions" ADD CONSTRAINT "compositions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_composition_id_fkey" FOREIGN KEY ("composition_id") REFERENCES "compositions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "clips" ADD CONSTRAINT "clips_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "tracks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "clips" ADD CONSTRAINT "clips_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "upload_intents" ADD CONSTRAINT "upload_intents_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "upload_intents" ADD CONSTRAINT "upload_intents_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_output_asset_id_fkey" FOREIGN KEY ("output_asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
