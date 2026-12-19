import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();

/* ------------------------------------------------------------------ */
/* Better Auth tables (default ids are text)                           */
/* ------------------------------------------------------------------ */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* ------------------------------------------------------------------ */
/* Members                                                             */
/* ------------------------------------------------------------------ */

export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    externalId: text("external_id").unique(),
    memberNumber: text("member_number"),
    nationalNumber: integer("national_number"),
    sourceStatus: text("source_status"),
    salutation: text("salutation"),
    firstName: text("first_name").notNull(),
    middleName: text("middle_name"),
    lastName: text("last_name").notNull(),
    preferredName: text("preferred_name"),
    joinedOn: date("joined_on", { mode: "string" }),
    graduatedOn: date("graduated_on", { mode: "string" }),
    birthdate: date("birthdate", { mode: "string" }),
    street: text("street"),
    city: text("city"),
    state: text("state"),
    postalCode: text("postal_code"),
    country: text("country"),
    phone: text("phone"),
    workPhone: text("work_phone"),
    mobile: text("mobile"),
    status: text("status").notNull().default("active"),
    role: text("role").notNull().default("member"),
    title: text("title"),
    bio: text("bio"),
    photoKey: text("photo_key"),
    photoUpdatedAt: ts("photo_updated_at"),
    facebookUrl: text("facebook_url"),
    instagramUrl: text("instagram_url"),
    xUrl: text("x_url"),
    youtubeUrl: text("youtube_url"),
    linkedinUrl: text("linkedin_url"),
    websiteUrl: text("website_url"),
    showOnMap: boolean("show_on_map").notNull().default(true),
    showEmail: boolean("show_email").notNull().default(true),
    showPhone: boolean("show_phone").notNull().default(false),
    showAddressText: boolean("show_address_text").notNull().default(true),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    geocodeStatus: text("geocode_status").notNull().default("pending"),
    geocodedAt: ts("geocoded_at"),
    addressHash: text("address_hash"),
    userId: text("user_id")
      .unique()
      .references(() => user.id, { onDelete: "set null" }),
    mapNoticeSeenAt: ts("map_notice_seen_at"),
    // Throttled "last visited" stamp (see src/server/last-seen.ts); never counts as a profile edit.
    lastSeenAt: ts("last_seen_at"),
    memberEditedAt: ts("member_edited_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    // Last editor; null = system import. The DB trigger set_updated_at() maintains updated_at.
    updatedBy: uuid("updated_by").references((): AnyPgColumn => members.id, { onDelete: "set null" }),
  },
  (t) => [
    check("members_status_chk", sql`${t.status} in ('active','inactive','deceased')`),
    check("members_role_chk", sql`${t.role} in ('member','officer','alumni')`),
    check("members_geocode_chk", sql`${t.geocodeStatus} in ('pending','ok','failed')`),
    check("members_bio_len_chk", sql`char_length(${t.bio}) <= 5000`),
    index("members_name_idx").on(t.lastName, t.firstName),
    index("members_last_seen_at_idx").on(t.lastSeenAt),
  ],
);

export const memberEmails = pgTable(
  "member_emails",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    email: text("email").notNull().unique(),
    kind: text("kind").notNull().default("personal"),
    isPrimary: boolean("is_primary").notNull().default(false),
  },
  (t) => [
    check("member_emails_kind_chk", sql`${t.kind} in ('personal','work','alternate','login')`),
    check("member_emails_lower_chk", sql`${t.email} = lower(${t.email})`),
    index("member_emails_member_idx").on(t.memberId),
  ],
);

export const accessRequests = pgTable(
  "access_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    name: text("name").notNull(),
    message: text("message"),
    status: text("status").notNull().default("pending"),
    linkedMemberId: uuid("linked_member_id").references(() => members.id),
    decidedBy: uuid("decided_by").references(() => members.id),
    decidedAt: ts("decided_at"),
    createdAt: createdAt(),
  },
  (t) => [
    check("access_requests_status_chk", sql`${t.status} in ('pending','approved','denied')`),
    index("access_requests_status_idx").on(t.status),
    index("access_requests_user_idx").on(t.userId),
    // at most one open request per user (parallel first-page requests race to create one)
    uniqueIndex("access_requests_one_pending").on(t.userId).where(sql`${t.status} = 'pending'`),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: ts("at").notNull().defaultNow(),
    actorId: uuid("actor_id"),
    via: text("via").notNull().default("web"),
    action: text("action").notNull(),
    tableName: text("table_name"),
    rowId: text("row_id"),
    oldValue: jsonb("old_value"),
    newValue: jsonb("new_value"),
  },
  (t) => [
    check("audit_log_via_chk", sql`${t.via} in ('web','system','import')`),
    index("audit_log_at_idx").on(t.at),
    index("audit_log_row_idx").on(t.tableName, t.rowId),
  ],
);

