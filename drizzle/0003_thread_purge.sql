-- Officers can permanently delete a thread (src/server/discussion/write.ts deleteThread). Its post_revisions rows
-- must go with it, but that table is append-only. Rows may now be DELETEd only inside a transaction that has set
-- `app.purge_thread` to 'on' (set_config(..., true): transaction-local). UPDATE and TRUNCATE stay rejected.
CREATE OR REPLACE FUNCTION reject_revision_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.purge_thread', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER IF EXISTS post_revisions_append_only ON post_revisions;--> statement-breakpoint
CREATE TRIGGER post_revisions_append_only BEFORE UPDATE OR DELETE ON post_revisions
  FOR EACH ROW EXECUTE FUNCTION reject_revision_mutation();
