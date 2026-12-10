@AGENTS.md

# Ad-hoc Bus Booking: project context (updated 7 Dec 2026)

## Goal

Become the number one ad-hoc bus provider in Singapore. Public booking website, AI agents handling customer support, linked to operations and bus GPS (alert operators when a bus isn't moving or isn't near pickup). Owner runs an existing bus company and already invoices corporate customers in Xero.

## Accounts and setup (done)

- GitHub repo: Cyberpunksterstrain/Ad-hoc-Bus-Booking (private)
- Local copy: `C:\WebsiteProjects\Ad-hoc-Bus-Booking` (Windows, outside OneDrive). Dev server: `npm run dev` → localhost:3000. Preview launch config lives in `C:\WebsiteProjects\.claude\launch.json`.
- Vercel project: busbookings → busbookings-five.vercel.app (auto-deploys from GitHub; every branch gets a preview link)
- Supabase project: busdomination (ID eezihgtheeaocogwxufp), region ap-southeast-1 Singapore, org "Ad Hoc Bus Booking", free plan
- Supabase ↔ Vercel linked via integration, no prefix, keys marked Sensitive, Production + Preview only. The integration sets NEXT_PUBLIC_SUPABASE_URL but the public key only as SUPABASE_PUBLISHABLE_KEY / SUPABASE_ANON_KEY, so `next.config.ts` copies them into the browser bundle as SUPABASE_BROWSER_URL / SUPABASE_BROWSER_KEY (public keys only, never the secret key). The free-plan project pauses after a quiet week; a paused project makes Vercel deployments fail at "Provisioning Integrations" (restore it in the Supabase dashboard). For local dev, copy `NEXT_PUBLIC_SUPABASE_URL` and the publishable/anon key from Supabase into `.env.local`. Never commit `.env.local` or any key.
- Design skills installed: Emil Kowalski skills (emil-design-eng, prototype, review-animations, break-ui, etc.), Impeccable, and the tasteskill plugin (`/taste-skill:design-taste-frontend`, used for the homepage redesign).
- Git identity for this repo: `Cyberpunksterstrain <Cyberpunksterstrain@users.noreply.github.com>` (set per repo, keeps the owner's email private).

## What's built

- Branch `feat/homepage-quote`, PR #1 (not merged). Preview: busbookings-git-feat-homepage-quote-ad-hoc-bus-booking.vercel.app
- Next.js 16 (App Router, TypeScript), @supabase/ssr browser client helper (`src/lib/supabase/client.ts`). `vercel.json` sets framework nextjs. Tailwind 4 is still installed but no longer used (see Design system).
- Homepage (`src/app/page.tsx`), redesigned 17 Nov 2026 with the tasteskill design kit: photo hero, instant quote, what's included, trips and prices, bus sizes, questions, closing call to action. `/credits` page lists the photo credits (`src/app/credits/page.tsx`).
- Instant quote calculator (`src/components/QuoteForm.tsx`): airport pickup/drop-off, point to point, hourly charter; Changi terminal picker; quick-pick hotels/attractions; Singapore time; 24h minimum notice (shown as a warning under the time); optional flight number; luggage-based bus pick; midnight/Sunday/airport surcharges; 50% deposit; display currencies (charged in SGD). It opens on a sample airport pickup three days ahead at 10:00 so a price shows at once. It has no submit button: nothing is sent until the booking flow exists.
- All prices are PLACEHOLDERS in `src/lib/pricing.ts`; every price on the page is read from there. Places list in `src/lib/places.ts`.
- Unbuilt claims still on the homepage: flight tracking, GPS on every bus and WhatsApp help (the "Included with every booking" section, and the FAQ answer about late flights).

## Design system (homepage)

- Styling comes from the tasteskill kit, copied as plain files into `public/assets/` (`system.css`, `system.js`, `layout/`, `motion/`, `moments/`, `ui/`, ...). Do not edit the kit files; page-specific CSS goes in `public/assets/page.css`, which also holds the colour and font tokens.
- The kit's scripts must run after React has hydrated the page, so they are added by `src/components/KitScripts.tsx` at the end of the page. Loading them from the layout or with `next/script` gets their changes wiped by hydration.
- Look: the brand's own colours (green `#0f6e56` on cream `#f7f6f2`, ink `#1c1c1a`), Red Hat Display and Red Hat Text, soft corners, one green primary button style.
- Photos in `public/assets/img/` are all free Wikimedia Commons stand-ins until the owner's own bus photos exist. When one is replaced, remove its line from `src/app/credits/page.tsx`. Shots wanted: own buses side-on, interior, luggage hold open, a driver meeting a group in Changi arrivals.
- Design checks: the skill's checker and finish gate run against localhost:3000. The last gate ended OPEN with 1 finding (the gap under the hero on phones, from the kit's own padding). Accepted exceptions are in `.taste-skill/waivers.json`.

