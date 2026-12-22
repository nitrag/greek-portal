# Greek

Greek is a private member portal for Greek-letter organizations: chapters, alumni associations and other clubs
that want one login-only place for their members and officers instead of email threads and spreadsheets.
Members sign in with an emailed magic link or 6-digit code, officers approve new accounts, and everyone shares a directory,
a discussion board, a calendar, a photo gallery and a member map. It is a Next.js 16 app (App Router, Tailwind v4)
on plain Postgres and any S3-compatible object store, with no vendor lock-in.

**Features**

- Magic-link and one-time-code sign-in (one email carries both) with an approval queue: emails matching an active member are approved automatically,
  anyone else waits for an officer.
- Member import from CSV (dry-run preview, duplicate detection, configurable column names).
- Profiles and a member directory with per-field privacy controls and profile photos.
- Discussion board: channels, threads, replies, @mentions, reactions, attachments, edit history, search, unread
  tracking, thread subscriptions, in-app, email and push notifications, and officer moderation (hide, lock, pin,
  announcements, `@all`).
- Calendar with event pages, "Add to calendar" and per-member iCal subscription feeds.
- Photo gallery with EXIF dates, tags, comments and a lightbox.
- Member map with approximate (~1 km) pins; exact coordinates never leave the database.
- Notifications: in-app, email and Web Push for the installed app, with per-member modes (see Notifications).
- Weekly email digest, a separate opt-out checkbox with one-click unsubscribe.
- Feature toggles (map, gallery, calendar) for officers.
- Branding: site name, logo, app icon and two colors, editable under Admin > Settings > Branding. The app is installable (web manifest, iOS home-screen icon).

## Tech stack

Next.js 16 · React 19 · Tailwind CSS v4 · TypeScript · Better Auth (magic link + email code) · Drizzle ORM + `pg` (Postgres) · Nodemailer (SMTP) · AWS SDK v3 (S3 API) · MapLibre GL · Vitest · Playwright.

## Quick start

Prerequisites: Node 24, Docker, and Google Chrome (for the e2e tests).

```bash
cp .env.example .env.local     # set BETTER_AUTH_SECRET and CRON_SECRET to long random strings
# Database settings live in .env (git-ignored): POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB
# (optionally POSTGRES_HOST / POSTGRES_PORT). Docker Compose reads the same file.
docker compose up -d           # Postgres, Mailpit (SMTP :1025, UI http://localhost:8025), MinIO (S3 :9000, console :9001)
npm install
npm run db:migrate             # apply the Drizzle migrations
npm run dev                    # http://localhost:3100
```

Open http://localhost:3100. On a fresh database (no officer and no users yet) every page redirects to `/setup`: enter
your name, email and an optional site name, and **Create admin**. That creates the first officer, seeds the default
channels, feature flags and tags, signs you in (no email needed) and drops you on Admin > Settings > Branding. Then
import or approve everyone else. `/setup` disappears once an officer exists.

Optional command-line tools (the web setup does not need them): `npm run seed` re-applies the default channels and settings
(idempotent), `npm run import:csv -- path/to/members.csv --officers you@example.com` bulk-imports members from a CSV you
supply (there is no sample CSV in the repo), and `npm run geocode` places imported addresses on the map.

**Public deployments:** set `SETUP_TOKEN` to a long random string before the first deploy. `/setup` then also asks for it
(compared in constant time), so a stranger who finds the URL first cannot claim the admin account.

The first MinIO build compiles it from source (a few minutes) because upstream no longer publishes images.
After setup, sign in at `/login`; the email (link and code) arrives in Mailpit. Officers get an Admin menu with access requests, member
management, CSV import and settings. Member data is personal data: `*.csv` is git-ignored, keep it that way.

## Configuration

Real process environment variables override `.env` files. See `.env.example` for every variable.

