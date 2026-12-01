-- Ledger invariants enforced by the database itself (defence in depth — the app checks too).
-- See docs/system-design.md §5 and adr/0004-double-entry-ledger.md.

-- 1. Every ledger transaction must have >= 2 entries summing to zero.
--    DEFERRABLE INITIALLY DEFERRED: checked at COMMIT, after all entries are inserted.
CREATE FUNCTION check_ledger_transaction_balanced() RETURNS trigger AS $$
DECLARE
  total bigint;
  entry_count int;
BEGIN
  SELECT COALESCE(SUM(amount), 0), COUNT(*) INTO total, entry_count
  FROM ledger_entries
  WHERE transaction_id = NEW.transaction_id;

  IF total <> 0 OR entry_count < 2 THEN
    RAISE EXCEPTION 'ledger transaction % is unbalanced (sum=%, entries=%)',
      NEW.transaction_id, total, entry_count
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER ledger_entries_balanced
  AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_ledger_transaction_balanced();
--> statement-breakpoint

-- 2. The ledger is append-only: corrections are new (reversing) transactions.
CREATE FUNCTION forbid_ledger_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();
--> statement-breakpoint
CREATE TRIGGER ledger_transactions_append_only
  BEFORE UPDATE OR DELETE ON ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();
--> statement-breakpoint

-- 3. System account representing money entering the bank from outside (simulated deposits).
--    It is the only account allowed to go negative.
INSERT INTO accounts (number, type, currency, status, system_code)
VALUES ('0000000001', 'system', 'USD', 'active', 'external-funding')
ON CONFLICT (system_code) DO NOTHING;
