begin;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create schema if not exists save_here_private;
revoke all on schema save_here_private from public, anon, authenticated;
create or replace function save_here_private.invoke_enrichment_worker()
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_secret text;
  v_url text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'save_here_worker_secret';
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'save_here_worker_url';
  if coalesce(length(v_secret),0) < 32 or v_url is distinct from 'https://save-here-jaan-creates1.vercel.app/api/jobs/process' then
    raise exception 'Worker scheduler is not configured' using errcode = '55000';
  end if;
  return net.http_post(
    url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_secret),
    timeout_milliseconds := 65000
  );
end;
$$;
revoke all on function save_here_private.invoke_enrichment_worker() from public, anon, authenticated;
-- Activate only after configuring Vault and verifying the deployed worker.
select cron.schedule('save-here-enrichment','*/5 * * * *','select save_here_private.invoke_enrichment_worker();');
select cron.alter_job(jobid, active := false) from cron.job where jobname='save-here-enrichment';
commit;
