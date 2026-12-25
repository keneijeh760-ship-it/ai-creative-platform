-- Per-clip deterministic effects (punch-in transform, later color/captions metadata).
ALTER TABLE "clips" ADD COLUMN "effects" JSONB;
