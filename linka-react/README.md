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
  pages/       Pages.jsx: every page in one file (Login, ForgotPassword, Home, Profile, Messages,
               Connections, Notifications, Explore, Search, SearchResults, Saved, Create, Community,
               PostPage, Settings, Account, Security, Blocked, Privacy, Help)
  services/    all Supabase calls (auth, profiles, posts, stories, connections, messages, …)
  styles/      original CSS + app.css (empty/loading states, initials fallback)
supabase/
  schema.sql        full schema, triggers, RPCs, RLS, storage buckets/policies
  tests/rls_test.sql  49 SQL checks of the security rules
```

## Setup
1. **Create a Supabase project** at supabase.com.
2. **Run the schema**: Dashboard → SQL Editor → paste `supabase/schema.sql` → Run. (Safe to re-run.) Then do the same with `supabase/calls.sql` (voice and video calls, see *Voice and video calls* below) `supabase/photos.sql` (keeps old profile pictures and cover photos, see *Photos* below), `supabase/shares.sql` (shared posts, see *Sharing posts* below), `supabase/reactions.sql` (reactions on comments and chat messages, see *Reactions* below) and `supabase/story-reactions.sql` (tap a My Day reaction up to 5 times, one notification per person, see *My Day reactions* below) `supabase/message-actions.sql` (delete for everyone as an unsend, reply, forward and delete for me in chats, see *Message actions* below) and `supabase/push.sql` (push notifications on the phone, see *Push notifications* below), `supabase/active-status.sql` ("Active 20m ago" in chats), `supabase/myday-seen.sql` (the ring around your own My Day, on all your devices, see *My Day: someone viewed your story* below) and, last, `supabase/admin.sql` (the control panel at /admin, see *Admin control panel* below). If you ever re-run `schema.sql` on its own, calls, reactions, "Delete for me" and the other add-ons stop working until you run them again (the app shows "permission denied for table …" or "You are not allowed to do that"). **The easy way: run `supabase/all.sql` instead.** It is `schema.sql` plus every add-on above, in the right order, in one file; it is safe to re-run, so one paste fixes or sets up everything. When it finishes, Results should say **Done: the admin panel is ready.** If it says **Warning: voice and video calls, ... lost their permissions**, the whole file was not run (or only `schema.sql` was): paste all of `all.sql` and run it again. After you edit any of the SQL files, `npm run sql:build` makes `all.sql` again and `npm run sql:check` tells you if it is out of date.
3. **Configure the app**: copy `.env.example` to `.env.local` and set
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project Settings → API; the *publishable/anon* key only — never the service-role key),
   - optionally `VITE_SUPPORT_EMAIL` (enables "Contact us" on the Help page).
4. `npm install` then `npm run dev` (or `npm run build` and serve `dist/` with SPA fallback to `index.html`).

Without step 3 the app shows a "Connect LINKA to Supabase" screen instead of crashing.

### Auth configuration (Dashboard → Authentication)
- **URL Configuration**: set *Site URL* to your app URL and add `<your-url>/reset-password` (and `http://localhost:5173/**` for dev) to *Redirect URLs*.
- **Email**: keep "Confirm email" on for production. Duplicate sign-ups are detected and reported.
- **Password recovery code**: the app accepts either the emailed link or a 6-digit code, so the *Reset password* email must include `{{ .Token }}`. The LINKA template in `supabase/email-templates/reset-password.html` does (see *Emails from LINKA* below).
- **Google login**: enable it under *Providers* with your OAuth client ID/secret; the provider callback is `https://<project-ref>.supabase.co/auth/v1/callback`. Until enabled, the button shows the provider's "not enabled" error.
- **WhatsApp button**: Supabase has no WhatsApp sign-in provider, so the button only shows "WhatsApp sign-in isn't available yet" for now (it replaced the GitHub button).

### Emails from LINKA (not "Supabase Auth")
Supabase's built-in email sender always shows *Supabase Auth <noreply@mail.app.supabase.io>*, and it only emails people on your Supabase team, at most 2 emails an hour. So for real users, connect your own email account. Then the emails come from **LINKA**:
1. **Authentication → Emails → SMTP Settings**: turn on custom SMTP. Set **Sender name** to `LINKA`, and the sender email, host, port, username and password from your email provider:
   - **No domain of your own yet**: make a Gmail account just for LINKA. In that Google account, turn on 2-Step Verification, then create an *App password*. Use host `smtp.gmail.com`, port `465`, username = that Gmail address, password = the app password, sender email = that Gmail address. Gmail sends about 500 emails a day.
   - **With your own domain** (e.g. `no-reply@yourdomain.com`): use a provider such as Resend, Brevo or Postmark and add the DNS records it asks for (SPF, DKIM, DMARC).
   - The SMTP password goes only in that Supabase form: never in this repo or in `.env` files.