| Variable | Purpose | Default / notes |
| --- | --- | --- |
| `DB_DSN` | Postgres connection string | Required in production. In development, falls back to `POSTGRES_*` |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_HOST`, `POSTGRES_PORT` | Local docker database | Host `localhost`, port `5432` |
| `BETTER_AUTH_SECRET` | Session signing secret | Required |
| `BETTER_AUTH_URL` | Public site URL (links in emails and calendar feeds) | `http://localhost:3100` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE` | Outgoing email | Mailpit on `localhost:1025` |
| `MAIL_FROM` | From address | `no-reply@localhost` |
| `SETUP_TOKEN` | If set, `/setup` also requires it (recommended for public deployments) | Unset: no token |
| `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY` | Cloudflare Turnstile bot check on the login form | Off unless both are set. Verified server-side before the sign-in email is sent (and before the rate limit counts the request) |
| `TURNSTILE_APPEARANCE` | Turnstile widget appearance: `interaction-only`, `always` or `execute` | `interaction-only`: invisible unless Cloudflare needs a click. For the least friction also pick the Invisible widget mode in the Cloudflare dashboard |
| `RECAPTCHA_SECRET_KEY`, `RECAPTCHA_SITE_KEY` | Google reCAPTCHA v3 bot check on the login form (alternative to Turnstile) | Off unless both are set. If Turnstile is also configured, Turnstile is used. Verified server-side the same way |
| `RECAPTCHA_MIN_SCORE` | Lowest reCAPTCHA v3 score (0.0 to 1.0) allowed to sign in | `0.3` (lenient; Google suggests starting at `0.5`) |
| `CRON_SECRET` | Bearer token for `/api/cron/*` | Required for the cron routes |
| `EAGER_DRAIN_EMAIL` | `true` delivers notifications (push and email) and queued email right after the request that created them | Off: production delivery waits for `/api/cron/notify` (or the daily `/api/cron/email`). Turn on for hosts with daily-only crons (Vercel Hobby) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web Push keys; generate with `npx web-push generate-vapid-keys` | Unset: push is off and everyone gets email. Give production its own pair and never rotate it: rotating disconnects every device |
| `VAPID_SUBJECT` | Contact for push services, `mailto:` or `https:` on a real domain. Apple rejects `localhost` and test domains (`403 BadJwtToken`), so set it locally when `MAIL_FROM` is `@localhost` | `mailto:` your `MAIL_FROM` |
| `UNSUBSCRIBE_SECRET` | Signs Weekly Digest unsubscribe links | `BETTER_AUTH_SECRET` |
| `NOTIFY_DELIVERY` | `cron` stops inline delivery in development, so notifications wait for `npm run notify` | Unset: dev delivers inline (Mailpit shows emails at once) |
| `APP_TIMEZONE` | Timezone for events, the digest and the 9am notification summary | `America/New_York` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` | File storage | Blank endpoint = AWS S3; `true` path style for MinIO |
| `S3_DAILY_URLS` | Cacheable private images | `false` falls back to 5-minute presigned URLs for gallery thumbnails/display images and avatars (default: daily-stable URLs, see File storage) |
| `NEXT_PUBLIC_MAP_STYLE_URL` | MapLibre style JSON | `https://tiles.openfreemap.org/styles/liberty` |
| `NEXT_PUBLIC_MAP_CENTER` | Initial map center, `lat,lng` | `38.140207,-108.89393` |
| `NEXT_PUBLIC_MAP_ZOOM` | Initial map zoom | `4` |
| `MAP_JITTER_SECRET` | Key used to jitter map pins | Defaults to `BETTER_AUTH_SECRET` |
| `GEOCODER` | `fake` skips the US Census geocoder (tests) | unset |
| `IMPORT_COLUMNS_PATH` | CSV column mapping file | `config/import-columns.json` |

Site name, logo and colors are not environment variables: officers set them under Admin > Settings > Branding
(stored in the database; the logo and app icon go to the S3 bucket). Defaults are the name "Greek" with a blue primary and a red accent.

## CSV import format

Canonical snake_case headers (only `first_name` and `last_name` are required; every other column is optional):

`external_id, member_number, national_number, status, salutation, first_name, middle_name, last_name,
preferred_name, joined_on, graduated_on, birthdate, street, city, state, postal_code, country, phone,
work_phone, mobile, email, work_email, alternate_email`

