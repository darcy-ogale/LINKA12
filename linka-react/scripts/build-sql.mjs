// Builds supabase/all.sql: schema.sql and every add-on, in the right order, as ONE file to paste into the Supabase SQL Editor.
//   npm run sql:build   writes supabase/all.sql   (run it after you change any of the SQL files below)
//   npm run sql:check   exits with an error if supabase/all.sql is out of date
//
// Why: running schema.sql again removes the permissions of every add-on table (calls, reactions, ...), and each add-on file
// then has to be run again. all.sql does all of it in one go, in the order the add-ons need.
import fs from 'node:fs';

// the order matters: add-ons come after schema.sql, push.sql after calls.sql, and admin.sql last
const FILES = [
  'schema.sql', 'calls.sql', 'photos.sql', 'shares.sql', 'reactions.sql', 'story-reactions.sql',
  'message-actions.sql', 'push.sql', 'active-status.sql', 'myday-seen.sql', 'relationship.sql', 'comment-edit.sql', 'admin.sql',
];
const dir = new URL('../supabase/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, dir), 'utf8').replace(/\r\n/g, '\n').replace(/\n*$/, '\n');

const rule = '-- ' + '='.repeat(69);
let out = `${rule}
-- LINKA: EVERYTHING IN ONE FILE (generated, do not edit)
--
-- Run this one file in the Supabase SQL Editor to set up the whole database, or to put it right again:
--   * It is safe to run as often as you like. Nothing you posted, sent or saved is touched.
--   * Run it whenever calls, reactions, "Delete for me" and similar start saying "not allowed" or "run supabase/....sql":
--     running schema.sql on its own removes their permissions, and this file gives them back.
--   * The last result it shows is the control panel's check: "Done: the admin panel is ready." is what you want to see.
--
-- It is the files below, one after the other, in this order:
--   ${FILES.join('\n--   ')}
-- Edit those files, then run  npm run sql:build  to make this one again.
${rule}
`;
for (const f of FILES) out += `\n\n${rule}\n-- >>> ${f}\n${rule}\n\n${read(f)}`;

const target = new URL('all.sql', dir);
if (process.argv.includes('--check')) {
  const now = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : '';
  if (now !== out) { console.error('supabase/all.sql is out of date. Run: npm run sql:build'); process.exit(1); }
  console.log('supabase/all.sql is up to date.');
} else {
  fs.writeFileSync(target, out);
  console.log(`supabase/all.sql written (${FILES.length} files, ${out.split('\n').length} lines).`);
}
