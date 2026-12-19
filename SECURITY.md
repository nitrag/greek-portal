# Security policy

Greek handles personal data about members, so please report vulnerabilities privately.

**Do not open a public issue or pull request for a security problem.** Use GitHub's private reporting instead:
open the repository's **Security** tab and choose **Report a vulnerability** (GitHub Security Advisories).

Please include what you found, how to reproduce it and what an attacker could do. We will acknowledge your report,
keep you updated while we investigate, and credit you in the advisory if you wish.

Only the latest release and the `main` branch are supported with fixes.

When you run Greek yourself: keep `BETTER_AUTH_SECRET` and `CRON_SECRET` long and random, keep the S3 bucket private,
never commit `.env` files or member CSVs, and serve the site over HTTPS.