- Dates: `YYYY-MM-DD` or `M/D/YY` / `M/D/YYYY` (a two-digit year above the current one means 19xx).
- `status`: text containing "deceased" becomes deceased, "inactive" becomes inactive, anything else is active.
  The raw text is kept in `source_status`.
- Roles are `member`, `officer` and `alumni` (shown as Member / Officer / Alumni; stored lowercase). Alumni have
  exactly the member permissions; only officers are privileged. A row with a `graduated_on` date makes the member
  an alumnus: new rows are created as alumni, and an existing `member` is switched to `alumni` on re-import
  (shown as "role -> Alumni" in the preview and audited). Officers keep their role (the preview warns "Graduated,
  kept as Officer"), alumni are never switched back, and `--officers` promotion always wins.
- Every profile shows "Last updated ... by ..." (members' own `/profile`, officers on the admin edit page, admin
  list and member pages). `members.updated_at` is stamped by a database trigger on each edit (bookkeeping-only
  changes, i.e. the map notice and geocoder output, do not count); `members.updated_by` is set by the app to the
  acting member (self for own edits and first-login linking, the officer for officer edits, avatar moderation,
  email changes, approvals and web imports). It is empty for the CLI import, shown as "System import".
- "Last visited" (`members.last_seen_at`, shown to officers on the admin list/edit and member pages, "Never" until first sign-in)
  is stamped at most every 15 minutes (`LAST_SEEN_THROTTLE_MINUTES`) via `after()` in `resolveMember`; it never bumps `updated_at`.
- If your export uses different headers, copy `config/import-columns.example.json` to
  `config/import-columns.json` (git-ignored) and map each canonical field to your header name. Both the admin
  import page and `npm run import:csv` read it; the CLI also takes `--columns <path>`. Unknown fields, missing
  required columns and mapped headers absent from the file are reported as errors before anything is imported.

Environment variables are listed in `.env.example`.

## File storage (S3)

Everything uploaded lives in one private S3-compatible bucket: post attachments (`posts/`), profile photos (`avatars/`),
gallery photos (`gallery/`) and the site logo (`branding/`). Posts (opening posts and replies, also when editing) take up to 10 files of 25 MB each: images (jpg, png, gif, webp,
heic), pdf, txt, csv, Word/Excel/PowerPoint and zip. Limits and the allowed list live in `src/lib/attachments.ts`
(shared by browser and server; type is checked by extension and declared MIME). Storage is any S3-compatible
service through `@aws-sdk/client-s3` only: browsers PUT straight to the bucket with presigned URLs (no Vercel body
limit) and downloads go through `GET /api/attachments/[id]`, which applies the post's visibility rules and then
302s to a 5-minute presigned URL. The bucket stays private. Removing a file in an edit is soft (status `removed`,
object kept). Uploads never attached to a post are deleted after 24h by `GET /api/cron/attachments-cleanup`
(daily in `vercel.json`, Bearer `CRON_SECRET`) or `npm run attachments:cleanup`.

Local MinIO: `docker compose up -d` starts it and a one-shot `minio-init` that creates the private buckets. 
Docker Hub and Quay no longer publish MinIO images, so `docker/minio/Dockerfile` builds it from source 
(first build takes a few minutes). Console: http://localhost:9001. Env (values for local dev are in `.env.example`; restart `npm run dev` after adding them):
`S3_ENDPOINT` (blank for real AWS), `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`,
`S3_FORCE_PATH_STYLE` (`true` for MinIO). Dev credentials are `greekdev` / `greekdev-secret`; buckets are `greek-uploads` (dev) and `greek-uploads-test` (e2e).

Production (AWS S3): create a private bucket with "Block all public access" on, leave `S3_ENDPOINT` blank and set
`S3_FORCE_PATH_STYLE=false`. Three separate pieces of configuration are involved:

**1. CORS configuration** (bucket → Permissions → Cross-origin resource sharing). This is not a bucket policy.
Browsers upload straight to S3 with a presigned `PUT` that carries `Content-Type` (and `Cache-Control` for gallery thumbnails/display images and avatars); reads go through
302 redirects to presigned URLs (`<img>` and downloads), which don't need CORS. Allow your site origin(s); add the
Vercel preview pattern only if you test uploads on preview deployments. The S3 console takes the bare array:

```json
[
  {
    "AllowedOrigins": ["https://portal.example.org", "https://*.vercel.app"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type", "Cache-Control"],
    "MaxAgeSeconds": 3600
  }
]
```

The AWS CLI wants the same rules wrapped in `CORSRules`:

```sh
aws s3api put-bucket-cors --bucket your-bucket --cors-configuration '{
  "CORSRules": [{
    "AllowedOrigins": ["https://portal.example.org"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type", "Cache-Control"],
    "MaxAgeSeconds": 3600
  }]
}'
```

**Daily-stable image URLs.** Gallery thumbnails and display images and avatars are served by redirecting to a
presigned URL whose signing date is the start of the current UTC day and that is valid for 48 hours, so the URL is
identical all day and the browser's HTTP cache keeps hitting (the redirect itself is cached until the UTC day ends).
New uploads of those objects are stored with `Cache-Control: private, max-age=86400`. Gallery originals and post
attachments keep 5-minute URLs. This needs **long-lived IAM user access keys**: URLs signed with temporary or role
credentials stop working when the session expires, whatever their stated lifetime. If you must use role credentials,
set `S3_DAILY_URLS=false` to use 5-minute URLs everywhere.

The logo and app icons are not redirected: `GET /api/branding/logo` and `GET /api/branding/icon/[size]` (public) stream
the bytes through the app, with `Cache-Control: public, max-age=31536000, immutable` when the request carries the
current `?v=`. Without an uploaded icon a letter icon is generated.

**2. IAM policy** for the app's user or role (replace `your-bucket`). Objects live under `posts/` (attachments),
`avatars/` (profile photos), `gallery/` (photos) and `branding/` (the logo and app icon). `HeadObject` is authorized by `s3:GetObject`; `s3:ListBucket`
makes a missing object read as 404 instead of 403 (the app treats both as "not uploaded"):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": [
        "arn:aws:s3:::your-bucket/posts/*",
        "arn:aws:s3:::your-bucket/avatars/*",
        "arn:aws:s3:::your-bucket/gallery/*",
        "arn:aws:s3:::your-bucket/branding/*"
      ]
    },
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::your-bucket"
    }
  ]
}
```

**3. Bucket policy** (optional, bucket → Permissions → Bucket policy). Nothing needs to be public, so the only useful
statement is refusing plain-HTTP requests:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyInsecureTransport",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::your-bucket", "arn:aws:s3:::your-bucket/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
```

