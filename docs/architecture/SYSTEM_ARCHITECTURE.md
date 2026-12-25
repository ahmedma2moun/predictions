# System Architecture

## Executive Summary

Football Predictions is a single Next.js 16 application deployed on Vercel. Friends predict football match scores; the app fetches results from football-data.org v4, scores predictions automatically via a pluggable engine, and ranks users on a leaderboard. Admin controls leagues, matches, users, groups, and scoring rules. Automated emails notify users of new matches, results, and prediction reminders.

## Component Architecture

```
src/
├── app/
│   ├── (app)/              # Authenticated route group
│   │   ├── dashboard/      # Stats + upcoming matches overview
│   │   ├── matches/        # Match list + [matchId] prediction form
│   │   ├── predictions/    # User prediction history (tabbed by group)
│   │   ├── leaderboard/    # Ranked table with period + group filters (General/default group listed first and selected by default)
│   │   ├── champion/       # Champion Bonus — pick view (OPEN) / reveal view (LOCKED); hidden from nav, reachable by URL
│   │   ├── seasons/        # Season list + standings (public read view)
│   │   └── admin/          # Admin panel
│   │       ├── groups/     # Group management + membership
│   │       ├── leagues/    # League fetch + activation
│   │       ├── matches/    # Fixture fetch + manual override
│   │       ├── results/    # Manual result entry
│   │       ├── scoring/    # Scoring rule editor
│   │       ├── teams/      # Team sync + activation
│   │       ├── seasons/    # Season lifecycle + ChampionBonusAdminPanel (per season card)
│   │       └── users/      # User create + edit
│   ├── api/
│   │   ├── health/         # GET liveness check (no auth)
│   │   ├── auth/           # NextAuth catch-all handler
│   │   ├── groups/         # GET user's groups
│   │   ├── leagues/        # GET active leagues
│   │   ├── matches/        # GET list + GET single match
│   │   │   └── [matchId]/  # group-predictions/ GET group's picks; form/ GET each team's last 5 games side by side; live/ GET in-play score (30s cached)
│   │   ├── predictions/    # GET history, POST submit; stats/ GET streak + badge summary
│   │   ├── leaderboard/    # GET ranked aggregation
│   │   │   ├── live/       # GET live group standing (provisional in-play points + rank movement) — consumed by the match page's Group Comparison
│   │   │   └── user-predictions/ # GET a user's scored history (active season only, with odds)
│   │   ├── champion-bonus/   # GET user state; pick/ POST set pick
│   │   ├── seasons/          # GET public seasons (ACTIVE + ENDED); [id]/ GET season + standings
│   │   ├── admin/
│   │   │   ├── groups/     # CRUD groups + membership
│   │   │   ├── leagues/    # Fetch + activate leagues
│   │   │   ├── matches/    # Fetch + paginate fixtures
│   │   │   ├── results/    # POST manual results; [matchId]/ POST override, calculate/ POST rescoring
│   │   │   ├── scoring-rules/  # GET + PATCH rules
│   │   │   ├── recalculate/    # POST recalculate all scores (+ Champion Bonus safety-net recompute)
│   │   │   ├── teams/      # Sync + activate teams
│   │   │   ├── test-email/     # POST send test email to self
│   │   │   ├── test-notification/ # POST send push notification to users/all
│   │   │   ├── notifications/devices/ # GET list FCM tokens for a user
│   │   │   ├── calculate-champions/   # POST award group_champion badges
│   │   │   ├── seasons/     # GET all seasons (any status), POST create (DRAFT)
│   │   │   │   └── [id]/    # activate/ POST DRAFT→ACTIVE + retro-assign; end/ POST ACTIVE→ENDED + record standings; preview/ GET live champion preview; retro-assign/ POST backfill matches; champion-bonus/ GET/POST/PATCH/DELETE config, lock/ POST lock picks
│   │   │   └── users/          # CRUD users
│   │   ├── cron/
│   │   │   ├── fetch-matches     # QStash schedule, Thu 8 PM Cairo local — fetch upcoming fixtures
│   │   │   ├── fetch-results     # Unscheduled — safety-net result pass, results normally come from the live-goal chain
│   │   │   ├── prediction-reminder # Unscheduled (deprecated) — weekly unpredicted-users reminder
│   │   │   ├── daily-reminder    # QStash schedule, daily 09:00 UTC — remind for today's matches
│   │   │   └── db-export         # QStash schedule, daily 09:00 UTC — JSON backup via email
│   │   ├── mobile/           # Parallel route tree with JWT Bearer auth
│   │   │   ├── auth/login/   # POST credential login → signed JWT
│   │   │   ├── matches/      # GET list; [matchId]/ GET detail, group-predictions, form, live, predictions
│   │   │   ├── predictions/  # GET history, POST submit; stats/ GET stats
│   │   │   ├── leaderboard/  # GET ranked; live/ GET live group standing; user-predictions/ GET a user's scored history (active season only)
│   │   │   ├── champion-bonus/  # GET user state; pick/ POST set pick
│   │   │   ├── seasons/      # GET public seasons; [id]/ GET season + standings
│   │   │   ├── groups/       # GET user's groups
│   │   │   ├── leagues/      # GET active leagues
│   │   │   ├── devices/      # POST/DELETE FCM token registration
│   │   │   └── profile/      # GET user profile
│   ├── login/              # Public login page
│   └── layout.tsx          # Root layout (dark mode, Inter font, Toaster)
├── lib/
│   ├── prisma.ts           # Prisma singleton — single source of DB access
│   ├── db.ts               # No-op shim (Mongoose migration artifact — do not use)
│   ├── auth.ts             # NextAuth config — JWT, credentials, role callbacks
│   ├── mobile-auth.ts      # JWT sign/verify for mobile clients
│   ├── football/           # Football external service layer
│   │   ├── service.ts      # Public API — all callers import from here — user-facing reads (fixture/standings/form) use a 10s timeout + circuit breaker (opens 60s after 3 failures), so a provider outage only disables live scores/standings/form
│   │   ├── factory.ts      # Provider factory (reads FOOTBALL_PROVIDER env var)
│   │   ├── types.ts        # Normalized types (incl. APIMatchEvent) + IFootballProvider interface + mapFixtureStatus
│   │   └── providers/
│   │       ├── football-data.ts  # football-data.org v4 implementation (default)
│   │       ├── api-football.ts   # API-Football (RapidAPI) alternative — activate via FOOTBALL_PROVIDER=api-football
│   │       ├── thesportsdb.ts     # TheSportsDB v2 alternative — activate via FOOTBALL_PROVIDER=thesportsdb (requires paid THESPORTSDB_API_KEY)
│   │       └── mock.ts           # In-memory provider for tests/local dev — FOOTBALL_PROVIDER=mock, setMockFixtures()/clearMock()
│   ├── scoring-engine.ts   # calculateScore() — only place scoring logic lives
│   ├── odds.ts             # calcMatchOdds(), calcFinalScore(), lockMatchOdds(), getLiveMatchOdds()
│   ├── feature-flags.ts    # ODDS_FEATURE_ENABLED — global kill switch, no server-only imports (safe for client components too)
│   ├── utils.ts            # formatKickoff(), isMatchLocked(), getWinner()
│   ├── validation.ts       # ValidationError + requireString()/requireDate()/requireOneOf() — thrown, caught by withErrorHandling()
│   ├── api-handler.ts      # withErrorHandling() — shared route try/catch: ValidationError → 400, else logged + generic 500
│   ├── query-params.ts     # parseLeaderboardQuery() — shared leagueId/groupId/from/to searchParams parsing
│   ├── leaderboard.ts      # Leaderboard aggregation logic
│   ├── matches-processor.ts  # fetchAndInsertMatches(), getWeeklyFetchWindow(), fetchThisWeekFixtures(), fetchNextMonthFixtures(), createCustomMatch(), notifyUsersOfNewMatches(), buildReminderOnlyNotices() (fetch-matches cron + admin/matches)
│   ├── results-processor.ts  # Result update + scoring (fetch-results cron + admin)
│   ├── standings.ts        # TeamStanding cache + football-data.org standings fetch
│   ├── client-api.ts       # Typed fetch helpers for client components
│   ├── email.ts            # Nodemailer (Gmail) — new-matches, results, reminders
│   ├── services/           # Service layer — all DB query logic lives here
│   │   ├── match-service.ts        # getMatches(), getMatchById(), getAdjacentMatches()
│   │   ├── prediction-service.ts   # getUserPredictions(), upsertPrediction(), getUserPredictionHistory()
│   │   ├── leaderboard-service.ts  # getLeaderboard()
│   │   ├── live-standing-service.ts # getLiveGroupStanding() — leaderboard + provisional in-play points + movement
│   │   ├── group-service.ts        # getUserGroups()
│   │   ├── league-service.ts       # getActiveLeagues()
│   │   ├── user-service.ts         # getAllUsers(), createUser(), updateUser(), checkEmailExists()
│   │   ├── team-service.ts         # getByLeagueId(), syncTeamWithLeague(), deleteOrphansForLeague()
│   │   ├── scoring-rule-service.ts # getAll(), update() — scoring rule CRUD
│   │   ├── device-service.ts       # FCM token CRUD (getAll, create, upsert, remove, removeMany)
│   │   ├── streak-badge-service.ts # updateStreaksAndBadges(), awardAllTimeGroupChampions()
│   │   ├── champion-bonus-service.ts # enable/updateTeams/lock/cancel, getAdminState/getUserState, setPick, processFinishedMatch, recomputeSeason
│   │   └── season-service.ts # getActiveSeason/getAllSeasons/getPublicSeasons, createSeason, activateSeason, endSeason, retroAssign, getChampionPreview
│   ├── repositories/       # Thin Prisma wrappers — called by services, not route handlers
│   │   ├── match-repository.ts, prediction-repository.ts, league-repository.ts
│   │   ├── team-repository.ts, team-league-repository.ts, group-repository.ts
│   │   ├── group-member-repository.ts, user-repository.ts, device-repository.ts
│   │   ├── scoring-rule-repository.ts, team-standing-repository.ts, season-repository.ts
│   │   ├── champion-bonus-repository.ts  # config/teams/picks/awards CRUD + getBonusStats() raw SQL
│   │   └── system-repository.ts   # Cross-model raw SQL helpers
│   └── export/
│       ├── config.ts       # Export output dir + Gmail recipients
│       ├── job.ts          # runExportJob() — serialize → gzip → email
│       ├── serializer.ts   # Prisma → JSON dump with BigInt/Date handling
│       └── email.ts        # Export notification + alert email templates
├── models/                 # TypeScript interfaces + serializeMatch() (not Mongoose)
│   ├── Match.ts            # IMatch + serializeMatch()
│   ├── League.ts, Team.ts, User.ts, Prediction.ts, ScoringRule.ts
├── components/
│   ├── KickoffTime.tsx     # Client-side kickoff display with live lock detection
│   ├── LiveLockIcon.tsx    # Animated lock icon for ongoing matches
│   ├── Navbar.tsx          # Bottom nav (mobile) / top nav (desktop); Matches badge = unpredicted upcoming matches (GET /api/matches?status=scheduled, refetched per navigation, hidden for admins)
│   ├── SessionProvider.tsx # NextAuth client wrapper
│   └── ui/                 # shadcn/ui primitives
├── types/
│   └── index.ts            # Shared TypeScript types (SerializedMatch etc.)
└── proxy.ts                # Route protection — wraps auth() from NextAuth
```