export const orgSettings = pgTable("org_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  updatedBy: uuid("updated_by"),
});

/* ------------------------------------------------------------------ */
/* Discussion                                                          */
/* ------------------------------------------------------------------ */

export const channels = pgTable(
  "channels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    visibility: text("visibility").notNull().default("all"),
    kind: text("kind").notNull().default("general"),
    membersCanPost: boolean("members_can_post").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    archived: boolean("archived").notNull().default(false),
  },
  (t) => [
    check("channels_visibility_chk", sql`${t.visibility} in ('all','officers')`),
    check("channels_kind_chk", sql`${t.kind} in ('general','board')`),
  ],
);

export const threads = pgTable(
  "threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    channelId: uuid("channel_id")
      .notNull()
      .references(() => channels.id),
    title: text("title").notNull(),
    type: text("type").notNull().default("discussion"),
    authorId: uuid("author_id")
      .notNull()
      .references(() => members.id),
    pinned: boolean("pinned").notNull().default(false),
    locked: boolean("locked").notNull().default(false),
    visibility: text("visibility").notNull().default("inherit"),
    isOfficial: boolean("is_official").notNull().default(false),
    hidden: boolean("hidden").notNull().default(false),
    hiddenBy: uuid("hidden_by").references(() => members.id),
    hiddenReason: text("hidden_reason"),
    createdAt: createdAt(),
    lastActivityAt: ts("last_activity_at").notNull().defaultNow(),
    replyCount: integer("reply_count").notNull().default(0),
    search: tsvector("search").generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(title, ''))`,
    ),
  },
  (t) => [
    check(
      "threads_type_chk",
      sql`${t.type} in ('discussion','announcement','meeting_notice','agenda','minutes','motion','vote','decision','bylaws','poll','event')`,
    ),
    check("threads_visibility_chk", sql`${t.visibility} in ('inherit','officers')`),
    index("threads_channel_activity_idx").on(t.channelId, t.lastActivityAt),
    index("threads_search_idx").using("gin", t.search),
  ],
);

export const threadRevisions = pgTable(
  "thread_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => threads.id),
    title: text("title").notNull(),
    editedAt: ts("edited_at").notNull().defaultNow(),
    editedBy: uuid("edited_by")
      .notNull()
      .references(() => members.id),
  },
  (t) => [index("thread_revisions_thread_idx").on(t.threadId)],
);

export const posts = pgTable(
  "posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => threads.id),
    authorId: uuid("author_id")
      .notNull()
      .references(() => members.id),
    parentPostId: uuid("parent_post_id"),
    isOpening: boolean("is_opening").notNull().default(false),
    body: text("body").notNull(),
    hidden: boolean("hidden").notNull().default(false),
    hiddenBy: uuid("hidden_by").references(() => members.id),
    hiddenReason: text("hidden_reason"),
    createdAt: createdAt(),
    editedAt: ts("edited_at"),
    search: tsvector("search").generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(body, ''))`,
    ),
  },
  (t) => [
    index("posts_thread_idx").on(t.threadId, t.createdAt),
    index("posts_search_idx").using("gin", t.search),
  ],
);

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id").references(() => threads.id),
    postId: uuid("post_id").references(() => posts.id),
    storagePath: text("storage_path").notNull().unique(),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => members.id),
    /** pending: slot issued, not yet on a post; attached: on a post; removed: soft-removed (object kept) */
    status: text("status").notNull().default("pending"),
    createdAt: createdAt(),
    removedAt: ts("removed_at"),
    removedBy: uuid("removed_by").references(() => members.id),
  },
  (t) => [
    check("attachments_status_chk", sql`${t.status} in ('pending','attached','removed')`),
    index("attachments_post_idx").on(t.postId),
    index("attachments_status_created_idx").on(t.status, t.createdAt),
  ],
);

export const postRevisions = pgTable(
  "post_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id),
    body: text("body").notNull(),
    editedAt: ts("edited_at").notNull().defaultNow(),
    editedBy: uuid("edited_by")
      .notNull()
      .references(() => members.id),
  },
  (t) => [index("post_revisions_post_idx").on(t.postId)],
);

export const reactions = pgTable(
  "reactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id),
    emoji: text("emoji").notNull(),
  },
  (t) => [unique("reactions_unique").on(t.postId, t.memberId, t.emoji)],
);