The S3 client sets `requestChecksumCalculation: "WHEN_REQUIRED"` (in `src/server/storage.ts`) so presigned upload
URLs don't demand checksum headers the browser never sends; keep that if you upgrade the AWS SDK.

## Photo gallery

`/gallery` is one organization-wide gallery. Any member uploads at `/gallery/upload` (up to 50 files per batch, originals up to
50 MB; JPEG, PNG, WebP, HEIC), reviews each photo's date (EXIF, else filename, else file modified time; editable, with its
source shown), title and tags, then confirms. The browser makes a 2200px q0.90 display JPEG and a 600px q0.80 grid thumbnail
(HEIC the browser cannot decode is converted with `heic2any`, lazy-loaded) and PUTs original + display + thumb straight to S3
under `gallery/yyyy/mm/<photoId>/`. Only Download serves the original. `GET /api/photos/[id]/(display|thumb|original)`
requires a member and 302s to a 5-minute presigned URL. Owners edit or delete their photos; officers can remove anyone's
(audited; the objects are deleted). Comments are flat plain text; the owner and earlier commenters get an in-app notification
and an email unless their notification mode is None (photo uploads notify members on All). The weekly digest mentions new photos. Unconfirmed uploads are cleaned
after 24h by the existing attachments-cleanup cron. The preset tags are created by first-run setup (or `npm run seed`). Dates are stored
as wall-clock time in `APP_TIMEZONE`. The IAM policy above already covers the `gallery/` prefix.

## Notifications

Notifications are rows in `notifications` (kinds: `mention`, `mention_all`, `reply`, `watched_reply`, `announcement`,
`new_thread`, `photo_comment`, `photo_upload`, `event`, `event_cancelled`), shown in the bell and delivered by push or
email. Opening a thread, photo or event marks its notifications read (`member_reads`).

