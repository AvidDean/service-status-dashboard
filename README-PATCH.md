# Service Status Dashboard — application security patch

Based on `AvidDean/service-status-dashboard` on GitHub `main` inspected 2026-11-30.

This patch deliberately does NOT replace `.gitignore`, `userdata.sh`, any `.env`, or any lockfile. Changes are limited to: `backend/server.js`, `backend/routes/services.js`, `backend/middleware/requireAdmin.js`, `backend/middleware/validateService.js`, `backend/test/security.test.js`, `backend/package.json`, `backend/.env.example`, `backend/Dockerfile`, `frontend/index.html`, `frontend/script.js`, `.github/workflows/ci.yml`.

## Apply locally (from repository root)

1. Create a feature branch: `git switch -c fix/backend-security-ci`.
2. Extract the ZIP into the repository root, preserving paths.
3. Run `cd backend && npm ci && npm test`.
4. Run `git status` and review `git diff` before committing. The existing local changes to `.gitignore` and `userdata.sh` are not in this ZIP.
5. Commit only the patch paths, not `.env`, `.gitignore`, or `userdata.sh`.
6. Push the branch and open a pull request after tests pass.

## Operational cautions

- Your live backend currently permits unauthenticated writes. Temporarily restrict CloudFront `/api/*` to GET/HEAD/OPTIONS until the patched backend is deployed on **both** instances. Restore required write methods after verified authentication and rollout.
- The app must have `ADMIN_TOKEN` and `MONGODB_URI` in production; `CORS_ORIGIN` should contain your exact apex and www HTTPS origins (comma separated). Confirm that your existing instance bootstrap injects them. Do not echo or commit actual values.
- The original code provides a CRUD inventory, not automated website health monitoring. This patch adds process metrics but not the PDF's `service_up` monitor metrics, job-claim scheduler, request probing, SSRF-safe DNS/redirect-aware connector, uptime/incident/check history, or 27 original tests.
- URL input validation rejects obvious private/local targets. It is **NOT** an SSRF defense for future outbound HTTP monitoring. Do not implement outbound probes without DNS/IP checks at connect time and on redirects.
- The frontend stores the admin token only in browser sessionStorage as described by the PDF. This is a simple lab mechanism, not a replacement for modern administrator identity and session management.
- A normal browser needs POST/PUT/DELETE enabled at CloudFront once backend authorization is proven. Restrict viewer writes at the application layer.
- Metrics are reachable locally at port 5000; keep `/metrics` blocked by ALB/CloudFront listener rules. They are basic app counters, not full Prometheus process instrumentation.
- This workflow stops on HIGH/CRITICAL *fixable* findings. Investigate any failing Trivy result before rollout; do not bypass with `exit-code: 0`.
- GitHub workflow tests do not require Atlas and do not perform database-connected CRUD integration tests. Add those using a disposable database before claiming full test coverage.
- Review your modified `userdata.sh` for the exact deployment mechanism before running a production update. Do not assume pushing `main` automatically updates the two existing EC2 instances.
