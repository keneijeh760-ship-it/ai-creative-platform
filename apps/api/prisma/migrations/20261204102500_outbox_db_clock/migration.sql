-- Outbox availability is always set and compared using the database clock, never the API host's clock.
ALTER TABLE "outbox_events" ALTER COLUMN "available_at" SET DEFAULT now();
