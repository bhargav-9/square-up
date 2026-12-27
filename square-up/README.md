# Square up

Splits shared costs for a group and works out a short list of payments that settles everyone.

- `site/`: the website. No build step.
  - `settle.js`: money parsing, splitting, balances, debt simplification
  - `store.js`: chooses where data lives; `online.js`: accounts, invites and shared data through Supabase
  - `ring.js`: the who-pays-whom picture; `app.js`, `index.html`, `style.css`: the interface
  - `config.js`: your Supabase address and publishable key; `vendor/supabase.js`: supabase-js 2.121.0 (MIT)
- `supabase/schema.sql`: tables and access rules
- `tests/`: run with `node --test tests/settle.test.js`

With `config.js` empty, opening `site/index.html` saves groups in that browser only. To go online, follow `SETUP.md`.
