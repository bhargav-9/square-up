# Square up

A Splitwise-like app: groups log shared expenses, and the app finds a short list of payments that settles everyone.
Plain HTML, CSS and JavaScript in `site/`, no build step. See README.md for the file map and SETUP.md for going online.

## Status
- Built: groups, people, expenses (several payers; equal, amount, percent and share splits), payments, simplified debts.
- Built: online mode with accounts, invite links and "which one are you", through Supabase.
- Done 2026-12-27: Supabase project `square-up` (Mumbai; its address is in `site/config.js`, which is not in git) created, `supabase/schema.sql` applied (never run it again), `site/config.js` filled in. Signed-out visitors were refused on every table and function.
- Not done yet: hosting on Netlify (publish the `site` folder as is, no build), then setting Supabase's Site URL to the Netlify address.
- Not done when last checked on 2026-12-27: turning off Confirm email in Supabase (Authentication > Email). Check: `/auth/v1/settings` should show `mailer_autoconfirm: true`.
- Never tried on a live Supabase project: realtime updates, Google sign-in, password reset, email confirmation.
- An earlier version, without the online mode, runs as a claude.ai artifact with its own data. It is not updated from here.

## Rules to keep
- Money is always whole minor units (paise, cents). An expense's `paid` and `owed` must each add up to `amount`.
- `settle.js` has no DOM or storage code. `simplify` is greedy for every group size (largest debtor pays largest creditor): at most n-1 payments, not always the fewest. Don't promise "fewest" in the app's text.
- All storage goes through the store (`watch`, `set`, `remove`), with three versions: browser, claude.ai, Supabase.
- Group fields starting with `_` come from the server and are never saved.
- Names and titles are written by other people: use `esc()` or `textContent`, never raw HTML.
- Access control lives in `supabase/schema.sql`. Any table or function change needs a matching check in `tests/online/rules.js`.
- Only the publishable key goes in `config.js`, never `sb_secret_` or `service_role`.
- `_headers` blocks inline scripts and other hosts. New outside services must be added there.

## Tests
- Maths: `node --test tests/settle.test.js`
- Access rules and two-person flow: `tests/online/run.sh` (Docker). `shim.js` stands in for Supabase's servers; the SQL is real.
