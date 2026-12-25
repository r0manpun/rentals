# Rental Manager

## Try it (no setup)
Open `demo.html` in a browser. It has made-up data and saves only in that browser. Never enter real tenant details there.

## Run it on your computer
Needs Node 22 or later.

    npm install
    npm run dev        # demo mode until .env is set up
    npm test           # rent and financial calculation tests

## Go live with your own data (about 20 minutes)
1. Create a project at supabase.com. Choose a region near you (London for UK data).
2. **SQL Editor** → paste all of `supabase/schema.sql` → Run.
3. **Project Settings → API**: copy the project URL and the anon public key.
4. Copy `.env.example` to `.env` and paste both values in. Never use the `service_role` key.
5. `npm run build`, then upload the `dist` folder to Netlify, Vercel or Cloudflare Pages. (Or set the two variables there and let the host build it.)
6. **Authentication → URL Configuration**: set the Site URL to your web address (needed for confirmation and password-reset emails).
7. Open the site and **create your account straight away: the first account becomes the administrator.** Later sign-ups can see nothing until you approve them in Settings. If only you will use it, turn off new sign-ups in Supabase Authentication.
8. Install it: on a phone use "Add to Home Screen"; on a computer use the install icon in the address bar.

## Roles
- Administrator: everything, including settings, categories, archiving, approving users and the audit trail.
- Manager: day-to-day records. Cannot archive houses, rooms, tenants or tenancies, or change settings.

Nothing can be deleted. Records are archived or voided and stay in the database.

## Backups
- Settings → Download backup gives a JSON copy of your records (not uploaded files). It is for safekeeping; there is no one-click restore.
- Check which automatic backups your Supabase plan includes. Do not rely on the free plan for them. A full copy: `pg_dump "<connection string>" -Fc -f rentals.dump`, restored with `pg_restore`.
- Download the Storage bucket `documents` separately.

## Good to know
- Rent charges and recurring bills are created when the app is opened.
- Reminders appear on the dashboard; no emails or texts are sent.
- The app needs an internet connection; personal data is not cached for offline use.
- UK checks reflect England and can be switched off in Settings. They are prompts, not legal or tax advice.
- You hold personal data about tenants. In the UK, check your UK GDPR duties, including whether you need to pay the ICO data protection fee.

## Database check (developers)
`sh supabase/test-local.sh` runs the schema and security checks on a local PostgreSQL, with stand-ins for Supabase sign-in and storage.
