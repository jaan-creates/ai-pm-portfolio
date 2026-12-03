begin;

select plan(8);

select ok(
  pg_get_expr(polqual, polrelid) like '%SELECT auth.uid()%'
    or pg_get_expr(polqual, polrelid) like '%SELECT auth.uid()%',
  'items owner policy evaluates auth.uid() through a scalar subquery'
) from pg_policy where polname = 'items_owner_all';
select ok((select pg_get_expr(polqual, polrelid) from pg_policy where polname = 'captures_owner_select') like '%SELECT auth.uid()%','capture policy uses initplan auth uid');
select ok((select pg_get_expr(polqual, polrelid) from pg_policy where polname = 'assets_owner_all') like '%SELECT auth.uid()%','asset policy uses initplan auth uid');
select ok((select pg_get_expr(polqual, polrelid) from pg_policy where polname = 'owner_reads_own_storage_objects') like '%SELECT auth.uid()%','storage policy uses initplan auth uid');
select has_function('public', 'claim_enrichment_jobs', 'claim function is available after hardening');
select ok(pg_get_functiondef('public.claim_enrichment_jobs(integer)'::regprocedure) like '%15 minutes%', 'expired worker leases are recovered');
select ok(pg_get_functiondef('public.claim_enrichment_jobs(integer)'::regprocedure) like '%worker_lease_expired%', 'expired jobs have visible retry or terminal failure state');
select ok(pg_get_functiondef('public.claim_enrichment_jobs(integer)'::regprocedure) like '%release_ai_title_budget%', 'expired worker leases release abandoned AI reservations');

select * from finish();
rollback;