export const mentions = pgTable(
  "mentions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id),
  },
  (t) => [
    uniqueIndex("mentions_unique").on(t.postId, t.memberId),
    index("mentions_member_idx").on(t.memberId),
  ],
);

export const threadReads = pgTable(
  "thread_reads",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => threads.id),
    lastReadAt: ts("last_read_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.threadId] })],
);

/* ---------------- photo gallery ---------------- */

export const photos = pgTable(
  "photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    uploaderId: uuid("uploader_id")
      .notNull()
      .references(() => members.id),
    title: text("title").notNull().default(""),
    takenAt: ts("taken_at").notNull(),
    /** where taken_at came from: exif | filename | modified (file mtime) | manual (edited by hand) */
    takenAtSource: text("taken_at_source").notNull(),
    originalKey: text("original_key").notNull().unique(),
    originalFilename: text("original_filename").notNull(),
    originalMime: text("original_mime").notNull(),
    originalSize: integer("original_size").notNull(),
    displayKey: text("display_key").notNull().unique(),
    displayWidth: integer("display_width").notNull(),
    displayHeight: integer("display_height").notNull(),
    thumbKey: text("thumb_key").notNull().unique(),
    cameraMake: text("camera_make"),
    cameraModel: text("camera_model"),
    /** pending: slots issued, objects not confirmed (cleaned after 24h); active; removed (objects deleted) */
    status: text("status").notNull().default("pending"),
    removedBy: uuid("removed_by").references(() => members.id),
    removedAt: ts("removed_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("photos_status_chk", sql`${t.status} in ('pending','active','removed')`),
    check("photos_source_chk", sql`${t.takenAtSource} in ('exif','filename','modified','manual')`),
    index("photos_taken_at_idx").on(t.takenAt, t.id),
    index("photos_uploader_idx").on(t.uploaderId),
    index("photos_status_created_idx").on(t.status, t.createdAt),
  ],
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** lower-cased name: case-insensitive uniqueness */
    slug: text("slug").notNull().unique(),
    isPreset: boolean("is_preset").notNull().default(false),
    createdBy: uuid("created_by").references(() => members.id),
    createdAt: createdAt(),
  },
);

export const photoTags = pgTable(
  "photo_tags",
  {
    photoId: uuid("photo_id")
      .notNull()
      .references(() => photos.id),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id),
  },
  (t) => [primaryKey({ columns: [t.photoId, t.tagId] }), index("photo_tags_tag_idx").on(t.tagId)],
);

export const photoComments = pgTable(
  "photo_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    photoId: uuid("photo_id")
      .notNull()
      .references(() => photos.id),
    authorId: uuid("author_id")
      .notNull()
      .references(() => members.id),
    body: text("body").notNull(),
    hidden: boolean("hidden").notNull().default(false),
    hiddenBy: uuid("hidden_by").references(() => members.id),
    createdAt: createdAt(),
  },
  (t) => [index("photo_comments_photo_idx").on(t.photoId, t.createdAt)],
);

export const notificationPrefs = pgTable(
  "notification_prefs",
  {
    memberId: uuid("member_id")
      .primaryKey()
      .references(() => members.id),
    /** email notifications: participating ("My Activity") | all | off */
    mode: text("mode").notNull().default("participating"),
    /** push notifications on installed devices, same values as `mode` */
    pushMode: text("push_mode").notNull().default("participating"),
    /** "Send Weekly Digest email"; only members who have signed in at least once receive it */
    weeklyDigest: boolean("weekly_digest").notNull().default(true),
    lastDigestAt: ts("last_digest_at"),
  },
  (t) => [
    check("notification_prefs_mode_chk", sql`${t.mode} in ('participating','all','off')`),
    check("notification_prefs_push_mode_chk", sql`${t.pushMode} in ('participating','all','off')`),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id),
    kind: text("kind").notNull(),
    threadId: uuid("thread_id").references(() => threads.id),
    postId: uuid("post_id").references(() => posts.id),
    /** photo_comment / photo_upload notifications point at a gallery photo instead of a thread */
    photoId: uuid("photo_id").references(() => photos.id),
    photoCommentId: uuid("photo_comment_id").references(() => photoComments.id),
    eventId: uuid("event_id").references((): AnyPgColumn => events.id),
    actorId: uuid("actor_id").references(() => members.id),
    createdAt: createdAt(),
    readAt: ts("read_at"),
    /** first delivery handled by the notify cron (whatever the outcome) */
    dispatchedAt: ts("dispatched_at"),
    pushedAt: ts("pushed_at"),
    emailedAt: ts("emailed_at"),
    /** listed in a morning summary email */
    summarizedAt: ts("summarized_at"),
  },
  (t) => [
    check(
      "notifications_kind_chk",
      sql`${t.kind} in ('mention','mention_all','reply','watched_reply','announcement','new_thread','photo_comment','photo_upload','event','event_cancelled')`,
    ),
    index("notifications_member_idx").on(t.memberId, t.createdAt),
    index("notifications_undispatched_idx").on(t.createdAt).where(sql`${t.dispatchedAt} is null`),
    index("notifications_fallback_idx").on(t.pushedAt).where(sql`${t.emailedAt} is null and ${t.readAt} is null`),
  ],
);

