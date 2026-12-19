# Contributing to Greek

Thanks for helping. Small, focused pull requests are easiest to review.

## Setup

Follow the Quick start in the [README](README.md): Node 24, Docker (Postgres, Mailpit, MinIO) and Google Chrome.
Use `npm` (there is a `package-lock.json`; do not add yarn or pnpm lockfiles). The dev server runs on port 3100 and the
e2e server on 3101.

## Before you open a pull request

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e      # needs the Docker services running
```

CI runs the first three plus a production build. Add or update tests for behavior you change: unit tests in
`tests/unit` for pure logic, Playwright specs in `tests/e2e` for user-facing flows. Tests use fake data only
(`example.test` / `example.com` addresses, invented names). Never commit real member data, CSVs or secrets.

## Conventions

- **Authorization lives in `src/server`.** Pages, server actions and route handlers call `requireMember()` /
  `requireOfficer()` and the data-access functions there; they do not query tables on their own. Never rely on the
  UI hiding something.
- **No deletes for records.** Threads, posts, events and the like are hidden, cancelled or superseded, and changes are
  audited (`src/server/audit.ts`). Only uploaded files (photos, avatars, logo) are removed from storage.
- **Migrations come from drizzle-kit.** Edit `src/db/schema.ts`, run `npm run db:generate`, review and commit the SQL
  in `drizzle/`. Do not edit applied migrations.
- **Stay portable.** Plain Postgres through `pg` + Drizzle, any S3-compatible store through the AWS SDK, SMTP through
  Nodemailer. No database-, host- or vendor-specific client libraries or features.
- **Next.js 16 differs from older versions.** Read the relevant guide in `node_modules/next/dist/docs/` before
  using an API you are not sure about (see `AGENTS.md`).
- Styling uses the Tailwind theme tokens in `src/app/globals.css`: `brand-primary*` and `brand-accent*` follow the
  officer-chosen branding; use `danger` for errors and destructive actions.
- Keep copy neutral: this is a product for many organizations, so no organization-specific names or logos.

## Reporting bugs and ideas

Use the issue templates. For security problems do not open an issue: see [SECURITY.md](SECURITY.md).

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
