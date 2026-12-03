begin;
select plan(7);
insert into public.user_invites(email) values ('capture-a@example.invalid'),('capture-b@example.invalid');
insert into auth.users(id,email,raw_app_meta_data) values
('cccccccc-cccc-4ccc-8ccc-ccccccccccc1','capture-a@example.invalid','{"provider":"google"}'),
('cccccccc-cccc-4ccc-8ccc-ccccccccccc2','capture-b@example.invalid','{"provider":"google"}');
create temporary table capture_results(name text,result jsonb);
insert into capture_results values
('first',public.capture_url_or_text('cccccccc-cccc-4ccc-8ccc-ccccccccccc1',gen_random_uuid(),gen_random_uuid(),'pwa-share-v1','url','https://example.invalid/qa','https://example.invalid/qa',null,null,'article')),
('repeat',public.capture_url_or_text('cccccccc-cccc-4ccc-8ccc-ccccccccccc1',gen_random_uuid(),gen_random_uuid(),'pwa-share-v1','url','https://example.invalid/qa','https://example.invalid/qa',null,null,'article')),
('other',public.capture_url_or_text('cccccccc-cccc-4ccc-8ccc-ccccccccccc2',gen_random_uuid(),gen_random_uuid(),'pwa-share-v1','url','https://example.invalid/qa','https://example.invalid/qa',null,null,'article'));
select is((select result->>'result' from capture_results where name='first'),'created','Browser capture creates a durable item');
select is((select result->>'result' from capture_results where name='repeat'),'merged','Repeat capture is deduplicated');
select ok((select a.result->>'item_id'=b.result->>'item_id' from capture_results a,capture_results b where a.name='first' and b.name='repeat'),'Same account gets its existing item');
select ok((select a.result->>'item_id'<>b.result->>'item_id' from capture_results a,capture_results b where a.name='first' and b.name='other'),'Different account gets a separate item for the same link');
select is((select count(*)::integer from public.items where owner_id in('cccccccc-cccc-4ccc-8ccc-ccccccccccc1','cccccccc-cccc-4ccc-8ccc-ccccccccccc2')),2,'Each account has its own item');
select is((select count(*)::integer from public.captures where owner_id in('cccccccc-cccc-4ccc-8ccc-ccccccccccc1','cccccccc-cccc-4ccc-8ccc-ccccccccccc2')),3,'All capture attempts are recorded');
select ok(not exists(select 1 from public.captures where owner_id in('cccccccc-cccc-4ccc-8ccc-ccccccccccc1','cccccccc-cccc-4ccc-8ccc-ccccccccccc2') and device_id is null),'Browser capture uses a valid device UUID');
select * from finish();
rollback;