2. **Authentication → Emails → Templates**: for each email, set the subject and paste the file's whole contents into the body:

   | Template | Subject | File |
   |---|---|---|
   | Confirm sign up | `Confirm your LINKA account` | `supabase/email-templates/confirm-signup.html` |
   | Reset password | `Reset your LINKA password` | `supabase/email-templates/reset-password.html` |
   | Change email address | `Confirm your new LINKA email` | `supabase/email-templates/change-email.html` |

   The logo comes from `<Site URL>/icons/icon-192.png`, so set *Site URL* first (see *URL Configuration* above).
3. **Authentication → Rate Limits**: with custom SMTP the limit becomes 30 emails an hour. Raise it there if many people sign up at once.

### Optional operations
- **Story expiry**: stories are hidden from everyone after 24 h by RLS. To also delete expired rows, enable `pg_cron` and schedule `select public.delete_expired_stories();` hourly (snippet at the bottom of `schema.sql`).
- **Verified badges**: users cannot grant themselves badges. Grant one in SQL, e.g. `update profiles set badges = array['verified'] where username = 'someone';`
- **System notifications** (the "System" tab): insert rows with `type = 'system'` from the SQL editor; nothing else creates them.

## Features
Registration (validation, duplicate prevention), login, remember-me, logout (this device or all devices), protected routes, password recovery · posts (text + up to 10 images, audience, edit, delete, real timestamps) · My Day stories (photo/video/text, 24 h expiry, real viewers and reactions, replies as DMs) · likes, comments (delete your own) with Facebook-style reactions on comments and chat messages, save, Facebook-style sharing of public posts to your profile · profiles (edit, avatar/cover upload, a Facebook-style Photos tab (on phones About, Connections and Photos are tabs, like the Facebook app), own posts/likes/saved) · connections (find, request, accept/decline, cancel, remove, block) · messaging with Realtime, read state, typing indicator, voice and video calls, no auto-replies · notifications generated only by database triggers on real activity, with mark-as-read · search-as-you-type people suggestions in the top bar (name or @username, recent searches, arrow keys), a Search results page for Enter / the magnifier (people and posts, at /search/results), Explore (trending #hashtags, communities with real member counts; a #hashtag opens its posts there; no people) · communities (join/leave, post) · settings, privacy (default audience, searchability — both enforced by RLS), security (change password, sign out everywhere), blocked list.

## Sharing posts
**Share** on a post opens a Facebook-style share sheet: write something, see the post you are sharing, choose who can see your share (Public, Connections or Only me) and press **Share now**. It appears on your profile and in your connections' feeds as "*You* shared *Name*'s post" with the original boxed underneath. Below the button you can also **Send in a message** (to one of your connections), **Copy link**, or use the device's own share sheet.

- **Setup**: run `supabase/shares.sql` once (safe to re-run). Until you do, the sheet explains that sharing to a profile is not turned on and still offers the link options; nothing else changes.
- **What can be shared**: only *public* posts you are allowed to see (the database enforces it). Sharing a share shares the original. A share has no photos of its own; the original's photos are shown inside it.
- **Likes and comments** on a share belong to the share. The original shows "N shares" next to its comment count.
- **If the original goes away** (deleted, made private, or the author blocked you) the share stays and shows "This content isn't available right now".
- **Notifications**: the author of the original gets "*Name* shared your post" (only if they can open the share). Deleting your share removes it.
- **Not included**: sharing to a story, group or someone else's profile.

## Reactions
Comments and chat messages take the same seven reactions as My Day stories: Like, Love, Care, Haha, Wow, Sad and Angry.

- **Comments**: a **Like** under each comment. Tap it to like (tap again to take it back); hover it with a mouse, press and hold on a touch screen, or press the up arrow to pick another reaction. The most used reactions and their number sit on the corner of the bubble; tap them to see who reacted. The comment's author gets "*Name* reacted to your comment", which goes away if the reaction is taken back.
- **Chat**: a smiley appears beside a message on hover, or press and hold a message on a phone (the hold sheet, see *Message actions*). The reaction hangs under the bubble and both people see it change live. Chat reactions never create notifications.
- **Setup**: run `supabase/reactions.sql` once (safe to re-run). Until you do, comments and chats simply have no react button.
- **Privacy**: reactions on a comment are visible to everyone who can see the comment; people you blocked (or who blocked you) are left out. Reactions in a chat are visible only to the two people in it, and nobody can react in a conversation where one has blocked the other.
- **Not included**: reactions on posts themselves (posts still have the plain thumbs-up "Like"), replies to comments.

## Message actions
Like Facebook / Messenger, every chat message has: **Reply**, **Forward**, **Copy**, **Delete for me**, **Delete for everyone**, plus the seven reactions.

- **Phone**: press and hold a message. A sheet slides up with the reactions and the actions. A plain tap does nothing. (Any screen narrower than 600 px, or without a mouse, works this way.)
- **Computer**: hover a message to get three small buttons beside it: react, reply and a **...** menu with the rest.
- **Reply** shows "Replying to *Name*" above the box; the sent message carries a small quote of the original (tap it to jump to the original). **Forward** opens a people picker (your chats and connections); the copy is labelled "Forwarded", and a photo is copied so it survives the original being unsent. **Copy** copies the text.
- **Delete for everyone** (your own messages) is the unsend: it wipes the text or photo for both of you and leaves "You unsent a message" / "*Name* unsent a message" in the chat; reactions on it go too. **Delete for me** (anyone's message, including an unsent one) hides it on your side only.
- Call cards (missed call, call ended) are history, not messages: you can't reply to, forward or unsend them. They have one action, **Delete for me** (the same "..." on a computer, hold on a phone), which removes the card from your side of the chat only.
- **Delete chat** (Messages list, like Messenger): on a computer, hover a conversation and click the round "..." button; on a phone, hold the conversation. You can also use **Delete chat** in the chat's info panel on the right. It asks first, then the conversation leaves *your* list and starts empty again. The other person keeps the whole chat and doesn't get any notice. If either of you writes again, the chat comes back showing only the new messages. Opening a chat on purpose (from someone's profile or "New message") shows it empty. A deleted chat no longer counts in the Chat badge or in message search.
- **Setup**: run `supabase/message-actions.sql` once (safe to re-run; run it again after re-running `schema.sql`). It adds `unsent_at`, `reply_to` and `forwarded` columns to `messages`, a `message_hides` table, an `unsend_message` function, and a `chat_clears` table with the `delete_chat` and `my_chat_clears` functions (for Delete chat; one small note per person and chat, so it stays instant however long the chat was, and a `schema.sql` re-run can't bring a deleted chat back), and keeps the "a message needs text or a photo" rule for everything except unsent messages. Existing messages are not touched. Until you run it, chats work as before with Copy and reactions, and Delete for everyone removes the message completely (no "unsent" note); Reply, Forward, Delete for me and Delete chat show a message asking you to run it.
- **Privacy**: you can only unsend your own messages; a reply can only point at a message of the same conversation; hidden messages and deleted chats are private to the person who hid or deleted them, and only someone in a chat can delete it.

### Blocking

- **Where**: **Block** is in the chat's "..." menu (hold a chat on a phone), in the chat info panel, and on a profile. A confirmation comes first.
- **The person who blocked**: the chat stays, but the box to write is replaced by "You blocked Jessica. You can't message or call each other." with an **Unblock** button. The call buttons are off. Blocking also removes any connection or pending request between the two of you.
- **The person who was blocked**: sees "You can't message or call this person." in the same place, the call buttons are off, and their profile shows "You can't connect with or message this person." It appears within about 15 seconds, when the window is focused again, or straight away when a message fails to send. Nobody is told who blocked them anywhere else.
- **How it is read**: the app asks the database function `block_state` (in `schema.sql`, so it is part of `all.sql`). Until that is run again, the app falls back to showing only the blocks you made yourself.
- **Enforced in the database**: messages, calls, connection requests, comments, likes and reactions between a blocked pair are refused by the database itself, not only hidden by the app.

### "Active 20m ago" in chats

- Under the name at the top of a chat (and in the chat info panel): **Active now** while the person has LINKA open, otherwise **Active 20m ago** / **Active 3h ago** / **Active 2d ago**, like Messenger. After a week it says **Last active Dec 8** (the date). It says **Offline** only when no time has been recorded for that person yet, or before this is set up. When you are looking at a chat and the person leaves LINKA, it changes from **Active now** to **Active 1m ago** straight away, even before the database has their time.
- **How it works**: while LINKA is on screen the app calls `touch_last_active()` once a minute, and again when you switch away or come back. The database stores one time per person (`last_active`), always from its own clock. The app reads it through `public.last_active_of()`, which keeps working after a re-run of `schema.sql` (that file takes the permissions on the `last_active` table away, but not on functions).
- **Setup**: run `supabase/active-status.sql` once (safe to re-run; run it again after re-running `schema.sql`, which removes the table's permissions, and after an update of this file). Without it chats keep saying "Offline". The result of `supabase/admin.sql` tells you when this is missing or was wiped.
- **Privacy**: only you and the people you have a chat with can see your time, and not after either of you blocked the other. Nobody can write anyone else's time, or a time other than now.

## My Day reactions
A story takes the same seven reactions, and like Facebook you can tap them again and again.

- **Spamming**: every tap pops the button and floats a copy of the reaction up the story. The buttons show no count and no highlight, so you simply keep tapping. A person can send **5 reactions to a story in total**, mixed however they like (3 Haha + 2 Love, ...). At 5, tapping a different kind swaps it in for the kind you sent longest ago, so the total stays 5: with 3 Haha + 2 Love, a Sad makes it 3 Haha + 1 Love + 1 Sad. Tapping the kind you already have maxed out changes nothing (the effect still plays).
- **The owner** sees, on each viewer's row, one icon per reaction, side by side like Facebook (3 Haha + 2 Love shows five icons), so never more than 5 per person. A small badge appears on their picture only when all 5 are the same kind (5 Love); a mix such as 4 Love + 1 Like, or fewer than 5, has no badge. The bar beside the eye only says how many viewers there are.
- **One notification**: however many reactions someone sends to your story, you get a single "*Name* reacted to your story". Sending more, or another kind, does not notify again.
- **Undo (phones only)**: after you react, a small dark *Undo* pill appears above the buttons (just the word Undo, no count). It takes back the run of taps you just made, and it disappears a few seconds after your last tap. There is no tap-again-to-remove and no Undo on a computer, as on Facebook. Taking back everything also removes the notification.
- **Setup**: run `supabase/story-reactions.sql` once (safe to re-run; run it again if you ran an earlier version, to get the 5-in-total rule). It adds the per-reaction count and a `tapped_at` time (which kind was sent last), allows several reactions per person per story, enforces 5 in total in the database, trims anyone who went past 5 before to their newest 5, installs the one-notification trigger and tidies old duplicate "reacted to your story" notifications (keeps the newest per person and story). Until you run it, a story keeps taking one reaction per person, as before.


## My Day: someone viewed your story
When somebody has viewed your My Day since you last opened it, **your own circle on the "You" card lights up**, like Facebook: a second blue ring (with a small gap) that breathes gently. Otherwise your circle keeps its normal grey ring (a plain blue ring is how someone else's unseen story looks, so the double ring stands apart). Opening your My Day (where you see who viewed and reacted) clears it, and it lights up again only when somebody views your My Day after that. Views are not pushed live, so the app looks again every minute and whenever you come back to the app.

- **Setup**: run `supabase/myday-seen.sql` once (safe to re-run; run it again after re-running `schema.sql`). It remembers "last opened" on the server, so all your devices agree: open your My Day on your phone and the ring is gone on your computer too (within a minute, or as soon as you switch back to it). Nobody can read that time, not even through the API: only the two functions in the file use it.
- **Without it** each device remembers on its own (`linka.myDayViewsSeen.<your id>` in local storage), so another phone or browser keeps the ring until you open your My Day there too.

On phones (up to 700px wide) the Stories header has no **View all** button; tapping a card opens that My Day, and each one plays on into the next. On a computer it is still there.

## Photos
The **Photos** tab on a profile works like Facebook's: *All photos* (newest first) and *Albums* (**Profile pictures**, **Cover photos** and **Post photos**). Tapping a photo opens a full-screen viewer with next / previous (buttons, arrow keys or swipe), the date, and **View post** for photos that came from a post. Tapping a profile picture or cover on the profile opens the viewer too.

- **On your own profile** you can open an older profile picture or cover and choose **Make profile picture** / **Make cover photo**, or **Delete photo** (the one currently in use cannot be deleted).
- **Setup**: run `supabase/photos.sql` once (it is safe to re-run). It adds a `profile_photos` table so the picture or cover you replace is kept instead of deleted. Without it the tab still works, showing your post photos and your current profile picture and cover, and tells you that older ones are not being kept. Pictures you replaced *before* running it are already gone.
- **Privacy**: other people see the same photos they can already see — post photos follow each post's audience, and a profile's picture and cover are visible to every member, as before. People you have blocked (or who blocked you) cannot see your photo history.
- **Not included**: photo comments/likes/tags and custom albums.

## Voice and video calls
The phone and camera icons in a chat header start a one-to-one call. The other person is rung wherever they are in the app (a full call screen with Accept / Decline), and finished calls leave a Messenger-style card in the chat ("Missed voice call", "Voice call · 2 min 31 sec", "Video call declined") with a round icon and a **Call back** / **Call again** button. The database stores a plain text line for each call (`supabase/calls.sql`); the app turns it into the card, so no SQL change is needed.

- **Setup**: run `supabase/calls.sql` once (it is safe to re-run). Until you do, tapping a call button shows a message saying so.
- **How it works**: the browsers connect directly to each other with WebRTC, so audio and video never pass through Supabase and are encrypted in transit. The `calls` table only carries the ring and the connection offer/answer, and row-level security lets only the two people on a call see or change it. Blocked people cannot call you.
- **Calling someone who is away (like Messenger)**: the caller's screen says **Connecting…** (with its own soft sound) until the call reaches the other person's phone, then **Calling…** and the ring. Someone who is not on LINKA never receives it, so the caller just keeps connecting for 60 seconds, with no extra words or error. If the other person opens LINKA (or taps the call notification) in that time, the caller's screen changes to **Calling…**, their phone rings and the call goes through. After 60 seconds it ends with "No answer" and leaves a "Missed call" card. Both people need the latest version for this: with an older version on the other side, the caller keeps saying Connecting… even while that phone rings. Starting a call with no internet shows **Connecting…** and keeps trying for 30 seconds; answering does the same.
- **Call waiting**: if someone calls you while you are on a call, a small banner at the top shows who it is, with **Decline** and **Answer**, and a soft "bing-bong" plays (not the loud ring). Your current call keeps going until you choose. **Decline** keeps your call and tells the caller you declined; **Answer** ends your current call and answers the new one. If your call ends first, the waiting call rings normally; if the caller gives up, the banner goes away. The caller's screen shows **Connecting…** then **Calling…** like any other call. One waiting call at a time: a third caller hears "busy".
- **Two people calling each other at the same moment**: the call that was made first (by the database clock) goes on and connects by itself; the other person's app drops its own call and answers it, so you both end up on one call with no banner and no ringing. If one of you already had a ringing call from the other when you pressed call, you answer that call instead of starting a second one. The dropped call leaves no "Missed call" card in the chat (that part is in `supabase/calls.sql`: run `all.sql` again to get it; the calls themselves work without it).
- **Unstable connection (like Messenger)**: if the connection drops during a call, the screen dims and says **Reconnecting…** (or **No internet. Reconnecting…**) instead of ending. LINKA looks for a new path every few seconds and again as soon as the phone is back online or in front, and the call carries on by itself when it finds one. It only ends with "Connection lost" after 40 seconds without a connection. A poor connection shows **Weak connection** next to the timer.
- **Call sounds** (made in the browser, no audio files): ringing is a long two-tone ring for the caller (once the call has reached the other phone) and a double ring for the person called; **connecting** (the call has not reached the other phone yet, was just answered and is being set up, or you started it without internet) is two soft rising chirps; **reconnecting** (a call in progress lost its connection) is two soft falling notes; **call waiting** is one soft "bing-bong". A short beep marks when the call connects and when it ends. Browsers keep sound off until the page has had a click or key press.
- **How the reconnect works**: only the caller makes new offers (an "ICE restart", `src/lib/callLink.js`), the other person answers, and both can be lost or repeated safely. Those messages go over a small Supabase Realtime channel named after the call's random id (`lk-call-<id>`), because the call's own path is the thing that is broken. Nothing is stored. The channel is public to anyone who knows that random id, which only the two people on the call can see. It needs Realtime broadcast to be allowed on your project (the default); if it is not, calls still work but do not recover from a drop.
- **Needs HTTPS** (or `localhost`) so the browser allows the microphone and camera. The first call asks for permission.
- **Networks**: calls use Google's public STUN servers, which connect most home and office networks. Some strict firewalls and mobile networks block direct connections; for those add a TURN relay (for example from Twilio, Metered or a self-hosted coturn) in `.env.local`: `VITE_TURN_URL` (one or more `turn:`/`turns:` URLs, comma separated), `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL`. Without TURN, a call between two such networks ends with "Could not connect".
- **Limits**: one-to-one only (no group calls or screen sharing); one call at a time, plus one waiting call (see *Call waiting*; a third caller hears "busy"); the call keeps ringing for 60 seconds (see below); without push notifications turned on, the app must be open to ring.

## Push notifications
Like Messenger and Facebook, an installed LINKA can notify you **on your phone even when the app is closed**: a new message, someone calling you, and the same activity you see in the bell (reactions, comments, mentions, connection requests, story reactions).

- **What you see**: a message shows the sender's name and picture and the start of the text (several messages in one chat replace each other); a call shows *Incoming voice call* / *Incoming video call* and stays on the screen (long vibration) until you open or dismiss it; a call you missed becomes *Missed voice call*. Tapping a message or activity notification opens that chat or post; tapping a call opens LINKA, which finds the ringing call and shows the Answer / Decline screen. Nothing is shown while LINKA is open in front of you (the app shows it itself), for messages you already read or that were unsent, from people you blocked, or when you switched **Message notifications** / **Activity notifications** off in Settings.
- **Offline phones**: a call's push is held by the phone company's push service for 45 seconds. A phone that is off or has no internet for longer than that does **not** ring later; if one arrives after the caller already gave up (60 s) the app shows *Missed call* instead of ringing. The missed-call line in the chat is pushed as a normal message, so it arrives when the phone is back online. A phone with internet (Wi-Fi or mobile data) but LINKA closed does ring, and tapping the notification takes you straight into the app.
- **Turning it on**: a card on Home ("Turn on notifications", with *Not now*, asked again after a week) and a switch in **Settings → Push notifications on this device**. The browser asks for permission once. It is per device: your phone and your laptop each turn it on for themselves. Signing out removes the device, so the next person who signs in on it does not get your notifications. If the browser blocks notifications, Settings says so.
- **Limits of a web app** (be honest with users): it works in Chrome / Edge / Samsung Internet on Android and for the installed app on iPhone (iOS 16.4+, *Add to Home Screen*). A call arrives as a high-priority notification, not as a full-screen native ringing screen over the lock screen, and it uses the phone's notification sound.
- **How it works**: the database tells the server the moment something happens (`supabase/push.sql`: triggers on `messages`, `calls` and `notifications` call the web function `api/push.js` on Vercel through `pg_net`). The function (`api/_push.js` decides who and what) sends a Web Push to every device that person turned on, and the service worker (`public/sw.js`) shows it. The device list is `push_subscriptions`; the app can only add or remove its own device through two functions, and nobody can read the table.
- **One-time setup** (nothing shows in the app until it is done; the app and the database work as before without it):
  1. Run `npm run push:keys` (put your site address after it if it is not linka-12.vercel.app). It prints a key pair and a secret and nothing is saved.
  2. **Vercel** → your project → Settings → Environment Variables (Production, Preview and Development): `VITE_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `PUSH_SECRET` from step 1, and `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API → the `service_role` / secret key; it only ever goes in Vercel, never in the app). `VITE_SUPABASE_URL` is already there. Redeploy.
  3. **Supabase** → SQL editor: run `supabase/push.sql` once, then the `insert into private.push_config ...` statement that `npm run push:keys` printed (it holds your site's `/api/push` address and the same secret). `pg_net` is switched on by the script (or Database → Extensions).
  4. On the phone, open LINKA and tap **Turn on** on the Home card.
- **Check it from the phone**: Settings → "Push notifications on this device" says why notifications are off. If it says the version has no key, close LINKA completely and reopen it; if it says blocked, allow notifications for LINKA in Chrome's site settings.
- **"permission denied for table messages"**: your Supabase project does not give the server key (`service_role`) access to the tables by default. The grants near the top of `supabase/push.sql` fix it (run them once). The function's 500 reply includes the reason in `detail`.
- **If nothing arrives**: Vercel → Deployments → Functions → `/api/push` logs show what the function did (401 = the secret differs, 500 = a variable is missing). In Supabase run `select status_code, content from net._http_response order by created desc limit 5;` to see whether the database reached it, and `select count(*) from push_subscriptions;` to see that a device registered.
- **Tests I ran**: the SQL against a throwaway Postgres (devices, ownership, the three triggers, never blocking a message); the sender logic with a fake database (who is told, what it says, blocked / read / unsent / old / alerts off, dead devices cleaned up); the service worker's push and tap handlers; Chrome accepting the exact notification options; the app side (card, Settings switch, sign-out, finding a ringing call when the app comes back). Not run: a real push through Google's push service to a real phone, because that needs your keys and your deployed site.

## Admin control panel
A separate page at **/admin** for running LINKA. It has its own sign-in and is not linked from the app or from anyone's account. Only accounts made admins in the database can open it.

- **Dashboard**: people, new this week, active in the last 24 hours, posts and messages in the last 24 hours, open violations, deactivated accounts, the latest activity and the latest admin actions.
- **Users**: search by name, @username or email, with filters for new, open violations, deactivated, with badges and admins. Each person has their own page with these sections:
  - account details (email, sign-in method, birthday, last sign-in) and numbers;
  - **badges** (Verified, Founder, Co-Founder, Alpha Tester), switched on or off and shown next to their name in LINKA. Founder and Co-Founder are for **one person each**: the database refuses to give either to a second person, and the panel shows who has it now ("Already on …") with a link to take it off them. Alpha Tester is for **5 people at most**: the database refuses a 6th, and once all 5 are given the panel lists who has it, with links;
  - **activity**, **messages**, **posts** (remove one, with a reason) and **violations**;
  - the admin log about them.
- **Deactivate / Reactivate**: needs a reason. A deactivated person:
  - is signed out on every device;
  - sees "Your account has been deactivated" and the reason on the login page;
  - cannot read or change anything;
  - has their posts, comments and My Day hidden from everyone until you reactivate them.

  Admin accounts cannot be deactivated from the panel.
- **Violations**: record one on anyone and resolve it later. The sidebar shows how many are open.
  - Category: spam, harassment, hate, nudity, violence, scam, impersonation, other.
  - Severity: low, medium or high.
  - A note that only admins see.
- **Activity**: what everyone does, newest first, with a filter by kind. It covers sign-ins, posts, edits, deletes, comments, likes, shares, My Day, messages (who to, never the text), unsends, connections, blocks, profile changes, communities and calls.
- **Messages**: open someone's chats to check a report.
  - Every chat asks *why* before it opens.
  - The admin, the time, both people and the reason are saved in the **Admin log**, which every admin can see.
  - Use it only for reports and violations, and say in your privacy policy that admins may review messages for safety.
- **Admin log**: everything admins did (badges, deactivations, violations, removed posts, chats opened). Admins cannot edit or delete it from the panel.
- **Setup**:
  1. Run `supabase/admin.sql` after `schema.sql` and the other files. Results should say *Done: the admin panel is ready.* If it warns that Founder or Co-Founder is on more than one account, take it off all but one person in the panel and run the file again. If it warns that Alpha Tester is on more than 5 accounts, take it off the extra people in the panel (the ones who already have it keep it until you do). It is safe to re-run; run it again after re-running `schema.sql`.
  2. Supabase → Authentication → Users → **Add user** → *Create new user*: enter an email and a password for the admin account and tick *Auto Confirm User*. Use a separate account, not your personal LINKA one.
  3. In the SQL editor run `select private.make_admin('that-email@example.com');`. This also hides the admin account from LINKA search and suggestions. The panel doesn't count admin accounts as people: they're left out of the dashboard numbers, the Users list and Activity, and listed under Users → Admins. Usernames are fixed: people choose theirs when they create their account and can't change it afterwards (the database refuses it). An admin can change one from the person's page (Change username), and it's saved in the admin log. The Status column says whether each person is on LINKA right now (Active now) or not (Offline, with when they last were on hover), or Deactivated. It uses the app's live online list, plus the time `active-status.sql` records every minute. To take admin access away, run `select private.remove_admin('that-email@example.com');`
  4. Open https://linka-12.vercel.app/admin and sign in. The panel keeps its own session, so being signed in to LINKA in the same browser does not matter.
- **How it is protected**:
  - Everything admin-only is in the database's `private` schema, which the API does not expose.
  - The panel can only call the `admin_*` functions, and each one refuses anyone who is not in `private.admins`.
  - There is no admin key in the app.
  - Vercel sends /admin with *noindex* and no-framing headers.
- **Optional**: keep only the last 180 days of activity with pg_cron: `select cron.schedule('linka-trim-activity', '15 3 * * *', $$select private.trim_activity_log(180)$$);`

## Install as an app
LINKA is an installable web app (PWA). On the deployed site (HTTPS) Chrome offers **Install LINKA** in the address bar and under ⋮ → *Cast, save and share* → *Install page as app…* / *Create shortcut…* (tick *Open as window*). On a phone use ⋮ → *Install app* / *Add to Home screen* (Safari: Share → *Add to Home Screen*). It then opens in its own window with the LINKA icon, no browser bars.

- **Files**: `public/manifest.webmanifest` (name, colours, icons), `public/icons/` (192, 512 and maskable 512 PNGs, plus the Apple touch icon) and `public/sw.js` (the service worker, registered in `src/main.jsx`).
- **What the worker caches**: only LINKA's own page and files. Opening the app tries the network first (so a new deploy shows immediately) and falls back to the saved copy when offline; built files in `/assets/` are cached after the first load. Supabase, realtime and fonts are never touched, so data is always live — offline you see the app shell and a connection error, not stale data.
- **Loading screens**: opening LINKA in a tab shows the logo loading screen. *Refreshing* the page shows a light grey app skeleton instead. It has one layout per kind of page (Home; Profile; Messages; every other menu page; none on the sign-in pages), and each grey block sits exactly where the real thing appears, at the real sizes on every screen width, so nothing jumps when the page arrives. It is baked into `index.html` at build time (`src/lib/skeleton.js` → `vite.config.js`), so it is on screen before any script runs; `index.html`'s first script marks a refresh with the `lk-refresh` class on `<html>`, and a second one adds `lk-skv-home` / `lk-skv-profile` / `lk-skv-messages` / `lk-skv-page` from the address (`skeletonView` in `skeleton.js`). If a page's real layout changes, change its sizes in `skeleton.js` too. The logo screen is always light, whatever the appearance or the browser does: it never loads the dark styles (`App.jsx`, `app.css`), and `index.html` declares `color-scheme: only light` so a phone browser that darkens websites on its own (Chrome's "Darken websites", Samsung's dark mode) leaves the page alone; the app's own dark mode overrides that once your profile has loaded. The refresh skeleton follows your appearance (the app remembers dark mode in `localStorage.linka_dark`, and `index.html` adds `lk-dark-boot` to `<html>` before any script runs), so a refresh in dark mode stays dark.
- **No network**: a calm, Facebook-style popup (`components/NetworkStatus.jsx`, a plain dark pill, nothing red) floats on every screen: "No network connection" while the browser is offline, "Can't connect right now" for a few seconds after something fails to reach the server (a failed sign-in no longer writes red text under the button; `lib/network.js` → `reportNetworkProblem()`), and "Back online" when the connection returns. The two loading screens show their own "No network connection · Waiting to reconnect…" indicator instead, and the app retries loading your profile by itself (every few seconds, and at once when the connection returns).
- **Search on a phone**: the top bar has a magnifier instead of the search box (so the bell and profile always fit). It opens a full-screen search page (`SearchPage` in `pages/Pages.jsx`, route `/search`) like Facebook's: back arrow, search field, your **Recent** searches (with *See all* and a "…" menu to remove one or clear all), and people as you type; Enter or the magnifier opens the full results. Recent searches are shared with the computer's dropdown (`lib/recentSearches.js`).
- **Dev**: the worker only registers in the production build (`npm run build` + `npm run preview`), not under `npm run dev`.
- **Updating**: change `VERSION` in `public/sw.js` only if you change what it caches (or want every phone to throw away what it saved: it is `linka-v3` now); normal deploys update on their own. Opening a page always asks the server (`cache: 'no-store'` in the worker), so a reopened or restored app is never answered from a saved copy. **Settings → App → App version** shows which build is running; **Get latest** forgets every saved copy and reloads from the server (use it if a phone ever looks out of date).
- **Coming back to an old copy** (`src/lib/appUpdate.js`, started in `src/main.jsx`): a phone often wakes the old page without reloading it, and a page that does reload can be answered from the saved copy while the network is still waking up, so you would keep seeing the previous version until you closed the app and opened it again. Now, when the app comes back to the front, comes back online, or has just opened, it asks the server which script the home page points at (every build has its own `/assets/index-<hash>.js` name). A different name than the one running means a new version was published, and the app reloads once onto it. It never reloads during a call or while a text box has something typed in (it waits for the next time you come back), and it will not reload twice within two minutes, so a stuck cache cannot loop. It needs nothing on the server and no SQL. An installed copy from before this change needs one more close-and-reopen to pick the new code up; after that it keeps itself current.
- **Re-installing**: if you installed an earlier build before these files existed, uninstall it (chrome://apps → right-click → Remove) and install again.

## Intentional differences from the original
Decorative things that had no honest backend were removed rather than faked: per-chat mute toggles, "shared files", group chats (Groups tab shows an empty state), two-factor / login-activity screens, profile-visibility selector, the demo recovery code, follower counts (profile shows real Posts count) and fake events. Story "Add music" is shown as *Soon* and does nothing.

## What has and has not been verified
- **Tested**: `supabase/tests/rls_test.sql` — 49/49 checks pass on PostgreSQL (audience visibility, impersonation, notification triggers, connections, messaging privacy, story expiry, blocking, badges, anonymous access, trending). Production build succeeds. Every route renders in a headless browser at desktop and mobile widths with no JavaScript errors, showing correct empty states, 404 and the not-configured screen — using a stubbed network, since no live Supabase project was available.
- **Calls**: the `calls` table, its policies and triggers pass 36 checks on PostgreSQL (who can start, answer, decline, cancel and end a call; blocking; stale rings; chat lines). The call screens were driven between two separate Chrome browsers with real WebRTC audio and video flowing between them (ring, answer, mute, camera off, decline, cancel, busy, microphone denied, no camera, reload while ringing, phone layout), using a stubbed network and a stand-in for the database and Realtime.
- **Admin panel**: `supabase/admin.sql` passes 121 checks on a throwaway PostgreSQL. They cover: only admins can call the panel functions; admin accounts aren't counted as people; people can't change their own username, even if the column permission comes back, and only an admin can; Founder and Co-Founder stay on one person each; Alpha Tester stays on 5 people at most; a deactivated account can read and change nothing and its posts, comments and My Day are hidden; admins cannot be deactivated; opening a chat needs a reason and is logged; the activity log never holds message text. Every panel screen and the deactivated sign-out were also checked in a headless browser, at desktop and phone widths, with a fake backend.
- **Not tested against a live project**: real sign-up/e-mail delivery, OAuth, Storage uploads, Realtime delivery and end-to-end flows, and calls across the internet (different networks, TURN). The code for these is implemented; please smoke-test them after configuring your project.
