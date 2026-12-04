# LINKA — React + Supabase

The original LINKA design (deep blue / electric blue / white, L-shaped logo, pure-blue Like) rebuilt as a React app with a real Supabase backend: Auth, PostgreSQL, Storage, Realtime and Row Level Security. There is **no fake data**: no demo users, posts, stories, comments, messages or notifications, no hardcoded credentials and no localStorage "backend". Every empty screen shows a clean empty state.

## Stack
Vite · React 18 · React Router 6 · `@supabase/supabase-js` · plain CSS (the original stylesheets, per page).

```
src/
  assets/      logos, badges, reaction icons (no photos of fake people)
  components/  PostCard, PostComposer, Stories, StoryViewer, Comments, Topbar, SidebarLeft, …
  context/     Auth, Toast/confirm, Counts (unread), Presence (online)
  hooks/       useStyles (per-page CSS), useBodyClass, useAsync
  layouts/     HomeLayout, SectionLayout, AppLayout
  lib/         supabase client, formatting helpers
  pages/       Login, ForgotPassword, Home, Profile, Messages, Connections, Notifications,
               Explore, Saved, Settings, Create, Community, Account, Privacy, Security,
               Blocked, Help, PostPage
  services/    all Supabase calls (auth, profiles, posts, stories, connections, messages, …)
  styles/      original CSS + app.css (empty/loading states, initials fallback)
supabase/
  schema.sql        full schema, triggers, RPCs, RLS, storage buckets/policies
  tests/rls_test.sql  49 SQL checks of the security rules
```

## Setup
1. **Create a Supabase project** at supabase.com.
2. **Run the schema**: Dashboard → SQL Editor → paste `supabase/schema.sql` → Run. (Safe to re-run.) Then do the same with `supabase/calls.sql` to turn on voice and video calls (see *Voice and video calls* below). If you ever re-run `schema.sql`, run `calls.sql` again afterwards.
3. **Configure the app**: copy `.env.example` to `.env.local` and set
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project Settings → API; the *publishable/anon* key only — never the service-role key),
   - optionally `VITE_SUPPORT_EMAIL` (enables "Contact us" on the Help page).
4. `npm install` then `npm run dev` (or `npm run build` and serve `dist/` with SPA fallback to `index.html`).

Without step 3 the app shows a "Connect LINKA to Supabase" screen instead of crashing.

### Auth configuration (Dashboard → Authentication)
- **URL Configuration**: set *Site URL* to your app URL and add `<your-url>/reset-password` (and `http://localhost:5173/**` for dev) to *Redirect URLs*.
- **Email**: keep "Confirm email" on for production. Duplicate sign-ups are detected and reported.
- **Password recovery code**: the app accepts either the emailed link or a 6-digit code. In *Email Templates → Reset password*, include `{{ .Token }}` (e.g. "Your code is {{ .Token }}") next to the link.
- **Google / GitHub login**: enable each under *Providers* with your OAuth client ID/secret; the provider callback is `https://<project-ref>.supabase.co/auth/v1/callback`. Until enabled, those two buttons show the provider's "not enabled" error.

### Optional operations
- **Story expiry**: stories are hidden from everyone after 24 h by RLS. To also delete expired rows, enable `pg_cron` and schedule `select public.delete_expired_stories();` hourly (snippet at the bottom of `schema.sql`).
- **Verified badges**: users cannot grant themselves badges. Grant one in SQL, e.g. `update profiles set badges = array['verified'] where username = 'someone';`
- **System notifications** (the "System" tab): insert rows with `type = 'system'` from the SQL editor; nothing else creates them.

## Features
Registration (validation, duplicate prevention), login, remember-me, logout (this device or all devices), protected routes, password recovery · posts (text + up to 10 images, audience, edit, delete, real timestamps) · My Day stories (photo/video/text, 24 h expiry, real viewers and reactions, replies as DMs) · likes, comments (delete your own), save, share link · profiles (edit, avatar/cover upload, own posts/media/likes/saved) · connections (find, request, accept/decline, cancel, remove, block) · messaging with Realtime, read state, typing indicator, voice and video calls, no auto-replies · notifications generated only by database triggers on real activity, with mark-as-read · Explore (people, #hashtag and post search, trending, communities with real member counts) · communities (join/leave, post) · settings, privacy (default audience, searchability — both enforced by RLS), security (change password, sign out everywhere), blocked list.

## Voice and video calls
The phone and camera icons in a chat header start a one-to-one call. The other person is rung wherever they are in the app (a full call screen with Accept / Decline), and finished calls leave a line in the chat ("Voice call · 2:31", "Missed video call", "Voice call declined").

- **Setup**: run `supabase/calls.sql` once (it is safe to re-run). Until you do, tapping a call button shows a message saying so.
- **How it works**: the browsers connect directly to each other with WebRTC, so audio and video never pass through Supabase and are encrypted in transit. The `calls` table only carries the ring and the connection offer/answer, and row-level security lets only the two people on a call see or change it. Blocked people cannot call you.
- **Needs HTTPS** (or `localhost`) so the browser allows the microphone and camera. The first call asks for permission.
- **Networks**: calls use Google's public STUN servers, which connect most home and office networks. Some strict firewalls and mobile networks block direct connections; for those add a TURN relay (for example from Twilio, Metered or a self-hosted coturn) in `.env.local`: `VITE_TURN_URL` (one or more `turn:`/`turns:` URLs, comma separated), `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL`. Without TURN, a call between two such networks ends with "Could not connect".
- **Limits**: one-to-one only (no group calls or screen sharing); one call at a time (a second caller hears "busy"); the call must be answered within 45 seconds; the tab must be open to ring (there are no push notifications).

## Intentional differences from the original
Decorative things that had no honest backend were removed rather than faked: per-chat mute toggles, "shared files", group chats (Groups tab shows an empty state), two-factor / login-activity screens, profile-visibility selector, the demo recovery code, follower counts (profile shows real Posts count) and fake events. Story "Add music" is shown as *Soon* and does nothing.

## What has and has not been verified
- **Tested**: `supabase/tests/rls_test.sql` — 49/49 checks pass on PostgreSQL (audience visibility, impersonation, notification triggers, connections, messaging privacy, story expiry, blocking, badges, anonymous access, trending). Production build succeeds. Every route renders in a headless browser at desktop and mobile widths with no JavaScript errors, showing correct empty states, 404 and the not-configured screen — using a stubbed network, since no live Supabase project was available.
- **Calls**: the `calls` table, its policies and triggers pass 36 checks on PostgreSQL (who can start, answer, decline, cancel and end a call; blocking; stale rings; chat lines). The call screens were driven between two separate Chrome browsers with real WebRTC audio and video flowing between them (ring, answer, mute, camera off, decline, cancel, busy, microphone denied, no camera, reload while ringing, phone layout), using a stubbed network and a stand-in for the database and Realtime.
- **Not tested against a live project**: real sign-up/e-mail delivery, OAuth, Storage uploads, Realtime delivery and end-to-end flows, and calls across the internet (different networks, TURN). The code for these is implemented; please smoke-test them after configuring your project.
