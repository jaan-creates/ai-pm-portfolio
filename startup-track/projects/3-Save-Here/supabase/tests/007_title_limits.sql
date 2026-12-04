begin;
select plan(8);
insert into public.user_invites(email) values ('qa-title@example.invalid');
insert into auth.users(id,email,raw_app_meta_data) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','qa-title@example.invalid','{"provider":"google"}');
select is(cardinality(regexp_split_to_array(public.compact_saved_title(repeat('word ', 40)), ' ')),29,'Legacy titles compact to 29 words');
select ok(char_length(public.compact_saved_title(repeat('longword ',40))) <= 240,'Legacy titles respect character ceiling');
select is(public.compact_saved_title('  a   short title  '),'a short title','Whitespace is normalized');
insert into public.items(id,owner_id,input_type,title,ai_metadata)
values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','url','Short title','{"original_title":"originaluniqueword","source_title":"creatoruniqueword","preview_description":"lastdescriptionword","suggested_tags":["taguniqueword"]}');
select ok((select search_document like '%originaluniqueword%' and search_document like '%creatoruniqueword%' from public.items where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'),'Original and source titles remain searchable');
select ok((select search_document like '%lastdescriptionword%' and search_document like '%taguniqueword%' from public.items where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'),'Full description and suggested tags remain searchable');
select throws_ok($q$update public.items set title=repeat('a ',30) where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'$q$,'23514',null,'Database rejects titles with 30 words');
select throws_ok($q$update public.items set title=repeat('a',241) where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'$q$,'23514',null,'Database rejects titles longer than 240 characters');
select ok((select relrowsecurity from pg_class where oid='public.items'::regclass),'Title migration retains owner RLS');
select * from finish();
rollback;
