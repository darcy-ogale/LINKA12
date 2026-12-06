// Makes everything push notifications need that is a secret: `npm run push:keys [https://your-site.vercel.app]`
// Prints the values to paste into Vercel and the one SQL statement to run in Supabase. Nothing is saved anywhere.
import crypto from 'node:crypto';
import { generateVAPIDKeys } from 'web-push';

const site = (process.argv[2] || 'https://linka-12.vercel.app').replace(/\/+$/, '');
const { publicKey, privateKey } = generateVAPIDKeys();
const secret = crypto.randomBytes(24).toString('hex');

console.log(`
1) Vercel → your project → Settings → Environment Variables. Add these (tick Production, Preview and Development):

   VITE_VAPID_PUBLIC_KEY      ${publicKey}
   VAPID_PRIVATE_KEY          ${privateKey}
   PUSH_SECRET                ${secret}
   SUPABASE_SERVICE_ROLE_KEY  (copy it from Supabase → Project Settings → API → "service_role". It is a secret: only ever put it in Vercel.)

2) Supabase → SQL Editor → run supabase/push.sql (once), then run this (it tells the database where to send pushes):

   insert into private.push_config (key, value) values
     ('url',    '${site}/api/push'),
     ('secret', '${secret}')
   on conflict (key) do update set value = excluded.value;

3) Redeploy on Vercel (git push, or Deployments → Redeploy). Then open LINKA on your phone and tap "Turn on" on the Home card.

Keep the private key and the secret to yourself. Running this again makes NEW ones; if you do, update Vercel and the SQL in step 2 to match,
and everyone has to tap "Turn on" again.
`);
