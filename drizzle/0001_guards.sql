-- Database-level rules the schema file cannot express: append-only tables, the last-officer guard and the
-- updated_at trigger.

-- Append-only guards (audit_log, post_revisions)
CREATE OR REPLACE FUNCTION reject_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();--> statement-breakpoint
CREATE TRIGGER post_revisions_append_only BEFORE UPDATE OR DELETE ON post_revisions
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();--> statement-breakpoint
CREATE TRIGGER post_revisions_no_truncate BEFORE TRUNCATE ON post_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();--> statement-breakpoint

-- The last active officer cannot be demoted, deactivated or deleted. Removals of active officers are serialized:
-- without the lock, two transactions that each remove one of the last two officers both see the other as still
-- active (READ COMMITTED) and both commit, leaving no officer. The lock is held to commit, and the EXISTS check runs
-- with a fresh snapshot after it is granted, so the second one sees the first.
CREATE OR REPLACE FUNCTION guard_last_officer() RETURNS trigger AS $$
BEGIN
  IF OLD.role = 'officer' AND OLD.status = 'active'
     AND (TG_OP = 'DELETE' OR NEW.role <> 'officer' OR NEW.status <> 'active') THEN
    PERFORM pg_advisory_xact_lock(hashtext('guard_last_officer'));
    IF NOT EXISTS (
      SELECT 1 FROM members WHERE role = 'officer' AND status = 'active' AND id <> OLD.id
    ) THEN
      RAISE EXCEPTION 'LAST_OFFICER: cannot demote, deactivate or delete the last active officer'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER members_last_officer BEFORE UPDATE OR DELETE ON members
  FOR EACH ROW EXECUTE FUNCTION guard_last_officer();--> statement-breakpoint

-- Generic, reusable: stamp updated_at on every UPDATE so the app cannot forget (or spoof) it.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- members: skip system bookkeeping (map notice dismissal, geocoder output, last_seen_at). The trigger fires unless
-- the ONLY columns that changed are in that list. A no-op UPDATE (e.g. an officer "touching" the row after an email
-- change) still counts as an edit, and an explicit updated_at/updated_by change always does.
CREATE TRIGGER members_set_updated_at BEFORE UPDATE ON members
  FOR EACH ROW
  WHEN (
    to_jsonb(OLD) = to_jsonb(NEW)
    OR (to_jsonb(OLD) - ARRAY['map_notice_seen_at','lat','lng','geocode_status','geocoded_at','address_hash','last_seen_at'])
       IS DISTINCT FROM
       (to_jsonb(NEW) - ARRAY['map_notice_seen_at','lat','lng','geocode_status','geocoded_at','address_hash','last_seen_at'])
  )
  EXECUTE FUNCTION set_updated_at();
