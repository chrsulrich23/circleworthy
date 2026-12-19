# CircleWorthy — The people your friends already trust.

CircleWorthy is a mobile-first app where people you already know share the pros they trust. A circle is a private social group — neighbors, school or sports parents, a church group, friends, or family — not a single trade. Everyone in it can pass along sitters, lawn crews, pool techs, handymen, and anyone else they would text a friend about. You can belong to as many circles as you have in real life. Sharing a pro from one circle into another overlaps those groups into a bigger referral network.

Babysitting, lawn mowing, plumbing, painting, pool service, handyman, and mechanic are all live. Each category has its own profile fields, job questions, and platform fee. The list lives in [`shared/catalog.ts`](shared/catalog.ts). Add a category there and restart; the database and the forms pick it up. Roles in the database stay `parent` and `sitter` so existing bookings keep working. The screens say client and provider outside babysitting.

The product name lives in one place: [`shared/brand.ts`](shared/brand.ts). The domain is `circleworthy.com`.

## Run it

Requires Node.js 22 or newer.

```bash
npm install
cp .env.example .env
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The Vite dev server proxies `/api` to the API on port 8787.

Demo password for every seeded account: `reliakin`

| Person | Email | Role |
| --- | --- | --- |
| Chris Ulrich | chris@ocala.example | Parent, Ocala East Neighbors and Horse Country Friends |
| Bob Smith | bob@ocala.example | Parent, Ocala East Neighbors |
| Maya Alvarez | maya@ocala.example | Parent. Also the demo Google account |
| Priya Patel | priya@ocala.example | Parent, runs Horse Country Friends |
| Sarah Bennett | sarah@sitters.example | Sitter, CPR, car, $18/hr |
| Jess Morales | jess@sitters.example | Sitter |
| Nicole Hart | nicole@sitters.example | Sitter |
| Aiden Brooks | aiden@sitters.example | Sitter, weekends |
| Lauren Chen | lauren@sitters.example | Sitter outside the seeded circles |
| Ana Ruiz | ana@ocala.example | Client for lawn, plumbing, painting, pool, handyman, and mechanic |
| Diego Ramos | diego@pros.example | Lawn |
| Helen Cho | helen@pros.example | Plumbing |
| Marcus Webb | marcus@pros.example | Painting |
| Lila Nguyen | lila@pros.example | Pool |
| Owen Blake | owen@pros.example | Handyman |
| Rosa Delgado | rosa@pros.example | Mechanic |
| Platform Admin | admin@circleworthy.com | Users, providers, fees, disputes, reports |

The welcome screen signs in Chris, Sarah, or the admin in one tap.

`npm run reset` deletes the SQLite file. The next start seeds Ocala again.

Production, after `npm run build`:

```bash
NODE_ENV=production npm start
```

That serves the built app and the API on `PORT` (default 8787).

## What is real, and what is mocked

- **Accounts and data** are real for this app: SQLite at `data/reliakin.sqlite`, bcrypt passwords, and bearer sessions stored in `localStorage` under `reliakin.token` (so a later Capacitor shell does not depend on cookies).
- **Magic links and password resets** are real tokens. With no mail provider, the message is printed and stored in `mail_log`, and the API returns a preview URL. Set `RESEND_API_KEY` or `SMTP_HOST` to send mail. Preview URLs stay hidden once a provider is configured, unless `MAGIC_LINK_PREVIEW` is still true and the mailer is the console logger.
- **Google** uses the OAuth code flow when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. The redirect URI is `${PUBLIC_URL}/api/auth/google/callback`. With those blank, "Continue with Google (demo)" signs in as Maya Alvarez.
- **Apple** is implemented and stays off until `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, and `APPLE_PRIVATE_KEY` are all set. The button is disabled. `POST /api/auth/apple` returns 400 with `configured: false`. It does not return 501.
- **Payments** are mock when `STRIPE_SECRET_KEY` is blank. Card numbers starting with `4242` (at least 12 digits) succeed. Anything else is declined. No charge is sent.
- **Stripe test mode** turns on with an `sk_test_` secret. `4242…` uses the Visa test PaymentMethod and `4000…` simulates a decline. Keys starting with `sk_live_` are refused.
- **Holds.** Paying a confirmed job authorizes the card and keeps the job confirmed. Finishing the job captures the hold, records the payout, and marks it paid. Paying a job that is already completed still captures immediately, which is the original babysitting path.
- **Cancellation.** More than 24 hours before the start, a hold is released in full. Inside 24 hours, half is kept. A provider who cancels before the start releases the hold in full. After the job starts, the client opens a dispute and an admin can refund.
- **Tips** are charged separately and are not included in the platform fee.
- **Stripe Connect Express** onboarding runs when an `sk_test_` key is set. Without a key, "Connect payouts" stores `acct_mock_…` and records payouts locally. A real `acct_…` id on the profile is used as the transfer destination. If that transfer fails, the charge stays on the platform and the fee split is still saved.
- **Fees** default from the catalog (babysitting 10%, plumbing 12%, mechanic 8%, others 10%). An admin can set a percent per category. That override is kept across restarts. `PLATFORM_FEE_PERCENT` is only the fallback.
- **Reviews** open only after a job is paid, and only for the client and provider on that job. A second review moves the job to reviewed.
- **Verification** is an admin-set badge. "Request a background check" records a pending request. `BACKGROUND_CHECK_PROVIDER=none` does not call a vendor. The adapter lives in [`server/checks.ts`](server/checks.ts).
- **Photos** are saved under `data/uploads` and served at `/api/uploads`. S3-compatible storage is used when the `S3_*` variables are set.
- **Messages** stay between the client and provider on a job. In-app notifications are stored, and the same text is emailed through the mailer.
- **The parent feed** is visible only to parents in that circle. Providers see the job board, schedule, and offerings.
- **Building permit lookup** is homeowner-only and private. `POST /api/home-history/permit-lookup` uses `SHOVELS_API_KEY` or `ATTOM_API_KEY` when either is set. With those blank, it returns deterministic sample permits for the entered address, including Ocala / Marion County demo records. Saved permits go only into that homeowner's Home History Log.
- **Legal pages** (`/legal/terms`, `/legal/privacy`, `/legal/providers`, `/legal/cancellations`) are drafts for an attorney. They are not a finished policy.

