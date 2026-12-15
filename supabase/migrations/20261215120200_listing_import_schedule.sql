create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Create project_url and import_cron_secret in Vault by hand; see supabase/README.md.
select cron.schedule('import-denverstandup-daily', '23 13 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
      || '/functions/v1/import-denverstandup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'import_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);
