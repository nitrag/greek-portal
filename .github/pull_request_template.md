## What and why

<!-- A short description of the change and the reason for it. -->

## Checklist

- [ ] `npm run typecheck`, `npm run lint` and `npm test` pass (and `npm run test:e2e` if behavior changed)
- [ ] Authorization stays in `src/server`; no records are deleted
- [ ] Schema changes include a drizzle-kit migration
- [ ] No real member data, secrets or organization-specific names
