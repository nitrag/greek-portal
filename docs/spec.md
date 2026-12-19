# Greek: Product and Data Spec (example, draft v1)

This is an example of the product requirements Greek grew from: a private, login-only web app for a member organization such as an alumni association or a single chapter (for example, a US 501(c)(7) social club). It moves discussion and decisions out of email into one place that all members can see, and it helps the officers run the board.

Treat it as a worked example, not a promise: only part of it is built (see the README for what ships today), and your organization's rules will differ.

Legal items (bylaws, state filings, tax-exempt status rules) are illustrative and should be confirmed with an attorney or CPA for your jurisdiction.

---

## 1. Settled decisions

- **A single organization**, about 700 members, loaded from a CSV (with home addresses).
- **Everyone is a member.** No dues, no "good standing" logic yet.
- **Two roles only:** `member` and `officer`. Officers are admins. Officer titles (President, Vice President, Secretary, Treasurer, Member Relations) are a **free-text field**, not a permission.
- **Access:** no public pages except the login screen. Login is emailed magic link. Every account needs approval, and an email already in the member database is auto-approved.
- **Platform:** web only, mobile-friendly PWA. No native app.
- **Map:** MapLibre pins from home address. Opt-in by default (visible unless the member opts out), exact location, behind the login wall.
- **Email:** SMTP.
- **Board business lives in the discussion board.** It is visible to all members unless marked officers-only. The board has an officers-only section too.
- **Polls:** officer-created, answered by members, advisory.
- **Votes:** formal and binding. Eligible voters are **officers by default**, and a vote can be set to all members. Ballots are open by default and can be private.
- **Events:** any member can create one, and everyone can RSVP.
- **Board bylaws don't exist yet.** Quorum, notice and similar rules are configurable settings. Electronic meetings, notice and voting are assumed to be allowed.
- **MCP:** read-only. One "recent discussion activity" summary tool, authenticated per user.

**Out of scope for now:** payments and ticketing, calendar sync, check-in, networking and career, heritage and community, gamification, certified extracts, e-signature flows, document hashing, a public site, a native app, good-standing rules.

---

## 2. Roles and permissions

| Capability | Member | Officer |
|---|---|---|
| Read discussion, directory, map, events, fundraising, decision log, documents (non-officer-only) | yes | yes |
| Read officer-only channels, threads and documents | no | yes |
| Start threads, reply, react, attach files | yes | yes |
| Respond to polls | yes | yes |
| Create events, edit or cancel **own** events, RSVP | yes | yes |
| Edit own profile, privacy and map opt-out | yes | yes |
| Create polls | no | yes |
| Create formal votes, and vote in them when eligible (default: officers) | no | yes |
| Run meetings, record attendance, post agendas and minutes | no | yes |
| Edit any profile, CSV import, approve accounts, set roles and titles | no | yes |
| Manage fundraising campaigns, record gifts and pledges | no | yes |
| Upload and version documents, manage the compliance calendar | no | yes |
| Edit org settings | no | yes |
| Moderate (hide, lock, remove) and edit or cancel any event | no | yes |
| View the system audit log | no | yes |

Guardrails:
- The last remaining officer cannot be demoted, deactivated or deleted.
- Members cannot change their own `role`, `title`, `status` or `user_id`, even though they can edit their own profile.

---

## 3. Accounts and approval flow