- **Modes.** Email and push each have a mode on the profile, set separately: **My Activity** (default; discussions you
  participate in, or @mentions), **All** (discussions, calendar, photos, everything) or **None**.
  `src/lib/notification-modes.ts` decides which kinds each mode covers. The Weekly Digest is a separate "Send Weekly
  Digest email" checkbox.
- **Thread subscriptions** (as on GitHub). Authors, repliers and @mentioned members are subscribed; the thread page
  has a Subscribe/Unsubscribe button that shows why you follow it, and emails link to `?unsubscribe=1`, which asks to
  confirm. Replies notify subscribers; members on All also get replies in threads they haven't unsubscribed from.
  Officers can `@all` to notify everyone who can see the thread.
- **Push.** Web Push (VAPID, `public/sw.js`, a public no-cache route) for the installed app only (display-mode
  standalone), per device, with endpoints limited to known push services. The home-screen badge is the unread count.
  After login the installed app shows a bottom banner offering to turn push on (the permission dialog opens from the
  tap, as iOS requires); "Not now" sets a `push_prompt` cookie that hides it for 14 days, and turning push off in the
  profile hides it for a year.
  Needs `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`; without them push is off and everyone gets email.
- **Delivery** (`/api/cron/notify`, or inline in development and with `EAGER_DRAIN_EMAIL=true`). Members with a working
  push device get a push; everyone else gets an email. If a pushed notification is still unread after the delay set
  under Admin > Settings > Notifications (default 60 minutes, 5 to 1440), an email follows. Push users also get one
  summary email at the first run after 9am (`APP_TIMEZONE`) listing unread items from the last 24 hours. Emails are
  rendered when sent, so edited posts go out edited and hidden or already-read items are skipped. Notifications
  older than 24 hours are never sent. Locally `NOTIFY_DELIVERY=cron` defers delivery to `npm run notify`
  (`-- --watch` repeats every 60 seconds).

## Tests

```bash
npm run typecheck && npm run lint
npm test                 # vitest unit tests
npm run test:e2e         # Playwright against an isolated database, using installed Google Chrome
npm run test:db:reset    # recreate the e2e database on its own
```

