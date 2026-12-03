begin;
select plan(3);
insert into public.user_invites(email) values ('qa-metadata@example.invalid');
insert into auth.users(id,email,raw_app_meta_data) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','qa-metadata@example.invalid','{"provider":"google"}');
insert into public.items(id,owner_id,input_type,title,ai_metadata)
values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','url','My own title','{"preview_description":"turquoisehandloom"}');
select ok((select search_document like '%turquoisehandloom%' from public.items where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),'Preview description is searchable on insert');
update public.items set ai_metadata='{"preview_description":"ceruleanpottery"}' where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
select ok((select search_document like '%ceruleanpottery%' and search_document not like '%turquoisehandloom%' from public.items where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),'Metadata-only update refreshes search');
select is((select title from public.items where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),'My own title','Search refresh preserves editable title');
select * from finish();
rollback;