1. A person signs in with Google or a magic link. Only a **verified** email counts (Google's `email_verified`, or a clicked magic link).
2. The server looks up the email (case-insensitive) in `member_emails`.
   - **Match, and the member record's status is `active`:** link `members.user_id` to the account and approve automatically.
   - **No match:** create an `access_request` (pending). The person sees a "waiting for approval" screen. Officers see a queue and can approve (optionally linking the request to an existing member record, or creating a new one) or deny.
   - **Match, but status is `deceased` or `inactive`:** treat as not approved and send to the pending queue for an officer to review.
3. Members can have **several emails**, and a login email may differ from the one in the CSV. The "link to an existing record" step in the approval queue handles this.
4. Disabling a member record (status change) immediately revokes login and any API token.
5. First login shows a one-time notice: "You appear on the member map. Change this in your profile."

---

## 4. Modules

### v1
1. **Auth and approvals** (section 3).
2. **Member database:** CSV import with a dry-run preview, duplicate detection, geocoding and a list of failed addresses. Profile editing with `updated_at` and `updated_by`.
3. **Discussion:** channels, threads and replies, pinned and announcement posts, @mentions, reactions, attachments, search, unread tracking. Includes the **Board** section and an **Officers** (officers-only) channel.
4. **Polls:** officer-created, single or multiple choice, open or anonymous, optional close date.
5. **Formal votes and decision log.** A poll can be **promoted to a vote**.
6. **Notifications:** in-app, web push, and a digest email through SMTP. Per-user preferences.
7. **Fundraising:** campaigns with a goal, deadline and progress thermometer. Officers record pledges and gifts.
8. **Directory and map.**
9. **Events and RSVP.**

### v1.5
10. **Meetings:** notice, agenda, attendance, quorum check, minutes (draft, then approved and locked), action items.
11. **Document vault:** versioned files, categories, renewal dates.
12. **Officer titles** and the org settings screen.
13. **Compliance calendar.**
14. **Moderation tools** and the officer audit-log viewer.
15. **MCP server** (read-only recent-activity summary).

---

## 5. Board record in the discussion board

Board business is stored as **typed threads** in the Board channel. The type controls the layout.

| Thread type | Purpose |
|---|---|
| `meeting_notice` | Announces a meeting. Links to the meeting record and logs delivery. |
| `agenda` | Agenda for a meeting. |
| `minutes` | Minutes as in-app text, an uploaded file, or both. Status is `draft` then `approved`. |
| `motion` / `vote` | A formal vote, linked to a ballot. |
| `decision` | A recorded outcome, created automatically when a vote closes (or manually for decisions made at a meeting). |
| `bylaws` | Bylaws text or version notices. |
| `announcement`, `discussion`, `poll`, `event` | Ordinary types. |

Rules that make a thread a trustworthy record:
1. **Official content is officer-authored.** Members comment below it but cannot alter it.
2. **No silent edits.** Every edit stores a revision, visible as "edited, view changes".
3. **No deletes.** Moderation can hide a post from view. It is never destroyed, and hidden items stay in the audit log.
4. **Approved minutes lock.** Corrections are added as dated amendments.
5. **Decisions can only be superseded, not edited or deleted.**
6. **Visibility** defaults to all members. Any item can be flagged officers-only.
7. **Cross-links:** a decision links to its vote, meeting and thread.

The **system audit log** is separate and officers-only. It records profile edits, role changes, approvals, imports, gift entries and moderation actions. Some of that data is personal, so it should not be posted in member-visible threads. Where an event matters to everyone (a new officer, a bylaws change), a short notice is **auto-posted** to the Board channel.

---

## 6. Data model (Postgres)

Conventions: UUID primary keys. `created_at`, `updated_at` and `updated_by` on editable tables. Money in integer cents. Times in `timestamptz`. All emails stored lowercase.

### People and access
- **`members`**: first_name, last_name, preferred_name, joined_on / class year, `status` (`active` | `inactive` | `deceased`), `role` (`member` | `officer`), `title` (free text, nullable), phone, home address (street, city, state, postal_code, country), `lat`, `lng`, `geocode_status` (`ok` | `failed` | `pending`), `show_on_map` (default true), per-field privacy flags (`show_email`, `show_phone`, `show_address_text`), `user_id` (nullable, unique, linked at first approved login).
- **`member_emails`**: member_id, email (unique), is_primary.
- **`access_requests`**: user_id, email, name, message, `status` (`pending` | `approved` | `denied`), linked_member_id, decided_by, decided_at.
- **`api_tokens`**: member_id, name, token_hash, scopes (`['read']`), created_at, last_used_at, revoked_at.
- **`audit_log`** (append-only): at, actor_id, via (`web` | `mcp` | `system`), action, table_name, row_id, old_value, new_value.
- **`org_settings`**: key, value (jsonb), updated_at, updated_by. Changes are captured by the audit log. See section 8.

### Discussion
- **`channels`**: slug, name, description, `visibility` (`all` | `officers`), kind (`general` | `board`), sort_order, archived.
- **`threads`**: channel_id, title, `type` (see section 5), author_id, pinned, locked, `visibility` (`inherit` | `officers`), `status` (`draft` | `approved` for minutes), `is_official`, hidden (with hidden_by and reason), last_activity_at.
- **`posts`**: thread_id, author_id, parent_post_id (nullable, for replies), body (markdown), hidden, edited_at.
- **`post_revisions`**: post_id, body, edited_at, edited_by.
- **`attachments`**: thread_id or post_id, storage_path, filename, mime_type, size, uploaded_by.
- **`reactions`**: post_id, member_id, emoji.
- **`mentions`**: post_id, member_id.
- **`thread_reads`**: member_id, thread_id, last_read_at (unread tracking).

### Notifications
- **`notification_prefs`**: member_id, `mode` (`instant` | `daily_digest` | `mentions_only` | `off`), per-channel overrides.
- **`notifications`**: member_id, kind, thread_id, post_id, created_at, read_at.
- **`push_subscriptions`**: member_id, endpoint, keys, created_at.
- **`email_queue`**: to_email, subject, body_html, body_text, status (`queued` | `sent` | `failed`), attempts, send_after, sent_at. A worker (scheduled job) drains it through SMTP.

### Polls and votes (one ballot engine)
- **`ballots`**: thread_id, `kind` (`poll` | `vote`), question, description, `choice_mode` (`single` | `multi`), `eligibility` (`officers` | `all_members`; polls always use `all_members`), `secrecy` (`open` | `private`, default `open`), opens_at, closes_at, `status` (`draft` | `open` | `closed` | `cancelled`), `results_visibility` (`live` | `after_close`), `allow_change`, threshold fields (`threshold_type`: `none` | `simple_majority` | `two_thirds` | `percent`; `threshold_value`; `threshold_basis`: `votes_cast` | `eligible`), `quorum_required` (nullable), meeting_id (nullable), promoted_from_ballot_id (nullable), `result` (jsonb, frozen at close: tallies, turnout, outcome), created_by.
- **`ballot_options`**: ballot_id, label, sort_order. Yes/No/Abstain are the default options for a yes/no vote.
- **`ballot_eligible`**: ballot_id, member_id. A **snapshot** taken when the ballot opens, so later role changes don't alter who could vote.
- **Open ballots:** **`ballot_responses`** with ballot_id, member_id, option_id, cast_at, changed_at.
- **Private ballots** use two unlinked tables:
  - **`ballot_participation`**: ballot_id, member_id, cast_at. Records only that a person voted (prevents double voting).
  - **`ballot_choices`**: ballot_id, option_id, with a random UUID and **no voter id and no timestamp**.
  - Both rows are written together by one database function (`cast_ballot`). Direct inserts are denied. Because changing a vote would require linking the two, **private ballots cannot be changed after casting**.
- **`decisions`**: number (e.g. `2026-014`), title, summary, ballot_id (nullable), meeting_id (nullable), thread_id, decided_at, `outcome` (`passed` | `failed` | `no_quorum` | `adopted` | `noted`), visibility, supersedes_decision_id. Created automatically when a vote closes. Officers can add manual entries. Never edited or deleted.

### Meetings (v1.5)
- **`meetings`**: `type` (`board` | `general` | `annual` | `special`), title, starts_at, ends_at, location_text, video_url, `status` (`scheduled` | `held` | `cancelled`), notice_sent_at, notice_recipients_count, notice_thread_id, agenda_thread_id, minutes_thread_id, `quorum` (jsonb: eligible, required, present, met), created_by.
- **`meeting_attendance`**: meeting_id, member_id, `mode` (`in_person` | `remote`), recorded_by.
- **`agenda_items`**: meeting_id, sort_order, title, notes, linked_thread_id, linked_ballot_id.
- **`action_items`**: meeting_id, title, owner_id, due_date, `status` (`open` | `done`), completed_at.
- Minutes approval is itself a **ballot** (a motion at the next meeting). On a passing result, the minutes thread becomes `approved` and locks.

### Events
- **`events`**: thread_id, title, starts_at, ends_at, location_text, optional lat/lng, description, created_by, cancelled_at.
- **`event_rsvps`**: event_id, member_id, `response` (`yes` | `no` | `maybe`), guests (integer).

### Fundraising
- **`campaigns`**: title, description, goal_cents, starts_on, ends_on, `status` (`draft` | `active` | `closed`), external_donate_url, thread_id.
- **`gifts`**: campaign_id, member_id (nullable, since donors may be non-members), donor_name, amount_cents, `status` (`pledged` | `received` | `cancelled`), received_on, anonymous, note, recorded_by.
- Members see totals and the thermometer. Donor **names** are shown unless the gift is anonymous. Donor **amounts** are officers-only unless the setting `fundraising.show_donor_amounts` is on.
- Every campaign page shows a standing note: gifts to some tax-exempt organizations (for example, a US 501(c)(7)) are generally not tax-deductible. Confirm the wording with a CPA.

### Documents (v1.5)
- **`documents`**: title, `category` (`bylaws` | `articles` | `irs` | `policy` | `lease` | `insurance` | `financial` | `other`), description, `visibility` (`all` | `officers`), effective_date, expires_on, current_version_id.
- **`document_versions`**: document_id, version_no, storage_path, filename, uploaded_by, uploaded_at, note. Versions are never deleted.

### Compliance (v1.5)
- **`compliance_items`**: title, description, due_date, recurrence (`none` | `annual` | `monthly` | `quarterly`), owner_id, `status` (`upcoming` | `done` | `overdue`), completed_at, proof_document_id, reminder_days (array).

---

## 7. Access rules (row-level security)

Principles:
- Row-level security is on for **every** table. Default is deny.
- Helpers: `current_member_id()`, `is_officer()`, `is_active_member()` (approved, linked and `status = 'active'`).
- Logged-out users and unapproved accounts see nothing.

Key rules:
- **`members`:** members have **no direct read** of the base table. They read through a `directory` view (or function) that returns only the fields each person allows, and that excludes deceased and inactive people from the map. Members can update **only their own row**, and a trigger rejects changes to `role`, `title`, `status`, `user_id` and other protected columns unless the caller is an officer. Officers can read and write all.
- **Channels, threads, posts:** readable if the channel and the thread are visible to the caller. `officers` visibility requires `is_officer()`. Members can insert threads and posts only in channels that allow it, and cannot insert official types. Members cannot delete.
- **Official threads:** only officers can create them, and approved or locked rows reject updates.
- **Ballots:** readable by anyone who can see the thread. Creating or opening a ballot is officers only. Casting goes **only** through `cast_ballot`, which checks eligibility, the snapshot, the open window, one vote per person and whether changes are allowed.
- **Private ballots:** no policy ever allows reading `ballot_participation` and `ballot_choices` together by anyone, including officers. Tallies are served by an aggregate function.
- **Results:** hidden until close when `results_visibility = 'after_close'`.
- **`decisions`:** read by anyone who can see the linked thread. No update or delete policy. Only a `supersedes` row can be added.
- **`audit_log`:** insert via triggers and server code only. Officers can select. Nobody can update or delete.
- **Fundraising:** officers write. Members read totals through a view that applies the donor-amount setting.
- **Events:** the creator or an officer can update or cancel. Members can write only their own RSVP.
- **Triggers:** `updated_at` and `updated_by` are set by trigger and cannot be overridden by the client. Audit triggers cover members, access_requests, org_settings, ballots, decisions, gifts and documents. A trigger blocks removing the last officer.

---

## 8. Org settings (editable by officers, with history)

All of these are **provisional** until bylaws are adopted. The UI shows a banner, "Bylaws: not yet adopted", while that is true. Once bylaws are adopted, the settings record which bylaws version they follow.

| Key | Meaning |
|---|---|
| `quorum.board` | Rule for board meetings, as a number or a percent of officers |
| `quorum.general` | Rule for general or annual meetings, as a number or a percent of members |
| `notice.regular_days`, `notice.special_days`, `notice.annual_days` | Minimum notice periods |
| `notice.channels` | Which delivery methods count (portal, email) |
| `vote.default_eligibility` | `officers` |
| `vote.default_secrecy` | `open` |
| `vote.default_threshold` | e.g. `simple_majority` |
| `vote.abstentions_count` | Whether abstentions count toward the denominator |
| `consent.allowed` | Whether action without a meeting is allowed |
| `consent.rule` | e.g. unanimous or majority |
| `officers.titles` | Suggested titles for the autocomplete (free text is still allowed) |
| `org.fiscal_year_end`, `org.annual_meeting_month` | Calendar defaults |
| `fundraising.show_donor_amounts` | `false` |
| `fundraising.deductibility_note` | Standing text on each campaign |

Don't ship real-sounding legal defaults (for example, a specific notice period) before the officers choose them. Leave quorum and notice unset, and have the system warn when a meeting or vote is created without them.

---

## 9. Compliance calendar seeds (confirm with a CPA or attorney)

- Annual state registration or report with the Secretary of State, if your state requires one (confirm the current window)
- IRS Form 990, 990-EZ or 990-N, depending on gross receipts
- Annual meeting and officer elections
- Insurance renewals (liability, and property if you own a building)
- Registered agent confirmation
- Periodic review of revenue sources against your tax-exempt category's rules (for a US 501(c)(7), limits on income from non-members)

---

## 10. Map and geocoding

- Geocode every address **once**, at import. Store only coordinates and the status.
- Free US options include the US Census Bureau batch geocoder. Mapbox or Geoapify work as paid or capped alternatives. Avoid the public OpenStreetMap Nominatim server for bulk geocoding, because its usage policy forbids it. Verify each provider's current terms.
- Pins are drawn from `lat` / `lng` where `show_on_map` is true, `status = 'active'` and geocoding succeeded. Imported members who have never logged in appear on the map by default.
- Filters: class year, city, search by name.
- Officers get a "failed geocodes" list after import.
- Map tiles: MapLibre with OpenStreetMap-based tiles from a provider whose terms allow your traffic.

---

## 11. MCP server (read-only, v1.5)

- **One tool:** `get_recent_activity(since, channel?, limit?)`. Returns new threads, reply counts, new or closed polls and votes, new decisions, fundraising progress and event changes, with short excerpts and links back to the portal. The AI client writes the prose summary.
- **Optional second tool:** `get_thread(id)` for the full thread.
- **Auth:** per-user personal access token created in Settings. Read-only. Shows last-used time. Revocable by the owner or any officer. Stops working when the member record is disabled.
- **Permissions:** runs as the token owner. The same visibility rules apply (no officers-only content for members, no hidden posts, no private-ballot linkage, no profile details).
- **Rate limits** per token, and a cap on result size.
- **Prompt injection:** post text is untrusted. Return it as quoted data with truncation. With no write tools, the worst case is a misleading summary.
- **One query, two uses:** the digest email and the MCP tool share a single "recent activity" query.

---

## 12. Stack

- **Next.js** (TypeScript) PWA on Vercel or any Node host. Manifest and service worker for install, plus web push. (iOS requires the app to be added to the home screen first.)
- **Postgres** (managed or self-hosted) with an authentication library (Google and magic link) and S3-compatible object storage. As built, authorization is enforced in the server layer; row-level security, as described in section 7, is an alternative design.
- **SMTP** via Nodemailer for magic links, notifications and digests. Set up **SPF, DKIM and DMARC** for the sending domain. Send through `email_queue` so bursts don't block.
- **MapLibre GL JS** for the map.
- **Scheduled jobs:** digest runs, email queue draining, compliance reminders, closing ballots at `closes_at`.

---

## 13. Build order

1. Project scaffold, auth, `members`, `member_emails`, `access_requests`, approval queue, row-level security helpers, audit log, org settings.
2. CSV import (dry run, duplicates, geocoding) and profile editing.
3. Channels, threads, posts, reactions, attachments, unread tracking, search. Board and Officers channels.
4. Notifications, web push, digest emails.
5. Polls and the shared ballot engine, formal votes, decision log, promote-to-vote.
6. Fundraising.
7. Directory and map.
8. Events and RSVP.
9. Meetings, minutes, action items, document vault (v1.5).
10. Compliance calendar, officer titles UI, moderation tools, audit-log viewer.
11. MCP server.

---

## 14. Assumptions to revisit

- Electronic meetings, notice, voting and written consent are assumed permitted. Put this in the bylaws.
- Adopting bylaws and electing officers may need a **member** vote under the bylaws. The ballot engine supports `eligibility = all_members`.
- Private ballots cannot be changed after casting, by design.
- With a small electorate (officers only), a private ballot can be deanonymized by the totals. The UI should say so.
- Members marked `inactive` cannot log in until an officer reinstates them. Revisit if that is too strict.
- Officer **history** (who held which title and when) is not modeled yet. The audit log captures changes. A dedicated `officer_terms` table can be added later.
- Poll "members add an option" is left out.
