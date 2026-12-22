# Security Architecture

## Security Layers

```
Internet
   │
   ▼
Vercel Edge (HTTPS only)
   │
   ▼
src/proxy.ts  (wraps NextAuth auth())
  ├─ No session → redirect /login
  └─ /admin/* + not admin → redirect /dashboard
   │
   ▼
API Route Handlers
  ├─ auth() check → 401 if no session
  └─ role check → 403 if not admin (checked inline in EVERY admin handler)
   │
   ▼
Prisma → PostgreSQL (SSL required, connection string auth)
```

> **Note**: The file is `src/proxy.ts`, **not** `src/middleware.ts`. Next.js 16 requires the middleware entry point to be named `proxy.ts` in this project's configuration.

## Authentication Flow

```
User submits email + password
   │
   ▼
POST /api/auth/callback/credentials (NextAuth v5)
   │
   ▼
authorize() in src/lib/auth.ts
  ├─ prisma.user.findUnique({ where: { email } })
  ├─ bcrypt.compare(password, user.password)
  └─ return { id, email, name, role } or null
   │
   ▼
JWT created (NEXTAUTH_SECRET signed)
  ├─ jwt() callback adds: token.id, token.role
  └─ session() callback exposes: session.user.id, session.user.role
   │
   ▼
HttpOnly cookie set (secure in production)
```

## RBAC Matrix