The e2e suite uses a separate database named `<POSTGRES_DB>_test` on the local docker server from `POSTGRES_*`
(never `DB_DSN`, so tests can't touch a remote database; the role needs `CREATEDB`). `npm run test:e2e` starts the
app on port 3101 (own build dir `.next-e2e`) pointed at that database, resets it (drop, migrate, seed channels, four
fake people: `officer@`, `member@`, `alumni@`, `inactive@example.test`), and clears Mailpit. It then runs a second
Playwright config (`playwright.setup.config.ts`, `tests/e2e-setup/`) against an empty migrated database to cover the first-run
setup flow (`npm run test:e2e:setup` runs only that), so Docker must be up (Postgres,
Mailpit and MinIO). It never touches your dev data. To capture screenshots for visual QA:
`SHOTS_DIR=/some/dir npx playwright test shots`. CI runs typecheck, lint, unit tests and a production build, but not
e2e (it needs the Docker services).

## Deployment

- Host the Next.js app on Vercel (or any Node host). Set the variables from the table above; `DB_DSN`,
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, SMTP, `CRON_SECRET` and the `S3_*` variables are the essentials.
- Run `npm run db:migrate` against the production database on each deploy that changes the schema.
- Email is queued in the `email_queue` table. Sign-in emails are always sent at once. By default, in production
  everything else waits for a scheduler: `GET /api/cron/notify` (every ~5 minutes) or the daily `GET /api/cron/email`
  safety net, both with `Authorization: Bearer $CRON_SECRET` (a Vercel Cron entry sends this header automatically when
  `CRON_SECRET` is set). Both run the same delivery pass (see Notifications), which ends by draining the queue: up
  to 200 emails or ~40 seconds of work per call; failures retry with backoff. With `EAGER_DRAIN_EMAIL=true` delivery
  runs right after the request that created the notification (Next.js `after()`), and the crons only pick up retries,
  email follow-ups, the morning summary and the daily officer reminder about pending access requests.
- `vercel.json` ships schedules that Vercel Hobby accepts (Hobby rejects any cron that runs more than once a day):
  email and notification delivery daily at 06:00 UTC (`/api/cron/email`), geocoding daily at 05:00 UTC
  (`/api/cron/geocode`; addresses are also geocoded right after each save or import), the weekly digest Mondays at
  13:00 UTC (`/api/cron/digest`) and attachment cleanup daily (`/api/cron/attachments-cleanup`). On Hobby set
  `EAGER_DRAIN_EMAIL=true`. On Vercel Pro or other hosts you can instead run `/api/cron/notify` every 5 minutes
  (`*/5 * * * *`) and geocoding hourly, or call the routes from any external scheduler. All use the same Bearer
  `CRON_SECRET` auth. Run them by hand with `npm run notify`, `npm run digest`, `npm run geocode`,
  `npm run attachments:cleanup`.
- Timely delivery on Hobby (recommended with push): the email follow-up after a push and the 9am summary only happen
  when a scheduler runs around those times, which the daily cron can't do. A free [cron-job.org](https://cron-job.org)
  job can call the notify route often (it also drains the email queue, so one job covers both):
  1. Create a cronjob with URL `https://<your-domain>/api/cron/notify` and a schedule of every 5 minutes (each call
     delivers what is due and exits).
  2. Under *Advanced*, set the request method to `GET` and add the header `Authorization` with the value
     `Bearer <CRON_SECRET>`, the same value as in the deployment's environment.
  3. Turn on failure notifications, then use *Test run* and check for a `200` response like
     `{"dispatched":0,"pushed":0,"emailed":0,"fallbackEmails":0,"summaries":0,"requestReminders":0,"mail":{"sent":0,"failed":0,"skipped":0}}`.
     A `401` means the secret doesn't match.
  Calls are cheap (a few indexed queries when nothing is due). Keep the Vercel cron as a fallback. Don't use a
  scheduled GitHub Actions workflow for this in a private repo: each run bills at least a minute, and every 5 minutes
  is about 8,600 minutes a month.
- Weekly digest: one email per active member who has signed in at least once and has "Send Weekly Digest email" on
  (the default; it is independent of the notification mode), titled "Your {site} Weekly Digest". It is a site-wide
  summary of the past week: new threads, active discussions, new photos, new and upcoming events. Empty digests are
  skipped and a member is not emailed twice within 6 days. Every digest has an unsubscribe link
  (`/unsubscribe/digest?t=<token>`, a signed token valid 90 days, no login needed; it only turns the digest off) and
  RFC 8058 `List-Unsubscribe` / `List-Unsubscribe-Post` headers, so Gmail and Apple Mail's Unsubscribe button posts
  to `/api/unsubscribe/digest`.
- Member map: `/map` shows approximate pins. Addresses are geocoded with the US Census Bureau batch geocoder (US
  addresses only; failures are simply not shown). Any MapLibre style works for `NEXT_PUBLIC_MAP_STYLE_URL`.
- Portability: the app needs only plain Postgres (via `pg` + Drizzle) and an S3-compatible store. Moving hosts
  means changing `DB_DSN` and loading a dump. Authorization is enforced server-side in `src/server/`, never by
  database vendor features.

## Project layout

```
src/app/            Next.js routes: (app)/ signed-in pages, login/, pending/, api/ (cron, avatars, photos, feeds)
src/components/     Shared UI
src/server/         Data access and authorization (authz.ts, members, discussion, photos, events, branding, ...)
src/lib/            Pure helpers shared by browser and server (features, branding, ical, calendar, ...)
src/db/             Drizzle schema and connection
drizzle/            SQL migrations (generated by drizzle-kit, committed)
scripts/            CLI tools: seed, import:csv, geocode, digest, notify, test database reset
config/             Example CSV column mapping
docs/               architecture.md (decisions and data model), spec.md (example requirements)
tests/              unit/ (Vitest), e2e/ + e2e-setup/ (Playwright), fixtures/
docker/             MinIO image built from source
```

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