## Service Layer Architecture

All DB query logic lives in `src/lib/services/`. Route handlers (both `/api/*` and `/api/mobile/*`) are controllers that do exactly three things: **authenticate → call service → serialize response**.

```
                   Web request                Mobile request
                        │                          │
              GET /api/matches            GET /api/mobile/matches
                        │                          │
               auth() [NextAuth]        getMobileSession() [JWT Bearer]
                        │                          │
                        └──────────┬───────────────┘
                                   │
                          matchService.getMatches()
                                   │
                        ┌──────────┴──────────┐
                        │   prisma queries     │
                        │   standings fetch    │
                        │   prediction lookup  │
                        └──────────┬──────────┘
                                   │
                   ┌───────────────┴───────────────┐
                   │                               │
          serializeMatch()              serializeMatchForMobile()
          (web response)                  (mobile response)
```

**Service catalogue:**

| Service | Key Methods | Used by |
|---|---|---|
| `match-service.ts` | `getMatches()`, `getMatchById()` (pass `withAdjacent: true` for prev/next links; the live-poll routes don't), `getAdjacentMatches()`, `getAdminMatches()` (paginated list + computed odds/vote pool, no raw Prisma in the route) | `/api/matches`, `/api/mobile/matches`, `/api/admin/matches` |
| `prediction-service.ts` | `getUserPredictions()`, `upsertPrediction()`, `getUserPredictionHistory()` (supports `seasonId` filter; returns `baseScore`, `outcomeOdds`, locked `matchOdds`) | `/api/predictions`, `/api/mobile/predictions`, leaderboard routes |
| `leaderboard-service.ts` | `getLeaderboard()` | `/api/leaderboard`, `/api/mobile/leaderboard` |
| `live-standing-service.ts` | `getLiveGroupStanding()` — base leaderboard + provisional points from in-play matches (live scores via `fetchFixtureById` 30s cache), rank movement `up`/`down`/`same`; `getLivePredictionPoints()` — one user's provisional points for one match at the current score (shared `provisionalPoints()` helper, so both figures always agree) | `/api/leaderboard/live`, `/api/mobile/leaderboard/live`, `/api/matches/[matchId]/live`, `/api/mobile/matches/[matchId]/live` |
| `group-service.ts` | `getUserGroups()` | `/api/groups`, `/api/mobile/groups` |
| `league-service.ts` | `getActiveLeagues()` | `/api/leagues`, `/api/mobile/leagues` |
| `user-service.ts` | `getAllUsers()`, `createUser()`, `updateUser()`, `checkEmailExists()` | `/api/admin/users`, auth |
| `team-service.ts` | `getByLeagueId()`, `syncTeamWithLeague()`, `deleteOrphansForLeague()`, `getActiveTeamsByLeagueMap()` | `/api/admin/teams`, fixture processor |
| `scoring-rule-service.ts` | `getAll()`, `update()` | `/api/admin/scoring-rules` |
| `device-service.ts` | `getAll()`, `create()`, `upsert()`, `remove()`, `removeMany()` | `/api/mobile/devices`, `/api/admin/notifications/devices`, push notifications |
| `streak-badge-service.ts` | `updateStreaksAndBadges()`, `awardAllTimeGroupChampions()` | `results-processor.ts`, `/api/admin/calculate-champions` |
| `champion-bonus-service.ts` | `enable()`/`updateTeams()`/`lock()`/`cancel()`, `getAdminState()`/`getUserState()`, `setPick()`, `processFinishedMatch()`, `recomputeSeason()` | `/api/champion-bonus`, `/api/mobile/champion-bonus`, `/api/admin/seasons/[id]/champion-bonus` |
| `season-service.ts` | `getActiveSeason()`, `getAllSeasons()`, `getPublicSeasons()`, `getSeasonWithStandings()`, `createSeason()`, `activateSeason()` (DRAFT→ACTIVE + retro-assign), `endSeason()` (ACTIVE→ENDED + records `SeasonStanding` + awards season badges), `retroAssign()`, `getChampionPreview()` | `/api/seasons`, `/api/mobile/seasons`, `/api/admin/seasons` |

Services return neutral data (raw Prisma models + derived fields). Serialization is always the route handler's responsibility.

Services call repositories (`src/lib/repositories/`), not Prisma directly. Route handlers call services, never repositories.

## Native Mobile Apps

The mobile clients are two native codebases under `native/`: `ios/` (SwiftUI, XcodeGen, Firebase Messaging via SPM) and `android/` (Jetpack Compose, Gradle Kotlin DSL, OkHttp + kotlinx.serialization). Both consume the unchanged `/api/mobile/*` routes below, share the bundle ID / package `com.maamoun.footballpredictions`, and are kept equivalent by: mirrored folder/type names, generated design tokens (`native/design-tokens`), shared contract fixtures decoded by both test suites (`native/contract/fixtures`), `native/PARITY.md`, and the `native-checks.yml` CI guard. The legacy Expo app in `mobile/` stays until cutover. Details: `docs/NATIVE_MOBILE_GUIDE.md`.

**Home-screen widgets (native only, no API change):** both apps show a "Next match" widget (next open match + your pick, all-time rank, missing-picks count). The app writes a small `WidgetSnapshot` (iOS: App Group `UserDefaults`; Android: `SharedPreferences`) whenever it loads Matches or the unfiltered all-time Leaderboard and clears it on sign-out; the widget reads only that snapshot and never calls the API. Taps deep-link through the same destination routing as push taps (`NotificationDestination`, now including `Leaders`). Code: `native/ios/FootballPredictionsWidget`, `native/ios/FootballPredictions/{Shared,Core/Widget}`, `native/android/…/widget`. The web has no equivalent (no home-screen widget surface).

## Mobile API Layer

The mobile app (React Native / Expo) calls a parallel route tree `/api/mobile/*` that uses JWT Bearer authentication instead of NextAuth cookies. Both trees share the same service layer and database.

```
Web browser                              Mobile app
     │                                       │
NextAuth session (httpOnly cookie)    JWT Bearer token (SecureStore)
     │                                       │
/api/matches                         /api/mobile/matches
/api/predictions                     /api/mobile/predictions
/api/leaderboard                     /api/mobile/leaderboard
/api/groups                          /api/mobile/groups
/api/leagues                         /api/mobile/leagues
/api/seasons                         /api/mobile/seasons
     │                                       │
     └──────────────┬────────────────────────┘
                    │
             lib/services/*  (shared)
                    │
             PostgreSQL (shared)
```

Mobile-specific routes additionally exist for:
- `POST /api/mobile/auth/login` — credential login returning a signed JWT
- `POST/DELETE /api/mobile/devices` — FCM push token registration
- `GET /api/mobile/profile` — user profile

## Primary Request Flow — Submit Prediction

```
User → matches/[matchId] page
  → fetch /api/matches/[matchId]
      → auth() check
      → matchService.getMatchById(id, { userId, isAdmin, withAdjacent: true })
          → prisma.match.findUnique
          → prisma.prediction.findFirst
          → getStandingsMap()
          → getAdjacentMatches() (prev/next by kickoff)
      → serializeMatch() + serializeAdjacentMatch() + shape allPredictions
  → prev/next buttons (and ←/→ keys on web) router.replace() to the neighbouring match
  → user adjusts scores with +/- buttons
  → POST /api/predictions (on success: "Saved" toast, stay on the match — same on web and both native apps)
      → auth() check
      → predictionService.upsertPrediction(userId, matchId, homeScore, awayScore)
          → prisma.match.findUnique (existence + lock check)
          → isMatchLocked(match.kickoffTime)
          → prisma.prediction.upsert (unique: userId+matchId)
  → toast success → redirect /matches
```

## Scoring Engine (`src/lib/scoring-engine.ts`)

Rules loaded from `ScoringRule` table. Two evaluation tracks:

```
Prediction + Result
       │
       ├─ correct_winner  ──────────────────────► +2 pts (independent)
       │
       └─ tiered (mutually exclusive, highest wins)
              │
              ├─ exact_score?      ──────────────► +5 pts
              │    │ no
              ├─ score_difference? ──────────────► +3 pts
              │    │ no
              └─ one_team_score?   ──────────────► +1 pt
```

Max possible per match: **7 points** (correct_winner + exact_score).

## Result Fetching Flow

```
fetch-matches cron runs
    │
    └─ inserts new matches into DB
```

## Cron Job Flows

**fetch-matches** (QStash schedule, Thursday 8 PM Cairo local):
1. Load all active leagues
2. For each: call football-data.org `/competitions/{id}/matches?dateFrom=…&dateTo=…` over `getWeeklyFetchWindow()` — today + the next 7 days (8 days inclusive), so the Thursday run covers Thursday → next Thursday
3. Filter fixtures to those that are eligible — a fixture is kept when either:
   - one of its teams is an **active** (prediction) team in the league, or
   - at least **one user has selected both of its teams** on the Reminders page
     (`getReminderPairsByLeagueMap()` in `src/lib/services/reminder-service.ts`).
     Admin-enabling a team for reminders (`TeamLeague.reminderEnabled`) only makes it
     selectable — it does not by itself cause its fixtures to be ingested, so enabling
     a whole league does not flood the DB with every fixture.
   Reminder-only fixtures are inserted with `predictionsEnabled = false`.
4. Check `externalId` existence, then `createMany()` — never overwrites existing
5. Send "new matches" email to each user with `notificationEmail` set (prediction-enabled matches only)
6. Send the admin cron-summary email (`sendFetchMatchesCronEmail`), which includes a "Reminder-only games" section — for each fetched match with `predictionsEnabled: false`, `buildReminderOnlyNotices()` resolves and lists the users who selected both teams for reminders
7. Returns `{ inserted, skipped, errors }`

**fetch-results** (unscheduled — no QStash schedule or cron trigger; kept only as a manually-invoked safety net):
1. Queries any match with `kickoffTime < now` and `status NOT IN (finished, cancelled)`
2. Groups by league — one football-data.org API call per league
3. Updates finished matches: `status`, `resultHomeScore`, `resultAwayScore`, `resultWinner`
4. Scores predictions via `calculateScore()`, marks `scoresProcessed = true`
5. Sends results email to affected users
6. Refreshes league standings

In normal operation this same logic runs per-match, near-real-time, via `processFinishedMatchRealtime()` inside the live-goal QStash chain (see "Live Goal Notifications" below) — that's the actual result-fetching path in production.

**prediction-reminder** (unscheduled/deprecated — route still exists, nothing calls it):
1. Find all scheduled matches in the current week with kickoff in the future
2. For each user: find matches without a prediction
3. Send reminder email if any unpredicted matches remain

**daily-reminder** (QStash schedule, daily 09:00 UTC):
1. Find all scheduled, prediction-enabled matches kicking off in the next 24 hours (reminder-only fixtures with `predictionsEnabled = false` are excluded — they can't be predicted, so they would flag every user as missing a prediction)
2. For each user: find today's matches without a prediction
3. Send urgent reminder email if any unpredicted matches remain
4. No-ops cleanly if there are no matches today — this is what makes a fixed daily schedule correct for "remind only on days with a match"

**db-export** (QStash schedule, daily 09:00 UTC):
1. Serialize all Prisma tables to JSON
2. Gzip if over threshold
3. Email export file to configured recipients (admin)

## Live Goal Notifications

Vercel cron can't run per-resource dynamic schedules (jobs are static, declared in `vercel.json` at deploy time, and Hobby caps invocation frequency). Instead, each match gets its own **self-chaining QStash schedule**, registered when the match row is inserted:

```
fetchAndInsertMatches() inserts new fixtures
    │
    └─ registerLiveGoalChain() — publishes one QStash message,
       notBefore = kickoffTime + KICKOFF_GRACE_SECONDS (1 min),
       body = { matchId: externalId, tick: kickoffTimeUnix + KICKOFF_GRACE_SECONDS }
                        │
                        ▼
   QStash delivers → POST /api/webhooks/qstash/live-goals
   (Upstash-Signature verified against QSTASH_CURRENT/NEXT_SIGNING_KEY)
                        │
                        ▼
              processLiveGoalTick(externalId, tick)
    │
    ├─ fetchFixtureById() (30s-cached, ADR-11)
    │
    ├─ status finished/postponed/cancelled → update Match.status, stop (no rearm)
    ├─ status scheduled (delayed kickoff)   → rearm in PRE_KICKOFF_POLL_SECONDS
    └─ status live:
         ├─ compare-and-swap Match.liveHomeScore/liveAwayScore against the
         │  fetched goals (guards against QStash's at-least-once delivery
         │  double-firing the same tick and sending a duplicate push)
         ├─ if this is the first tick to see Match.status flip to 'live'
         │  (same CAS claim) → sendPushToUsers() "Kick-off!" to that match's
         │  predictors (data.type = 'match_started')
         ├─ if score advanced → sendPushToUsers() to that match's predictors,
         │  title "GOAL! <team>", body is the score line only
         │  (data.type = 'goal')
         ├─ if score decreased (goal disallowed, e.g. VAR) → sendPushToUsers()
         │  "Goal disallowed" with the corrected score line
         │  (data.type = 'goal_disallowed')
         └─ rearm: LIVE_POLL_INTERVAL_SECONDS (1.5 min), or
                   HALF_TIME_POLL_SECONDS (10 min) during HT
```

The chain's first tick is scheduled `KICKOFF_GRACE_SECONDS` (1 min, config in `src/lib/live-goal-config.ts`) after `kickoffTime` rather than exactly at kickoff, giving the provider a moment to flip the fixture to `live` so the first poll isn't wasted on a still-`scheduled` status.

Each rearm publishes a new QStash message with a deterministic `deduplicationId` derived from the *canonical* schedule tick (not wall-clock time), so a QStash retry of the same invocation can't fork a duplicate parallel chain. A per-match jitter (`externalId % 30` seconds) is applied only to the delivery time, not the canonical schedule, to spread matches that kick off simultaneously across QStash's parallelism pool without the offset compounding over the chain's lifetime. A hard cap (`MAX_CHAIN_HOURS`, config in `src/lib/live-goal-config.ts`) stops the chain if a match never reports `finished`.

The mobile app routes `goal`, `goal_disallowed` and `match_started` push notifications to that match's detail screen (`src/notifications/route-for-notification.ts`).

Admin test hook: `POST /api/admin/live-goals/test` (Admin → Notifications page) publishes one immediate tick for a chosen match, exercising the full pipeline without waiting for kickoff.

Key files: `src/lib/live-goal-config.ts` (tunable constants), `src/lib/qstash.ts` (Client/Receiver singletons), `src/lib/live-goal-service.ts` (tick logic + chain registration), `src/app/api/webhooks/qstash/live-goals/route.ts`.

## Match TV Channels

Match detail (web, iOS, Android) shows a "Where to watch" card: TV channels and streaming services grouped by country. All countries are accepted; channels are filtered by name with `isWantedChannel()` in `src/lib/match-channel-countries.ts` (Arena, Tring, Polsat, Eleven; SuperSport only when the name says Albania; Canal+ only when it says Polska; beIN only when it says MENA). The same rules give each channel its satellite (`channelSatellite()`: Eutelsat 16 for Arena, Tring and SuperSport; Hotbird for Canal+, Polsat and Eleven; Nilesat for beIN), derived when read, not stored, and returned as `satellites` (by channel name) in each country group.

```
fetchAndInsertMatches (cron fetch-matches + admin fetch) saves matches
   ├─▶ dispatchMatchChannelFetch ──(fire-and-forget POST, waits ≤3 s)──▶ POST /api/cron/match-channels
   │                                   202 at once; after(): sequential lookups, own 300 s function limit ─┐
   └─▶ registerMatchChannelJobs ──▶ QStash (kickoff-24h, kickoff-3h)                                        │
                         POST /api/webhooks/qstash/match-channels                                           │
                                       │ refreshMatchChannelsByExternalId ◀─────────────────────────────────┘
                                       ▼
                      services/channels-api (Render)  ──▶ wheretowatchsports.tv (robots.txt honoured, 1 request / 3 s, cached)
                                       │ { status, channels[] }
                                       ▼
                MatchChannelRepository.replaceForMatch  (only on ok + non-empty)
```

- **First fetch**: once all leagues are saved, `fetchAndInsertMatches()` — used by both the `fetch-matches` cron and the admin fetch actions — calls `dispatchTomorrowsMatchChannelFetch()` (`src/lib/match-channel-dispatch.ts`) for all of tomorrow's matches (Cairo date), a fire-and-forget POST to `/api/cron/match-channels` that waits at most 3 s. That endpoint (`maxDuration = 300`) answers `202` immediately and does the channels-API lookups one at a time in `after()`, within its own invocation, so a slow channels API cannot time out the fetch run. Dispatch failures are logged and never fail the run; matches the endpoint does not reach are covered by the QStash refreshes.
- **Read path**: `getMatchById()` → `getMatchChannels()` reads the table only; user-facing routes never call the channels API.
- **Safety**: `blocked`, `not_found`, empty or failed fetches delete nothing. A scheduling failure never fails a match insert. A challenge page, 403/429/503 or robots.txt disallow is reported as `blocked` — the service never works around it.
- **Off switch**: unset `CHANNELS_API_URL` / `CHANNELS_API_SECRET` and nothing is scheduled or fetched.
- **Matching** (`services/channels-api/src/match.ts`): both team names must match after normalisation + alias table (e.g. the source's "Inter Milan" / "Sporting Lisbon" vs football-data.org's names), and kick-off must be within 15 minutes in UTC (the source's `<time datetime>` is UTC).
- **Parsing** (`services/channels-api/src/parse.ts`): the service finds the fixture on the source's listing pages (`/football/` and the day tabs from `nav.date-nav`, cached 10 min), then reads that fixture's match page (`a.fixture-detail-channel`, country from the flag's `alt`), because listing cards can carry no channels. The card's `span.channel-tag[data-ch-country]` entries are the fallback. Radio and highlights entries are dropped. The source only lists the next ~4 days, so later matches return `not_found` until they come into range.
- **Daily fetch**: `GET /api/cron/fetch-channels` (QStash schedule `predictions-fetch-channels`, 08:00 UTC) refreshes all of tomorrow's matches (Cairo date), through the same fire-and-forget path as `fetch-matches`.
- **Emails**: after a batch, `/api/cron/match-channels` mails the admin the channels added per match (`sendMatchChannelsCronEmail`). The `fetch-matches` cron instead looks up tomorrow's channels itself, after its response, and lists them in its own email. The single-match QStash refreshes send no mail.
- Key files: `src/lib/services/match-channel-service.ts`, `src/lib/match-channel-scheduler.ts`, `src/lib/repositories/match-channel-repository.ts`, `src/app/api/webhooks/qstash/match-channels/route.ts`, `services/channels-api/`. `services/` is excluded from the root `tsconfig.json` and ESLint so the Vercel build ignores it.

## Match Kickoff Reminders

Saving reminder selections (web or mobile) commits the preferences, then publishes
one QStash refresh job per selected league. The signed
`/api/webhooks/qstash/reminder-fixtures` callback fetches today through the next six
days using the same eligibility filter as the weekly cron, with new-match
broadcasts disabled. This covers selections made after the weekly fetch. Fetch or
reminder-scheduling failures return HTTP 500. Only newly inserted fixtures publish
match reminders, for both prediction and reminder-only games; repeated fetches
skip scheduling existing fixtures. A failed initial reminder publish therefore
requires separate recovery; re-fetching an existing match does not requeue it.
If publishing the refresh job fails, the save response explicitly
asks the user to save again (the preferences have already been persisted).

Two one-shot QStash messages are scheduled per fixture: 60 minutes before kickoff and at kickoff (each is skipped if its scheduled time has already passed). The signed webhook calls `sendMatchKickoffReminder(externalId, kind)`; missing or non-scheduled matches are skipped.

Recipients are resolved at delivery time:

- **Prediction-game 60-minute reminders** (`predictionsEnabled = true`, `kind = 'before'`) email all users with a notification email and independently push all users with registered devices. Team selections are not required.
- **Reminder-only fixtures and all kickoff-time alerts** require the user to have selected both teams in the league (`getReminderRecipientIds()`). No matching selections returns `no_subscribers`.

Whether the user has already submitted a prediction is ignored. Older queued messages without `kind` default to `before` and retain the prediction-game broadcast behavior.

No re-arming — each of the two messages fires exactly once per match. A `flowControl` key (`match-reminders`, parallelism 3) keeps several fixtures sharing the same kickoff slot from all firing their full email/push broadcast in the same instant.

**Delay limit**: QStash rejects delays over 7 days. Live-goal, reminder and channel jobs are all published through `publishAt()` (`src/lib/qstash-defer.ts`): a job more than 6 days ahead becomes a relay to `/api/webhooks/qstash/deferred`, which schedules it later. `scripts/backfill-match-jobs.ts` is a one-off for jobs rejected before this existed.

Key files: `src/lib/match-reminder-service.ts` (scheduling + reminder logic), `src/app/api/webhooks/qstash/match-reminder/route.ts`, `sendKickoffReminderEmail()` in `src/lib/email.ts`. Mobile push type `match_reminder` (like `goal`) routes straight to that match's detail screen via `data.matchId`, falling back to the Matches tab if `matchId` is missing (`NotificationRouter` in `native/ios/…/Core/Push/` and `native/android/…/core/push/`).

**Admin overview**: `GET /api/admin/reminders` (`ReminderService.getAllUserReminderSelections()`) lists every user and the teams they've selected for reminders. Surfaced as a "Reminders" tab/page on both the web admin (`src/app/(app)/admin/reminders/page.tsx`) and the native `ios-admin` app (`RemindersView` in `ios-admin/Sources/PeopleViews.swift`) — read-only; users manage their own selections at `/reminders`, admins toggle which teams are reminder-eligible at all via the existing `PATCH /api/admin/reminders` (`TeamLeague.reminderEnabled`, exposed on the admin Teams page).

## API Logging (Axiom)

`src/lib/logger.ts` still writes JSON lines to `console`. Only `api.request` events are also queued in `src/lib/logging/transport.ts` when `AXIOM_TOKEN` is set (nothing is sent otherwise). Everything else (football providers, crons, services, unhandled-error lines) stays in the console and never reaches Axiom. `AxiomTransport` POSTs batches to `${AXIOM_URL:-https://api.axiom.co}/v1/datasets/${AXIOM_DATASET:-predictions-api}/ingest` (or `/v1/ingest/{dataset}` when `AXIOM_URL` is an `*.edge.axiom.co` host, e.g. the EU region); send failures go to `console` only, never back into the queue.

`withApiLogging(routeName, handler)` (`src/lib/logging/with-api-logging.ts`) wraps `withErrorHandling` and emits one `api.request` event per non-GET call (GET requests are not logged to Axiom): `requestId`, `user` (`id`/`name`/`role`, never email), `platform`, `method`, `path`, `query`, `status`, `durationMs`, `requestBody`, `responseBody`, `truncated`, `error`. Bodies are read from clones, redacted (`src/lib/logging/redact.ts`), stored as JSON **strings** (not nested objects, to protect Axiom's column limit) and cut at 16 KB. The batch is flushed in `after()` so the response is not delayed. Every `route.ts` under `src/app/api` is wrapped (web, mobile, admin, auth, cron, webhooks, health); new routes must be too. `platform` is `web`, `mobile`, or `system` (cron/webhooks/health). The user is resolved from the web session or mobile JWT, from the dedicated admin token on admin paths, and left `null` for cron, webhooks, health and `/api/auth/*`. Nested `withErrorHandling` in admin routes was replaced by `withApiLogging`, which includes it. Plan: `docs/plans/API_LOGGING_PLAN.md`.

## Technology Stack

| Component | Package | Version | Purpose |
|---|---|---|---|
| Framework | next | 16.2.1 | App Router, RSC, API routes |
| Language | typescript | 5.x | Type safety |
| Auth | next-auth | 5.0.0-beta.30 | JWT sessions, credentials provider |
| ORM | prisma | 6.19.3 | PostgreSQL schema + migrations |
| Passwords | bcryptjs | 3.0.3 | Password hashing (cost 12) |
| Email | nodemailer | — | Gmail SMTP for notifications |
| UI | tailwindcss | 4.x | Utility-first CSS |
| Components | shadcn/ui (radix-ui) | — | Accessible UI primitives |
| Icons | lucide-react | 0.577.0 | Icon set |
| Dates | date-fns | 4.1.0 | UTC/CLT conversion, formatting |
| Toast | sonner | 2.0.7 | Notifications |

## Architecture Decision Records

### ADR-1: NextAuth v5 JWT over database sessions
**Decision**: Use JWT session strategy, not database sessions.
**Rationale**: Vercel serverless functions are stateless. Database sessions require an extra DB read on every request. JWT avoids this while still allowing role-based access via token claims.

### ADR-2: Existence-check + createMany for match inserts
**Decision**: Check `externalId` existence first, then `createMany()` — no upsert.
**Rationale**: Prisma lacks MongoDB's `$setOnInsert` semantics. A naive upsert would overwrite admin-edited fields (status, result). The existence check ensures only genuinely new fixtures are inserted.

### ADR-3: Tiered scoring (mutually exclusive)
**Decision**: exact_score > score_difference > one_team_score are mutually exclusive.
**Rationale**: These three rules measure overlapping aspects of score accuracy. Allowing all simultaneously would unfairly reward lucky partial guesses alongside exact matches.

### ADR-4: Admin creates all accounts
**Decision**: No self-registration — admin creates accounts for friends.
**Rationale**: Private group app. Closed registration prevents spam and keeps the leaderboard meaningful.

### ADR-5: Migrated from MongoDB/Mongoose to PostgreSQL/Prisma
**Decision**: Replace Mongoose ODM with Prisma + PostgreSQL.
**Rationale**: Relational integrity (foreign keys, cascades) better fits the prediction/match/user model. Free tiers on Supabase and Neon are production-grade. `src/lib/db.ts` is a no-op shim kept for import compatibility — never call `connectDB()`.

### ADR-6: Migrated from API-Football (RapidAPI) to football-data.org v4
**Decision**: Replace RapidAPI/API-Football with football-data.org v4 directly.
**Rationale**: Eliminates RapidAPI middleman and billing. football-data.org free tier provides 10 req/min which is sufficient for cron-based fetching. Public interface (`APIFixture`, `APILeague`, etc.) is unchanged — only the internal HTTP client changed.

### ADR-7: notificationEmail separate from login email
**Decision**: Users have an optional `notificationEmail` field distinct from `email`.
**Rationale**: Some users log in with a work email but prefer notifications to a personal address. Decoupling the two avoids forcing users to change their login credential.

### ADR-8: Repository layer between services and Prisma
**Decision**: Introduce `src/lib/repositories/` as thin wrappers around Prisma CRUD operations. Services call repositories; route handlers call services.
**Rationale**: Keeps query construction (where/select/include) out of service business logic, making each layer independently testable and swappable.

### ADR-9: Service layer between route handlers and the database
**Decision**: All Prisma queries live in `src/lib/services/`. Route handlers do only: authenticate → call service → serialize.
**Rationale**: Before this, `/api/matches` and `/api/mobile/matches` duplicated identical DB query logic, differing only in the auth check. Any business change (new filter, new field, DB query fix) had to be applied in two places and could drift. The service layer makes both route trees call the same method. Serialization (`serializeMatch` vs `serializeMatchForMobile`) stays in the route handler because the two clients genuinely need different response shapes.

### ADR-10: Football provider abstraction layer
**Decision**: Introduce `src/lib/football/` — a provider interface (`IFootballProvider`), a factory (`factory.ts`), and a thin service layer (`service.ts`). All callers import from `service.ts`; provider implementations live under `providers/`.
**Rationale**: Previously `football-api.ts` was the single hardwired football-data.org client. Switching providers (e.g. to API-Football or OpenLigaDB) required modifying the client and verifying every caller still worked. With the abstraction: define `IFootballProvider`, implement it for the new provider, add one `case` in `factory.ts`, set `FOOTBALL_PROVIDER` in the environment — `service.ts` and all 6 callers remain unchanged. The normalized types (`APIFixture`, `APILeague`, etc.) in `types.ts` are the stable contract regardless of provider.

### ADR-11: 30s shared cache on `fetchFixtureById` for live-score polling
**Decision**: `service.ts#fetchFixtureById()` caches the in-flight/resolved promise per `fixtureId` for 30 seconds (module-level `Map`, evicted on failure) before delegating to the provider.
**Rationale**: The live-score feature (`/api/matches/[matchId]/live`, `/api/mobile/matches/[matchId]/live`) originally called `https://api.football-data.org` directly from the route handler, bypassing the provider abstraction and polling once per open match page every 60s with zero rate-limit protection. Free-tier providers cap requests at ~10/min shared across the whole app (cron jobs included), so a live match with just a few concurrent viewers could exhaust the budget and start failing with 429s. Routing through `fetchFixtureById()` with a shared 30s cache means N viewers of the same live match cost one upstream call per cache window, not N calls — consistent with how `getStandingsMap()` already caches standings.

### ADR-12: Champion Bonus as a separate aggregate, never touching `Prediction.pointsAwarded`
**Decision**: Champion Bonus lives in 4 new tables (`ChampionBonus`, `ChampionBonusTeam`, `ChampionBonusPick`, `ChampionBonusAward`) rather than as fields on `Season` or `Prediction`. Bonus points are computed on read (leaderboard, standings) as a separate additive term, never written into `Prediction.pointsAwarded`.
**Rationale**: `recalculateAllScores()` (`prediction-service.ts`) overwrites `pointsAwarded` for every prediction, and leaderboard accuracy assumes points come only from match scoring — mixing bonus points into that field would make both wrong. `seasonId @unique` on `ChampionBonus` enforces one league per season at the schema level. There is no `CANCELLED` status: cancel is a cascading delete of the whole aggregate (dead configs simply don't exist, so no query path ever needs to filter them out); re-enabling after cancel is a fresh insert.
**Awards are per (team, match), not per (user, match)**: `ChampionBonusAward` has one row per counted game of an allowed team, keyed by `@@unique([championBonusId, teamId, matchId])`. Users' bonus totals join `pick.teamId = award.teamId`, so N users who picked the same team share the same award rows instead of an N×games explosion — the expandable reveal UI reads the breakdown straight from this table, and a correction is a per-team delete+insert, not a per-user rewrite.
**Recompute-from-scratch idempotency**: on every relevant finished/corrected match, the whole ledger for the affected team(s) is rebuilt ordered by `(kickoffTime asc, id asc)`, giving a deterministic `gameNumber` regardless of result arrival order. Double-processing and result corrections are both harmless — the unique constraint plus full rebuild make every mutation idempotent.

### ADR-13: Season lifecycle with frozen final standings, not a live view
**Decision**: `Season` moves through `DRAFT → ACTIVE → ENDED` (`season-service.ts`). Activating retro-assigns any unassigned match with `kickoffTime >= Season.startDate` (`Match.seasonId`, set null on delete). Ending a season computes overall + per-group standings once and writes them to `SeasonStanding` (delete-all + recreate, so re-ending is idempotent), then awards `season_champion` / `season_podium` / `group_season_champion` badges and notifies users by email + push.
**Rationale**: Standings must stay stable for a season after it ends, even as later admin actions (score recalculation, badge changes) touch other data — a live-computed view would let historical results drift. Only one `ACTIVE` season is allowed at a time (enforced in the service, not the schema) since `Match.seasonId` assignment on fetch assumes a single target season. `getChampionPreview()` exposes the same standings computation read-only before the season ends, so admins can sanity-check rankings without side effects.

### ADR-14: Match events (goals/cards) embedded in `APIFixture`, not a separate provider method
**Decision**: `APIFixture` gained an `events: APIMatchEvent[]` field, populated inside `fetchFixtureById()` rather than via a new `IFootballProvider` method. TheSportsDB's implementation calls `/lookuptimeline.php` and maps `Goal`/`Card` timeline entries to `APIMatchEvent` only when the fixture's normalized status is `finished` or `live` (never for `scheduled`, to avoid a wasted request); every other provider (football-data.org, API-Football) always returns `events: []` since they don't expose a per-fixture timeline on the tiers in use.
**Rationale**: Reusing the existing `fetchFixtureById()` call — already the single entry point for `/api/matches/[matchId]/live` and `/api/mobile/matches/[matchId]/live` — meant no new route, no new client-side fetch, and no extra request budget beyond one additional upstream call per cache window (still covered by the existing 30s shared cache, ADR-11). The alternative (a dedicated `fetchMatchEvents()` service method + its own route) would double the request footprint per poll for no benefit, since events are only ever wanted alongside the score. Web renders the result via `MatchEvents.tsx`, mobile via `MatchEventRow.tsx` — both are purely presentational over the same `events` array already present in the live-score response.

### ADR-15: `ODDS_FEATURE_ENABLED` as a single kill switch for the odds multiplier
**Decision**: `src/lib/feature-flags.ts` (mirrored in each native app's `AppConfig`) exports `ODDS_FEATURE_ENABLED = false`. Every call site that builds an `OddsConfig` — `match-service.ts`, `prediction-service.ts`, `live-standing-service.ts`, `results-processor.ts`, `/api/admin/matches`, `/api/admin/results/[matchId]/calculate` — ANDs this flag against the per-season `Season.oddsEnabled` value instead of using `Season.oddsEnabled` directly. Admin UI (`admin/matches`, `SeasonsAdminClient`) gates its odds-related UI on the same flag; the native apps defer the odds explainer UI entirely (`native/PARITY.md`).
**Rationale**: The odds feature needed to be turned off app-wide without touching per-season data (`Season.oddsEnabled`/`oddsMin`/`oddsMax`) or `MatchOdds`/`Prediction.outcomeOdds` rows already persisted — flipping the constant back to `true` fully restores prior behavior with no migration or backfill. A single flag file (no server-only imports, safe for both server code and `"use client"` components) was simpler than threading an env var through every layer, and keeps web/mobile in sync by convention (mobile mirrors the constant since it has no access to the web `lib/` tree). This is a temporary kill switch, not a permanent feature-flag system — there's no admin toggle or per-environment override, just the constant.

### ADR-16: Self-chaining QStash messages for per-match live-goal polling, not a global cron
**Decision**: Live-goal detection uses Upstash QStash's delayed-message API, not Vercel Cron: `registerLiveGoalChain()` publishes one message per newly-inserted match, scheduled for `kickoffTime + KICKOFF_GRACE_SECONDS` (1 min); the webhook handler (`/api/webhooks/qstash/live-goals`) re-publishes itself every `LIVE_POLL_INTERVAL_SECONDS` (1.5 min, longer during HT) until the match reaches a terminal status, at which point it simply stops re-arming. The first tick to observe the fixture as `live` also fires a one-time "match started" push to that match's predictors, gated by the same CAS claim used for goal detection.
**Rationale**: Vercel Cron Jobs are static (declared in `vercel.json` at deploy time) — there is no API to register a new one at runtime per match, and Hobby further restricts invocation frequency. A single global cron polling all live matches every N minutes was considered and rejected: it would run continuously regardless of whether anything is live, whereas a per-match chain only exists for the ~2h a given match is actually in play. QStash's free tier caps at 1,000 messages/day and 10 concurrent in-flight requests account-wide; a per-match jitter (`externalId % 30`s, applied to delivery time only, never compounded into the canonical schedule) spreads simultaneous kickoffs across that concurrency pool. The 1.5-minute cadence (down from an earlier 3-minute default) roughly doubles per-match message volume (~80 messages for a ~2h match vs. ~40 before) — comfortable for normal match volume, but worth watching via the Upstash console on days with many concurrent live matches; see `DEPLOYMENT_GUIDE.md`. The chain's first tick is delayed `KICKOFF_GRACE_SECONDS` past kickoff rather than firing exactly at it, since providers routinely take a short moment to flip a fixture to `live` — polling at the exact kickoff instant would just waste that first tick on a still-`scheduled` status. Idempotency against QStash's at-least-once delivery is handled two ways: a compare-and-swap on `Match.liveHomeScore`/`liveAwayScore` before notifying (so a duplicate tick can't double-push a goal or a match-started notification), and a `deduplicationId` derived from the canonical schedule tick rather than wall-clock time (so a retry of the same invocation can't fork a second parallel chain).

### ADR-17: TheSportsDB `/livescore/{leagueId}` overrides `/lookup/event/{id}` for live status/score
**Decision**: `TheSportsDBProvider.fetchFixtureById()` still calls `/lookup/event/{id}` first (for team/league/venue metadata), but when that call reports the fixture as `live`, a second call to `/livescore/{leagueId}` is made and, if the fixture is found in that feed, its `strStatus`/`intHomeScore`/`intAwayScore` overwrite the values from `/lookup/event`. If the fixture isn't in the livescore feed (e.g. a transient gap), the `/lookup/event` data is kept as-is — no error, no null result.
**Rationale**: `/lookup/event/{id}` was observed lagging real match state by several minutes — confirmed by hand with two `curl` calls at the same moment against the same fixture: `/lookup/event` reported `HT` while `/livescore/{leagueId}` already reported `2H`. This directly caused stale scores in both the `/api/matches/[matchId]/live` polling routes and the QStash live-goal chain's goal-push detection (`live-goal-service.ts`), since both go through this same `fetchFixtureById()`. `/livescore` only lists matches TheSportsDB currently considers live, so it can't replace `/lookup/event` outright (no venue/league metadata, and finished/scheduled fixtures never appear there) — it's used strictly as a fresher overlay for the live case, with the original call's data as the fallback.

### ADR-18: Native apps (SwiftUI + Jetpack Compose) replace React Native
**Decision**: Replace the Expo/React Native app with two plain native apps against the same `/api/mobile/*` API — no shared-code framework, no OpenAPI codegen. Parity is enforced by process and CI (mirrored structure, token generator, contract fixtures, parity matrix + guard) rather than by shared code. Firebase Messaging stays on both platforms so the backend keeps sending through FCM unchanged.
**Rationale**: iOS CI dropped the Expo prebuild/CocoaPods/React Native compile (~22 min) in favour of a Swift + Firebase build; native controls, haptics, Dynamic Type, predictive back and system pull-to-refresh come for free. The app is small (12 screens), so two plain codebases plus a parity system is simpler than a cross-platform layer. Cost: every mobile change is made twice (mitigated by the `/native-parity` workflow). Android release builds now use a proper release keystore, so testers reinstall once.
**Status**: Cutover done — the Expo/React Native app (`mobile/`) and its publish workflows were deleted in October 2026.

### ADR-19: Axiom for API logs, sent straight from the app
**Decision**: Ship structured API logs to Axiom (free tier, 30-day retention) with one batched `fetch` from `logger`, flushed in `after()`. No SDK and no Vercel log drain.
**Rationale**: Vercel runtime logs are short-lived and a log drain needs a paid plan. Axiom's free retention beats the 7-day requirement, and a single transport file means switching providers touches one file. Bodies are stored as strings and redacted before leaving the app.
**Status**: Implemented for all API routes.