export const threadSubscriptions = pgTable(
  "thread_subscriptions",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    state: text("state").notNull().default("subscribed"),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.memberId, t.threadId] }),
    check("thread_subscriptions_state_chk", sql`${t.state} in ('subscribed','unsubscribed')`),
    check("thread_subscriptions_reason_chk", sql`${t.reason} in ('author','replied','mentioned','manual')`),
    index("thread_subscriptions_thread_idx").on(t.threadId),
  ],
);

/** What a member has opened (threads, photos, events): marks matching notifications read. */
export const memberReads = pgTable(
  "member_reads",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    readAt: ts("read_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.memberId, t.targetType, t.targetId] }),
    check("member_reads_type_chk", sql`${t.targetType} in ('thread','photo','event')`),
  ],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastUsedAt: ts("last_used_at"),
    failureCount: integer("failure_count").notNull().default(0),
  },
  (t) => [index("push_subscriptions_member_idx").on(t.memberId)],
);

export const emailQueue = pgTable(
  "email_queue",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    toEmail: text("to_email").notNull(),
    /** empty for notification emails: rendered from `notification_id` when sent */
    subject: text("subject"),
    bodyHtml: text("body_html"),
    bodyText: text("body_text"),
    notificationId: uuid("notification_id").references(() => notifications.id, { onDelete: "cascade" }),
    /** extra SMTP headers, e.g. List-Unsubscribe */
    headers: jsonb("headers").$type<Record<string, string>>(),
    status: text("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    sendAfter: ts("send_after").notNull().defaultNow(),
    sentAt: ts("sent_at"),
    createdAt: createdAt(),
  },
  (t) => [
    check("email_queue_status_chk", sql`${t.status} in ('queued','sent','failed','skipped')`),
    check("email_queue_body_chk", sql`${t.notificationId} is not null or (${t.subject} is not null and ${t.bodyHtml} is not null and ${t.bodyText} is not null)`),
    index("email_queue_status_idx").on(t.status, t.sendAfter),
    index("email_queue_notification_idx").on(t.notificationId),
  ],
);

/** Fixed-window counters for sign-in email requests (src/server/signin-limit.ts). `key` is e.g. `email:<addr>` or `ip:<addr>`. */
export const signinRateLimits = pgTable("signin_rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: ts("window_start").notNull().defaultNow(),
});

export type MemberRow = typeof members.$inferSelect;
export type NewMemberRow = typeof members.$inferInsert;

/* ------------------------------------------------------------------ */
/* Calendar                                                            */
/* ------------------------------------------------------------------ */

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Stable iCalendar UID: `<uuid>@greek`. */
    uid: text("uid").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    startsAt: ts("starts_at").notNull(),
    /** All-day events: start = local midnight of the first day, end = local midnight of the last day (inclusive). */
    endsAt: ts("ends_at").notNull(),
    allDay: boolean("all_day").notNull().default(false),
    locationText: text("location_text"),
    url: text("url"),
    visibility: text("visibility").notNull().default("all"),
    sequence: integer("sequence").notNull().default(0),
    cancelledAt: ts("cancelled_at"),
    cancelledBy: uuid("cancelled_by").references(() => members.id),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => members.id),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => members.id),
  },
  (t) => [
    check("events_visibility_chk", sql`${t.visibility} in ('all','officers')`),
    check("events_range_chk", sql`${t.endsAt} >= ${t.startsAt}`),
    index("events_starts_at_idx").on(t.startsAt),
    index("events_ends_at_idx").on(t.endsAt),
  ],
);

export const calendarFeedTokens = pgTable("calendar_feed_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  memberId: uuid("member_id")
    .notNull()
    .unique()
    .references(() => members.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  createdAt: createdAt(),
  lastUsedAt: ts("last_used_at"),
});

export type EventRow = typeof events.$inferSelect;
