begin;

select plan(30);

insert into public.user_invites(email) values
  ('rls-a@example.test'), ('rls-b@example.test');

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'rls-a@example.test', '', now(), '{"provider":"google","providers":["google"]}', '{}', now(), now()),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'rls-b@example.test', '', now(), '{"provider":"google","providers":["google"]}', '{}', now(), now());

insert into public.items(owner_id, input_type, title, original_url, canonical_url, source_domain)
values
  ('10000000-0000-4000-8000-000000000001', 'url', 'Private A title', 'https://a.example.test', 'https://a.example.test', 'a.example.test'),
  ('10000000-0000-4000-8000-000000000002', 'url', 'Private B title', 'https://b.example.test', 'https://b.example.test', 'b.example.test');

-- Recreate a legacy row created before the search-document trigger, then run
-- the same update shape used by the migration's backfill.
alter table public.items disable trigger items_refresh_search_document;
insert into public.items(owner_id, input_type, title, original_url, canonical_url, source_domain, search_document)
values ('10000000-0000-4000-8000-000000000001', 'url', 'Legacy title', 'https://legacy.example.test', 'https://legacy.example.test', 'legacy.example.test', null);
alter table public.items enable trigger items_refresh_search_document;
update public.items set search_document = search_document where canonical_url = 'https://legacy.example.test';

insert into public.jobs(id, owner_id, item_id, job_type, status)
select '20000000-0000-4000-8000-000000000001', owner_id, id, 'extract', 'queued'
from public.items where canonical_url = 'https://a.example.test';
insert into public.jobs(id, owner_id, item_id, job_type, status)
select '20000000-0000-4000-8000-000000000002', owner_id, id, 'extract', 'queued'
from public.items where canonical_url = 'https://b.example.test';
insert into public.jobs(id, owner_id, item_id, job_type, status)
select '20000000-0000-4000-8000-000000000003', owner_id, id, 'extract', 'queued'
from public.items where canonical_url = 'https://a.example.test';

select has_table('public', 'user_invites', 'invite allowlist exists');
select has_column('public', 'items', 'thumbnail_url', 'items store thumbnail URLs');
select has_column('public', 'items', 'thumbnail_source', 'items store thumbnail provenance');
select has_column('public', 'items', 'title_source', 'items distinguish generated and user titles');
select ok((select relrowsecurity from pg_class where oid = 'public.items'::regclass), 'item ownership RLS remains enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.user_invites'::regclass), 'invite table RLS is enabled');
select has_trigger('auth', 'users', 'enforce_invite_before_auth_user_insert', 'new accounts require an invite');
select has_function('public', 'refresh_item_search_document', 'search document trigger function exists');
select has_function('public', 'search_items', 'owner-scoped search function exists');
select has_function('public', 'claim_enrichment_jobs', 'worker job claim function exists');
select ok(not has_function_privilege('authenticated', 'public.search_items(uuid,text,text[],public.item_status[],public.content_type[],public.item_intent[],public.capture_quality[],text[],timestamp with time zone,timestamp with time zone,integer)', 'EXECUTE'), 'search RPC is not callable by clients');
select ok(has_function_privilege('service_role', 'public.search_items(uuid,text,text[],public.item_status[],public.content_type[],public.item_intent[],public.capture_quality[],text[],timestamp with time zone,timestamp with time zone,integer)', 'EXECUTE'), 'server may call search RPC');
select is((select count(*)::integer from public.items where search_document like '%Private A title%'), 1, 'new item trigger creates search documents');
select is((select count(*)::integer from public.items where canonical_url = 'https://legacy.example.test' and search_document like '%Legacy title%'), 1, 'search backfill fills documents on existing rows');
select has_table('public', 'ai_title_budget_months', 'monthly AI budget ledger exists');
select has_table('public', 'ai_title_usage', 'AI request usage is recorded');
select ok(not has_table_privilege('authenticated', 'public.ai_title_usage', 'SELECT'), 'AI usage is private to server');
select ok(has_function_privilege('service_role', 'public.reserve_ai_title_budget(uuid,uuid,uuid,date,numeric,numeric)', 'EXECUTE'), 'server may reserve AI budget');
select throws_ok(
  $$insert into auth.users(id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data)
    values ('10000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'not-invited@example.test', '', '{"provider":"google"}', '{}')$$,
  '42501', 'This Google account has not been invited.', 'uninvited Google accounts are rejected'
);

set local role service_role;
select is(public.reserve_ai_title_budget(
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  (select id from public.items where canonical_url = 'https://a.example.test'),
  date_trunc('month', now())::date, 0.25, 0.25
), true, 'AI call reserves budget before provider use');
select is(public.reserve_ai_title_budget(
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  (select id from public.items where canonical_url = 'https://a.example.test'),
  date_trunc('month', now())::date, 0.25, 0.25
), false, 'same job cannot reserve twice');
select is((select reserved_inr from public.ai_title_budget_months where month_start = date_trunc('month', now())::date), 0.25::numeric, 'only one reservation is counted');
select is(public.settle_ai_title_budget('20000000-0000-4000-8000-000000000001', 1200, 40, 'req_test'), true, 'successful provider usage settles');
select is((select spent_inr from public.ai_title_budget_months where month_start = date_trunc('month', now())::date), 0.25::numeric, 'settled request counts against monthly cap');
select is(public.reserve_ai_title_budget(
  '20000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000002',
  (select id from public.items where canonical_url = 'https://b.example.test'),
  date_trunc('month', now())::date, 0.25, 0.25
), false, 'AI call is denied when the monthly cap is reached');
select is(public.reserve_ai_title_budget(
  '20000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000001',
  (select id from public.items where canonical_url = 'https://a.example.test'),
  (date_trunc('month', now()) + interval '1 month')::date, 0.25, 0.25
), true, 'a new month can reserve its independent budget');
select is(public.release_ai_title_budget('20000000-0000-4000-8000-000000000003'), true, 'failed provider call releases the reservation');
select is((select reserved_inr from public.ai_title_budget_months where month_start = (date_trunc('month', now()) + interval '1 month')::date), 0::numeric, 'released budget is available again');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*)::integer from public.items), 2, 'user A can only list user A items');
select is((select count(*)::integer from public.items where title = 'Private B title'), 0, 'user A cannot read user B title');

select * from finish();
rollback;