## Decisions so far

- Customers include overseas visitors: flight tracking for airport pickups, international WhatsApp numbers, multi-language bot replies, Alipay/WeChat Pay via Stripe, bigger deposit or full prepayment, clear cancelled-flight policy.
- B2B: business accounts for travel agents and event planners, paid by monthly Xero invoice.
- Bots: Concierge (triage), Booking (quotes, changes), Dispatch (GPS + flights), Billing (refunds, Xero), human operator for escalations. Owner sets spending/refund limits; bots act alone only within them.
- AI model must be one setting (Claude, Grok via xAI's OpenAI-compatible API, or both).
- WhatsApp: needs a new dedicated number (not already on WhatsApp) on the WhatsApp Business Platform; Meta verification takes days.
- Workflow: work on branches, owner reviews Vercel preview before merging. Owner is non-technical: explain in plain words, step by step.

## Driver system (decided 4 Dec 2026: build this before the booking flow)

Problem: ad-hoc jobs get missed. The office forgets to send one, or the driver overlooks it, goes to the wrong place or reads the wrong date.

What the owner told us:
- About 60 drivers (all own employees) and 70 buses. 1 to 6 ad-hoc trips a day, plus regular daily runs that should go on the same board.
- Office staff send each job the day before, as a separate WhatsApp to each driver. Today the job list is kept in a notebook or on a whiteboard.
- All drivers use WhatsApp and read English and Chinese. Each driver mostly drives the same bus. Standby drivers are sometimes available.
- Today's job message has: the date and weekday (English and Chinese), the time, number of passengers, one way or return, pickup and drop-off with postal codes, and the contact person on site with their phone number. Times are written loosely (for example "15.45pm").
- Changes today: a phone call if urgent, otherwise a WhatsApp and then a follow-up call.
- Rules: the driver confirms within 1 hour of getting the job. "Are you on the way?" goes out 60 min before pickup. The driver also taps "Passengers on board".
- Alerts go by WhatsApp: to ops staff from 7am to 6pm, and to the owner outside those hours.
- Some buses have GPS (provider not named yet).
- The owner and office staff use the board, on both computer and phone. Keep trip counts per driver for pay.

Plan:
1. Dispatch board, replacing the notebook. It lists drivers, buses and jobs, and staff can paste in a job's text to fill it. A "Send on WhatsApp" button opens WhatsApp with the standard message filled in, so no Business API is needed. Staff mark a job confirmed when the driver replies, and jobs that are still unconfirmed stand out.
2. Automatic WhatsApp, once the company number passes Meta verification. Drivers get buttons (Got it / Can't do, On my way / Running late / Problem, Passengers on board). Reminders go out automatically, a changed job must be confirmed again, and alerts go to the right person for the time of day.
3. GPS check for buses that have trackers: is the bus near the pickup before the pickup time?
4. Regular runs on the same board, plus monthly trip counts per driver for pay.

Standard job message:
- The date in full with the weekday in English and Chinese (星期).
- Time in 12-hour format only.
- A Google Maps link for both pickup and drop-off, built from the postal code.
- A changed job is marked CHANGED, shows old → new, and must be confirmed again.

Costs:
- WhatsApp utility messages cost about S$0.02 each in Singapore. Check Meta's rate card, because the pricing changed on 1 Oct 2026.
- Driver replies are free.
- At today's volume that's roughly S$10 to S$25 a month.

## Build plan

1. Rules and brand: real rates, deposit/cancellation policy, name, logo, domain
2. Design: brand kit, real bus photos, trust signals, mobile first, translated pages later (Chinese first)
3. Booking flow: customer details, save to Supabase, Stripe (cards, PayNow, Alipay, WeChat Pay), email + WhatsApp confirmations, My booking page
4. Operations: dispatch board, driver trip links, Xero draft invoices, business accounts
5. GPS: provider API, live map, not-moving / not-near-pickup alerts
6. AI agents with limits and human escalation
7. SEO: one page per search (Changi transfer, 40-seater charter, JB, weddings, events), Google Business Profile, reviews, structured data, sitemap, FAQ
8. Marketing: Google Search ads, Klook/KKday/Viator, outreach to hotels/planners/agents, referral code, TikTok/Instagram videos

## Waiting on the owner

- Real rates, surcharges, deposit and cancellation policy
- Company name, logo, domain
- Whether to do Malaysia cross-border trips (adds passport details and border pricing)
- Stripe business verification and new WhatsApp number + Meta verification (both have waiting periods). The WhatsApp number is now URGENT: the driver system's automatic messages depend on it (not started as of 4 Dec 2026)
- Name of the GPS tracker company (for the driver system's GPS check)

## Before launch

- Build or remove the unbuilt claims on the homepage
- Upgrade Supabase to paid; privacy policy (PDPA), terms, GST shown clearly on prices

## Next step

The homepage design pass is done and pushed to PR #1 (owner still to review). On 4 Dec 2026 the owner chose to build the driver system first (see "Driver system" above).

Dispatch board (driver system step 1) is built on branch `feat/dispatch-board`, which sits on top of `feat/homepage-quote`:
- Pages are under `/dispatch`: the board, `/dispatch/drivers` and `/dispatch/login`. They use their own root layout, `src/app/(ops)/layout.tsx`, with styles in `public/ops/ops.css`. The public site moved into the `src/app/(site)/` route group.
- The logic lives in `src/lib/dispatch/logic.ts` and has no imports, so it can be tested with `node file.mts`. It covers the message builder, paste-to-fill parser, red/amber/green rules and clash check. Data goes through `src/lib/dispatch/data.ts`: Supabase when env keys exist, otherwise a browser-only demo mode.
- The database is `supabase/migrations/20261204_dispatch_board.sql` (staff, drivers, jobs, staff-only RLS via `is_staff()`). It was run on the Supabase project on 4 Dec 2026, and the owner has a staff row and login. Staff logins are Supabase Auth email + password, and the email must also be in `staff`.
- The owner signed in on the preview on 4 Dec 2026 and it works against the real database. Still to do: turn off public sign-ups in Supabase Auth, add office staff (staff row + Auth user each), load drivers, try a real job, then merge.

WhatsApp setup (4 Dec 2026):
- Number +65 9757 8588 is Connected in WhatsApp Manager, display name "Goh Transport Services Co Pte Ltd".
- A payment card is added.
- Business verification is In review.
- Still to do: Cloud API app and registration (step 2 of the driver system).

Fixed routes and map (built 7 Dec 2026, same branch):
- Owner asked for every driver's fixed route to be entered, then shown as bus labels on a Singapore map as the main command centre. Hover a bus: the driver's trips that day. Click: details.
- Owner's answers: stops vary by route; days differ per route; holidays depend on the customer (so each route has its own "no service" dates); drivers confirm a route only when it changes; between trips a bus shows at its last drop-off; buses go home with drivers, so idle buses show at their "parks at" postal code; one colour for all buses; drop-off times are estimated; used on an office big screen, computer and phone; the bus list is in Excel.
- Pages: `/dispatch/routes` (RouteEditor, paste-to-fill), `/dispatch/buses` (paste from Excel: plate, seats, parks-at postal), `/dispatch/map` (Leaflet + OneMap tiles, time slider, "Pin on map" for places that can't be found, Big screen button). The board shows a banner when routes need action, and the job editor warns when the driver also has a fixed route that day.
- Positions are PLANNED from trips, not GPS. Drive time estimate: straight line × 1.35 at 38 km/h + 5 min (`driveMinutes` in logic.ts).
- Place lookup: `src/app/api/geocode/route.ts` (staff sign-in checked). Uses OneMap if Vercel env vars ONEMAP_EMAIL / ONEMAP_PASSWORD are set (free OneMap account), otherwise OpenStreetMap (misses some postal codes). Results are cached in the `places` table; manual pins are saved there too.
- Leaflet map: React must never set className on the box Leaflet draws into (it wipes Leaflet's classes), see `BusMap.tsx`.
- Database: `supabase/migrations/20261207_routes_buses_map.sql` (buses, routes, places). NOT yet run on Supabase as of 7 Dec 2026.

On-the-way checks and trip counts (built 10 Dec 2026, same branch):
- Board (Today) has an "On-the-way checks" list: each trip (job or route leg) turns red 60 min before pickup until staff tap "Driver is on the way", then "Passengers on board". "Ask on WhatsApp" opens a prefilled English + Chinese question. Same buttons in the map's bus panel. Stored in `trip_checks` (one row per trip per day, key from `checkKey`). Manual until stage 2 automatic WhatsApp replaces the taps.
- `/dispatch/trips` (menu: Trip counts): per-driver monthly counts for pay, up to today, with a per-trip breakdown and a CSV download (with BOM for Chinese names). Rules in `payCounts`: a return job is two trips; route legs count on every running day, for the driver recorded at check-in that day, else the route's current driver; routes don't count before their created_at.
- Database: `supabase/migrations/20261210_trip_checks.sql`. NOT yet run on Supabase as of 10 Dec 2026.

Automatic WhatsApp (stage 2), prepared 11 Dec 2026 and switched OFF:
- `/dispatch/whatsapp`: master switch (`wa_settings.auto_on`), alert numbers (office staff during office hours 7 to 18, owner otherwise), setup checklist, the 7 template texts to submit to Meta (`WA_TEMPLATES` in logic.ts: job_new, job_changed, job_off, route_update, trip_on_way, trip_onboard, staff_alert; Utility, English), and the message log (`wa_log`).
- Send buttons call `deliver()` (actions.ts): switch off = click-to-chat as before; on = POST `/api/whatsapp/send` (staff only, template-shape checked). Quick-reply payloads: `confirm|job|<id>`, `cant|…`, `onway|<date>|<checkKey>`, `late|…`, `problem|…`, `onboard|…`, `noted|…`.
- `/api/whatsapp/webhook` (Meta, signed with WHATSAPP_APP_SECRET) handles taps and typed words (`parseWords`); anything not understood is forwarded to staff as an alert. `/api/whatsapp/tick` (Bearer CRON_SECRET, every 5 min from Supabase pg_cron) runs `tickPlan`: asks on-the-way 60 min before, alerts at 15 min, asks passengers-on-board at pickup, alerts 30 min after, alerts on jobs/routes unconfirmed after 1 hour. `wa_log.dedupe` stops repeats.
- Server code in `src/lib/whatsapp/` uses the service-role key (server only). Vercel env names: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN, CRON_SECRET, SUPABASE_SERVICE_ROLE_KEY (optional: WHATSAPP_API_VERSION default v23.0, WHATSAPP_TEMPLATE_LANG default en, DISPATCH_URL).
- Webhook and timer need the live (production) address: preview links sit behind Vercel's login, so Meta can't reach them. Database: `supabase/migrations/20261211_whatsapp_auto.sql` (timer SQL is commented at the bottom). NOT yet run as of 11 Dec 2026.

Tracker (owner ticks progress here): https://claude.ai/artifact/JHNM4anXuHg7mSUkCXYFvj
