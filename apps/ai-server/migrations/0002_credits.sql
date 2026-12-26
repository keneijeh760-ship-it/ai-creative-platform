-- Extra AI that is bought once. It has no end date and is used only when the allowance of the plan is full.
ALTER TABLE checkouts ADD COLUMN credit_nano INTEGER;
ALTER TABLE payments ADD COLUMN credit_nano INTEGER NOT NULL DEFAULT 0;
