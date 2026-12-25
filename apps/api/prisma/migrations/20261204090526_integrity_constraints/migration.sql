-- Integrity rules that Prisma's schema language cannot express.

-- Exactly one owner (user XOR organisation).
ALTER TABLE "projects" ADD CONSTRAINT "projects_exactly_one_owner"
  CHECK ((("owner_user_id" IS NOT NULL)::int + ("owner_organization_id" IS NOT NULL)::int) = 1);
ALTER TABLE "billing_accounts" ADD CONSTRAINT "billing_accounts_exactly_one_owner"
  CHECK ((("owner_user_id" IS NOT NULL)::int + ("owner_organization_id" IS NOT NULL)::int) = 1);

-- Hard allowance limits: balances can never go negative (no overage).
ALTER TABLE "billing_accounts" ADD CONSTRAINT "billing_accounts_available_non_negative" CHECK ("available_credits" >= 0);
ALTER TABLE "billing_accounts" ADD CONSTRAINT "billing_accounts_reserved_non_negative" CHECK ("reserved_credits" >= 0);
ALTER TABLE "credit_ledger_entries" ADD CONSTRAINT "credit_ledger_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "credit_reservations" ADD CONSTRAINT "credit_reservations_amounts_consistent"
  CHECK ("amount" > 0 AND "settled_amount" >= 0 AND "released_amount" >= 0 AND "settled_amount" + "released_amount" <= "amount");

ALTER TABLE "generations" ADD CONSTRAINT "generations_variations_range" CHECK ("variations" BETWEEN 1 AND 4);
ALTER TABLE "generations" ADD CONSTRAINT "generations_progress_range" CHECK ("progress" BETWEEN 0 AND 100);
ALTER TABLE "users" ADD CONSTRAINT "users_email_lowercase" CHECK ("email" = lower("email"));

-- At most one approved creative direction (project canon) per project.
CREATE UNIQUE INDEX "creative_directions_one_approved_per_project"
  ON "creative_directions" ("project_id") WHERE "status" = 'APPROVED';

-- The credit ledger is append-only: corrections are new entries.
CREATE FUNCTION "forbid_append_only_mutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "credit_ledger_entries_append_only"
  BEFORE UPDATE OR DELETE ON "credit_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "forbid_append_only_mutation"();

-- Committed project operations are immutable (deletion remains possible for permanent project deletion flows).
CREATE TRIGGER "project_operations_immutable"
  BEFORE UPDATE ON "project_operations"
  FOR EACH ROW EXECUTE FUNCTION "forbid_append_only_mutation"();
