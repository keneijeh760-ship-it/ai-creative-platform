CREATE TYPE "TrackRole" AS ENUM ('PRIMARY_VIDEO', 'BROLL', 'PRIMARY_AUDIO', 'MUSIC', 'SFX');

ALTER TABLE "tracks" ADD COLUMN "role" "TrackRole";

UPDATE "tracks"
SET "role" = CASE
  WHEN "kind" = 'VIDEO' THEN 'PRIMARY_VIDEO'::"TrackRole"
  ELSE 'PRIMARY_AUDIO'::"TrackRole"
END;

ALTER TABLE "tracks" ALTER COLUMN "role" SET NOT NULL;
CREATE INDEX "tracks_composition_id_role_idx" ON "tracks"("composition_id", "role");
