-- Linked A/V pairs enable J-cuts and L-cuts without duplicating media masters.
ALTER TABLE "clips" ADD COLUMN "linked_clip_id" UUID;

ALTER TABLE "clips"
  ADD CONSTRAINT "clips_linked_clip_id_fkey"
  FOREIGN KEY ("linked_clip_id") REFERENCES "clips"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "clips_linked_clip_id_idx" ON "clips"("linked_clip_id");
