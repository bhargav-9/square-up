# Put Square up online

You need two free accounts: Supabase (logins and data) and Netlify (the website).
Menu names move around now and then; look for the closest match.

## 1. Create the database

1. Sign up at https://supabase.com and create a new project. Pick the region closest to your friends.
2. Open **SQL Editor**, paste everything from `supabase/schema.sql`, and press **Run**. Run it once only.
3. In the **Authentication** settings, find the **Email** provider and turn **Confirm email** off.
   Supabase's built-in email only delivers to your own team, so with it on your friends couldn't sign up.

## 2. Connect the app

1. In Supabase, open the project's **API Keys** settings. Copy the project URL and the **publishable** key.
2. If `site/config.js` doesn't exist, copy `config.example.js` there under that name. Open it in any text editor and paste them between the quotes for `supabaseUrl` and `supabaseKey`.

The publishable key is safe to be public. Never paste a key that starts with `sb_secret_`.

## 3. Put the website up

1. Sign up at https://www.netlify.com, then drag the whole `site` folder onto https://app.netlify.com/drop.
2. Netlify gives you a web address. In Supabase, under **Authentication**, set **Site URL** to that address.

## 4. Invite people

Open your address, create an account, make a group and press **Invite friends**. Send the link to your chat.
Try it first in a private browser window with a second email address.

## Before you open it to many people

- **Free Supabase projects pause after about a week without use.** You restart them from the dashboard. Paid plans don't pause.
- **Email checks are off**, so someone could sign up with an address that isn't theirs. To fix that, add your own
  email sender (custom SMTP) in Supabase, turn **Confirm email** back on, and set `email: true` in `config.js`.
  That also adds "Forgot password?". Until then, you can't reset a friend's password by email.
- **Google sign-in** avoids passwords. Switch on the Google provider in Supabase, follow its steps, then set `google: true`.
- Add a privacy page that says what you store: email addresses, names and expenses.

To update the site later, drag the `site` folder onto your project's Deploys page.
