begin;
-- Keep scheduler requests on the canonical production domain. Vercel preview and
-- generated deployment protection remain unchanged; bearer authentication stays required.
create or replace function save_here_private.invoke_enrichment_worker()
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_secret text;
  v_url text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'save_here_worker_secret';
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'save_here_worker_url';
  if coalesce(length(v_secret),0) < 32 or v_url is distinct from 'https://save-here.vercel.app/api/jobs/process' then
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

do $$
declare v_url_id uuid;
begin
  select id into v_url_id from vault.secrets where name = 'save_here_worker_url';
  if found then
    perform vault.update_secret(v_url_id, 'https://save-here.vercel.app/api/jobs/process');
  end if;
end;
$$;
-- Do not enable Cron here: first verify the authenticated deployed response.
commit;
