CREATE TABLE "member_reads" (
	"member_id" uuid NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_reads_member_id_target_type_target_id_pk" PRIMARY KEY("member_id","target_type","target_id"),
	CONSTRAINT "member_reads_type_chk" CHECK ("member_reads"."target_type" in ('thread','photo','event'))
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"failure_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "thread_subscriptions" (
	"member_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"state" text DEFAULT 'subscribed' NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "thread_subscriptions_member_id_thread_id_pk" PRIMARY KEY("member_id","thread_id"),
	CONSTRAINT "thread_subscriptions_state_chk" CHECK ("thread_subscriptions"."state" in ('subscribed','unsubscribed')),
	CONSTRAINT "thread_subscriptions_reason_chk" CHECK ("thread_subscriptions"."reason" in ('author','replied','mentioned','manual'))
);
--> statement-breakpoint
ALTER TABLE "email_queue" DROP CONSTRAINT "email_queue_status_chk";--> statement-breakpoint
ALTER TABLE "notification_prefs" DROP CONSTRAINT "notification_prefs_mode_chk";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_kind_chk";--> statement-breakpoint
ALTER TABLE "email_queue" ALTER COLUMN "subject" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "email_queue" ALTER COLUMN "body_html" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "email_queue" ALTER COLUMN "body_text" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_prefs" ALTER COLUMN "mode" SET DEFAULT 'participating';--> statement-breakpoint
ALTER TABLE "email_queue" ADD COLUMN "notification_id" uuid;--> statement-breakpoint
ALTER TABLE "email_queue" ADD COLUMN "headers" jsonb;--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD COLUMN "push_mode" text DEFAULT 'participating' NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD COLUMN "weekly_digest" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "photo_comment_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "event_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "dispatched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "pushed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "emailed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "summarized_at" timestamp with time zone;--> statement-breakpoint
-- Data: email modes become participating ("My Activity") / all / off, and the weekly digest becomes its own
-- checkbox. Nobody is moved to "all". Only the old default (weekly_digest) keeps the digest; members who had
-- picked another mode had opted out of it. Members without a prefs row get the column defaults (My Activity +
-- digest on).
UPDATE "notification_prefs" SET "weekly_digest" = ("mode" = 'weekly_digest'),
  "mode" = CASE WHEN "mode" = 'off' THEN 'off' ELSE 'participating' END;--> statement-breakpoint
-- Existing notifications were already delivered (or never will be): the notify cron must not push the history.
UPDATE "notifications" SET "dispatched_at" = now();--> statement-breakpoint
-- Thread subscriptions for everyone already involved: authors, repliers, then mentioned members.
INSERT INTO "thread_subscriptions" ("member_id", "thread_id", "reason")
  SELECT "author_id", "id", 'author' FROM "threads"
  ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "thread_subscriptions" ("member_id", "thread_id", "reason")
  SELECT DISTINCT "author_id", "thread_id", 'replied' FROM "posts" WHERE "is_opening" = false
  ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "thread_subscriptions" ("member_id", "thread_id", "reason")
  SELECT DISTINCT m."member_id", p."thread_id", 'mentioned' FROM "mentions" m JOIN "posts" p ON p."id" = m."post_id"
  ON CONFLICT DO NOTHING;--> statement-breakpoint
ALTER TABLE "member_reads" ADD CONSTRAINT "member_reads_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_subscriptions" ADD CONSTRAINT "thread_subscriptions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_subscriptions" ADD CONSTRAINT "thread_subscriptions_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "push_subscriptions_member_idx" ON "push_subscriptions" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "thread_subscriptions_thread_idx" ON "thread_subscriptions" USING btree ("thread_id");--> statement-breakpoint
ALTER TABLE "email_queue" ADD CONSTRAINT "email_queue_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_photo_comment_id_photo_comments_id_fk" FOREIGN KEY ("photo_comment_id") REFERENCES "public"."photo_comments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_queue_notification_idx" ON "email_queue" USING btree ("notification_id");--> statement-breakpoint
CREATE INDEX "notifications_undispatched_idx" ON "notifications" USING btree ("created_at") WHERE "notifications"."dispatched_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_fallback_idx" ON "notifications" USING btree ("pushed_at") WHERE "notifications"."emailed_at" is null and "notifications"."read_at" is null;--> statement-breakpoint
ALTER TABLE "email_queue" ADD CONSTRAINT "email_queue_body_chk" CHECK ("email_queue"."notification_id" is not null or ("email_queue"."subject" is not null and "email_queue"."body_html" is not null and "email_queue"."body_text" is not null));--> statement-breakpoint
ALTER TABLE "email_queue" ADD CONSTRAINT "email_queue_status_chk" CHECK ("email_queue"."status" in ('queued','sent','failed','skipped'));--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD CONSTRAINT "notification_prefs_push_mode_chk" CHECK ("notification_prefs"."push_mode" in ('participating','all','off'));--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD CONSTRAINT "notification_prefs_mode_chk" CHECK ("notification_prefs"."mode" in ('participating','all','off'));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_kind_chk" CHECK ("notifications"."kind" in ('mention','mention_all','reply','watched_reply','announcement','new_thread','photo_comment','photo_upload','event','event_cancelled'));