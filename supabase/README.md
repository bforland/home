# Comedy tracker: one-time Supabase setup

No hosted project has been created yet. These are manual setup steps for Blake; migrations have not been applied or integration-tested against Postgres. Do not commit secrets or local CLI state.

1. Create a hosted Supabase project. Note its project ref, URL, anon key and service role key. Keep the service role key private: it must never appear in frontend variables or source. Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to deployed Edge Functions automatically.

2. In **Auth → URL Configuration**, set the Site URL to `https://bforland.github.io/home/comedy/app/` and add both exact redirect URLs:
   - `http://localhost:5173/app/`
   - `https://bforland.github.io/home/comedy/app/`

3. In **Auth → Email Templates → Magic Link**, add this line to the template body: `Or enter this code: {{ .Token }}`. Magic links must be opened in the same browser that requested them; the emailed code works anywhere.

4. Sign in once through the app using the emailed magic link or code, then disable new signups in the Auth dashboard. Copy your user UUID. If necessary, configure the frontend variables in step 9 first to make this initial sign-in possible.

5. Link the project and apply migrations from the repository root:
   ```sh
   npx supabase@3.6.0 link --project-ref <ref>
   npx supabase@3.6.0 db push
   ```

6. Set Edge Function secrets (replace placeholders, quoting values in your shell):
   ```sh
   npx supabase@3.6.0 secrets set OWNER_USER_ID='<uuid>' IMPORT_CRON_SECRET='<random 32+ chars>'
   ```

7. Create the two Vault secrets in the dashboard SQL editor. Use the same random secret as step 6:
   ```sql
   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
   select vault.create_secret('<same random>', 'import_cron_secret');
   ```
   The scheduled import runs daily at 13:23 UTC (6:23 a.m. Denver during standard time, 7:23 a.m. during daylight saving time). The schedule is installed by the migrations; populate these secrets before its first run.

8. Deploy the function. It verifies the cron secret or the authenticated owner's JWT itself:
   ```sh
   npx supabase@3.6.0 functions deploy import-denverstandup --no-verify-jwt
   ```

9. Add GitHub Actions variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Settings → Secrets and variables → Actions → Variables). For local development, create `comedy/.env.local` from the example and fill in those public frontend values:
   ```sh
   cp comedy/.env.example comedy/.env.local
   ```
   Never put the service role key or cron secret in any `VITE_*` variable. Start the app, sign in and use **Sync now** for the first import. Verify listings, logging, recordings and RLS against the hosted project before relying on the tracker.

10. Optional courtesy: tell the denverstandup.com owner through their contact form that you sync their listings daily for personal use. The function fetches the homepage once per import using a generic User-Agent.