## Flows in the seed

Chris's confirmed job with Sarah is the babysitting job sheet: address, phone, each child's allergies and bedtime, instructions, a home-by time, and a message thread. Jess's paid visit is waiting on reviews. Nicole's visit with Maya is finished and unpaid, so the test card can be tried. Maya and Bob have open jobs on the Ocala East board. Priya has a direct request waiting on Aiden. Lauren can be requested from outside the circles.

Ana's circles are social groups too: Trinity Soccer Parents, Oak Run Friends & Family, and the other neighborhood and community circles. Diego is shared across more than one of them. He has a confirmed lawn visit that can take a hold. Helen has an open plumbing quote. Marcus's paint job is paid and reviewed. Lila's pool clean is in progress. Owen has a handyman request. Rosa's mechanic visit is finished and unpaid. Ana has vouched for Diego.

Invite links that stay valid for the demo:

- http://localhost:5173/invite/ocala-east-parents
- http://localhost:5173/invite/ocala-east-sitters

## Checks

```bash
npm run typecheck
npm run smoke
```

`npm test` is the same smoke script. It boots the API on a temporary database and walks sign-in, a babysitting job through pay and review, a lawn quote through hold, capture, payout, tip, and a full refund, plus password reset, vouching, messaging, disputes, and category fees.

## Installable app

The web build is a PWA. The manifest `name` and `short_name` are CircleWorthy, and the description is the tagline. Theme color is `#144832`. Add it to a phone home screen from a production build (`npm run build && NODE_ENV=production npm start`). The service worker is off during `npm run dev`.

Capacitor is configured and not installed. When you are ready for the stores:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap add ios
npx cap add android
npm run build && npx cap sync
```

The app id is `com.circleworthy.app`. See [`capacitor.config.ts`](capacitor.config.ts).

## Environment

Copy `.env.example` if you keep one locally. Environment variables cover the public URL, database path, Stripe test keys, Google, Apple, Resend or SMTP, S3-compatible storage, the background-check switch, and optional `SHOVELS_API_KEY` or `ATTOM_API_KEY` for live building-permit lookup. `PUBLIC_URL` is the origin used in invite, magic, and reset links. `DATABASE_PATH` defaults to `data/reliakin.sqlite`.

## Production checklist

Nothing here has been deployed, and no paid account has been created. When you are ready:

1. Have an attorney review the drafts at `/legal/terms`, `/legal/privacy`, `/legal/providers`, and `/legal/cancellations`.
2. Buy the domain and set `PUBLIC_URL` to it.
3. Create a Render service from [`render.yaml`](render.yaml), or run the [`Dockerfile`](Dockerfile) somewhere else. The blueprint mounts a 1 GB disk at `/var/data` for SQLite. Do not use an ephemeral disk.
4. Set `MAGIC_LINK_PREVIEW=false` and add Resend or SMTP before you invite real people.
5. Add Stripe **test** keys first and connect a provider with Express. Switch to live keys only after Stripe approves the account. This server refuses `sk_live_` until that check is removed on purpose.
6. Add Google and Apple keys if you want those buttons. Apple stays off until all four Apple variables are set.
7. Decide whether photos stay on the disk or move to S3-compatible storage.
8. Leave `BACKGROUND_CHECK_PROVIDER=none` until you pick a vendor and write the adapter in `server/checks.ts`. Admins can still set the badge.
9. Run `npm test` against a copy of the production build before the first real booking.

### Postgres later

The app uses SQLite through `node:sqlite` in [`server/db.ts`](server/db.ts). `migrate()` creates tables on startup. There is no separate migration tool. To move to Postgres, replace those helpers, change `?` placeholders to `$1` style, and store booleans and JSON in Postgres types. Booking status, fees, and privacy rules do not depend on SQLite-specific features beyond that. Keep the file until the new database is the one `npm test` runs against.

### What you will need before a public launch

These are typical public prices, not quotes. Confirm them when you sign up. This project has not created any of these accounts.

| Account | Why | Typical cost |
| --- | --- | --- |
| Render (or another host) | Run the Docker web service | Starter web service about $7/month, plus about $0.25/GB/month for the disk |
| Domain | circleworthy.com | About $10–20/year |
| Resend or any SMTP | Magic links, resets, job email | Resend's free tier covers a small circle; paid plans are about $20/month |
| Stripe live | Real cards and Connect payouts | No monthly fee. About 2.9% + $0.30 per successful card, plus Connect fees. Test mode is free |
| Apple Developer Program | Sign in with Apple and an iOS build | $99/year |
| Google Cloud OAuth | Google sign-in | No charge for the OAuth client |
| Google Play | Android store listing, when you add Capacitor projects | $25 one time |
| S3-compatible storage | Photos, if you leave the local disk | Often a few dollars a month; some providers have a free tier |
| Background-check vendor | Only if you later replace the admin badge | Usually charged per check, often $20–50. Not wired up |

The app runs today with none of those accounts. Mock payments, console email, local photos, and the admin verification badge are the stand-ins.
