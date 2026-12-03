begin;

create or replace function public.claim_enrichment_jobs(p_limit integer default 10)
returns setof public.jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A crashed worker may have died between reserve and settle/release.
  perform public.release_ai_title_budget(j.id)
  from public.jobs j
  join public.ai_title_usage u on u.job_id = j.id
  where j.job_type = 'extract' and j.status = 'running'
    and j.locked_at < now() - interval '15 minutes'
    and u.status = 'reserved';

  -- Requeue abandoned work after a 15-minute lease, unless retries are spent.
  update public.jobs j
  set status = 'failed', finished_at = now(), locked_at = null,
      last_error_code = 'worker_lease_expired'
  where j.job_type = 'extract' and j.status = 'running'
    and j.locked_at < now() - interval '15 minutes'
    and j.attempt_count >= j.max_attempts;

  update public.items i
  set processing_status = 'partial', capture_quality = 'link_only'
  from public.jobs j
  where j.item_id = i.id and j.status = 'failed'
    and j.last_error_code = 'worker_lease_expired'
    and i.processing_status in ('queued', 'extracting', 'enriching');

  update public.jobs j
  set status = 'retry', not_before = now(), locked_at = null,
      last_error_code = 'worker_lease_expired'
  where j.job_type = 'extract' and j.status = 'running'
    and j.locked_at < now() - interval '15 minutes'
    and j.attempt_count < j.max_attempts;

  return query
    with picked as (
      select j.id from public.jobs j
      where j.status in ('queued', 'retry') and j.not_before <= now()
        and j.job_type = 'extract'
      order by j.created_at
      limit greatest(1, least(coalesce(p_limit, 10), 50))
      for update skip locked
    )
    update public.jobs j
    set status = 'running', attempt_count = j.attempt_count + 1, locked_at = now()
    from picked
    where j.id = picked.id
    returning j.*;
end;
$$;

revoke all on function public.claim_enrichment_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_enrichment_jobs(integer) to service_role;

commit;