| Resource | Anonymous | User | Admin |
|---|---|---|---|
| /login | ✓ | ✓ | ✓ |
| /dashboard, /matches, /predictions, /leaderboard | ✗ | ✓ | ✓ |
| /admin/* | ✗ | ✗ | ✓ |
| GET /api/matches, /api/predictions, /api/leaderboard, /api/groups, /api/leagues | ✗ | ✓ | ✓ |
| POST /api/predictions | ✗ | ✓ | ✓ |
| /api/admin/* | ✗ | ✗ | ✓ |
| /api/cron/* | ✗ | ✗ | Bearer `CRON_SECRET`/`TRIGGER_SECRET`, or a valid QStash `Upstash-Signature` |
| /api/webhooks/qstash/* | ✗ | ✗ | `Upstash-Signature` header (verified, not a bearer token) |
| /api/health | ✓ | ✓ | ✓ |
| POST /api/mobile/auth/login | ✓ | ✓ | ✓ |
| /api/mobile/* (all other) | ✗ | JWT Bearer | JWT Bearer |

## Secrets Architecture

| Secret | Purpose | Storage |
|---|---|---|
| DATABASE_URL | PostgreSQL pooled connection string | .env.local / Vercel env |
| DIRECT_URL | PostgreSQL direct (non-pooled) — migrations only | .env.local / Vercel env |
| NEXTAUTH_SECRET | Web session JWT signing key | .env.local / Vercel env |
| MOBILE_JWT_SECRET | Mobile API JWT signing key (falls back to NEXTAUTH_SECRET) | .env.local / Vercel env |
| NEXTAUTH_URL | Canonical app URL | .env.local / Vercel env |
| FOOTBALL_API_KEY | football-data.org v4 API key | .env.local / Vercel env |
| CRON_SECRET | Bearer token for cron endpoint auth (Vercel + manual/curl testing) | .env.local / Vercel env |
| AXIOM_TOKEN | Axiom ingest-only token (scoped to the `predictions-api` dataset, write-only); logging is disabled when unset | .env.local / Vercel env |
| TRIGGER_SECRET | Legacy bearer token, formerly used by cron-job.org; still accepted for manual triggering | .env.local / Vercel env |
| QSTASH_URL | QStash API base URL (`https://qstash.upstash.io` in prod, local dev server URL otherwise) — not secret, but kept alongside the others | .env.local / Vercel env |
| QSTASH_TOKEN | Publishes messages to QStash (live-goal chain scheduling) | .env.local / Vercel env |
| QSTASH_CURRENT_SIGNING_KEY | Verifies `Upstash-Signature` on inbound `/api/webhooks/qstash/*` requests | .env.local / Vercel env |
| QSTASH_NEXT_SIGNING_KEY | Same, for the rotated key during a signing-key rotation window | .env.local / Vercel env |
| CRON_SECRET (also used by) | `fetchAndInsertMatches()` sends it as the bearer when dispatching to `/api/cron/match-channels` | .env.local / Vercel env |
| CHANNELS_API_URL | Base URL of the external channels API (`services/channels-api`); unset disables the feature | .env.local / Vercel env |
| CHANNELS_API_SECRET | Bearer secret the app sends to the channels API (compared in constant time there); same value set on the Render service | .env.local / Vercel env + Render env |
| GMAIL_USER | Gmail sender address | .env.local / Vercel env |
| GMAIL_APP_PASSWORD | Gmail App Password (not account password) | .env.local / Vercel env |

All secrets injected at build/runtime via environment variables. Never committed to git (`.env.local` is gitignored).

## Input Validation

- **Prediction scores**: `typeof score === 'number' && score >= 0` validated in POST /api/predictions
- **Prediction lock**: `isMatchLocked(match.kickoffTime)` enforced server-side — cannot be bypassed by client
- **Email**: stored as-is, uniqueness enforced by PostgreSQL unique constraint
- **Passwords**: bcrypt cost factor 12, never logged or returned in API responses
- **matchId**: validated as integer; Prisma throws on invalid format
- **Admin role**: `(session.user as any).role === 'admin'` checked inline in **every** admin API handler — layout-level checks alone are not sufficient
- **Cron auth**: all cron handlers call `verifyCronRequest()` (`src/lib/cron-auth.ts`) before any work — accepts `Authorization: Bearer ${CRON_SECRET}`/`${TRIGGER_SECRET}`, the Vercel-internal cron header, or a QStash `Upstash-Signature` verified via `Receiver.verify()`. QStash Schedules (see `DEPLOYMENT_GUIDE.md`) are the primary trigger for `fetch-matches`, `daily-reminder`, and `db-export` — no shared secret sits in the schedule config, since the signature itself is the credential
- **QStash webhook auth**: `/api/webhooks/qstash/live-goals` verifies the `Upstash-Signature` header via `Receiver.verify()` against `QSTASH_CURRENT_SIGNING_KEY`/`QSTASH_NEXT_SIGNING_KEY` before parsing the body — signature check happens on the raw request text, not the parsed JSON. Same verification helper is reused by `verifyCronRequest()` above

## API logging and what is never logged

`withApiLogging` records user `id`/`name`/`role`, path, request/response bodies and status. Never logged: `Authorization`/`Cookie` headers and user emails. Before sending, the values of `password`, `currentPassword`, `newPassword`, `token`, `accessToken`, `refreshToken`, `fcmToken`, `secret` and `authorization` are replaced with `[REDACTED]` at any depth (also in urlencoded bodies), and bodies are capped at 16 KB. This now covers login, mobile auth, admin and cron routes. Open decision: email addresses in admin user create/edit bodies are currently logged unmasked.

## Native app token storage

The native apps store the mobile JWT (`fp_token`) and user JSON (`fp_user`) in the iOS **Keychain** (`kSecAttrAccessibleAfterFirstUnlock`) and, on Android, in SharedPreferences encrypted with an **Android Keystore** AES-256-GCM key (undecryptable data is treated as signed out). Sign-out unregisters the FCM token before clearing storage. Android release builds are signed with a dedicated release keystore (`ANDROID_KEYSTORE_*` secrets) — the old RN debug builds used the public template debug key. The native apps do not read the RN app's stored token, so everyone signs in once after updating. Debug-only launch arguments (`-fp-mock-session`, `fp_mock_session`) exist only in Debug builds.

## Known Limitations

- No refresh token rotation — JWT sessions persist until `NEXTAUTH_SECRET` rotation
- No CSRF protection beyond NextAuth's built-in same-site cookies
- No per-user rate limiting on prediction endpoints
- `FOOTBALL_API_KEY` is accessible to all server-side code — rotate if compromised
- `GMAIL_APP_PASSWORD` grants email-send access — revoke at Google account if compromised
