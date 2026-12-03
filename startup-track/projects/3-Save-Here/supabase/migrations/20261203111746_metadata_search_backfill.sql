begin;
create or replace function public.refresh_item_search_document()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_document := nullif(trim(concat_ws(E'\n',
    new.user_note,
    new.ai_metadata->>'preview_description',
    new.title,
    new.source_author,
    new.source_domain,
    new.extracted_text,
    new.transcript,
    new.ocr_text,
    new.summary_original,
    new.summary_english,
    new.intent::text,
    array_to_string(new.languages, ' '),
    array_to_string(new.topics, ' '),
    new.entities::text,
    new.canonical_url
  )), '');
  return new;
end;
$$;
drop trigger items_refresh_search_document on public.items;
create trigger items_refresh_search_document
before insert or update of title, source_author, user_note, summary_original,
  summary_english, extracted_text, transcript, ocr_text, languages, topics,
  entities, source_domain, intent, canonical_url, search_document, ai_metadata
on public.items
for each row execute function public.refresh_item_search_document();


update public.items
set thumbnail_url = ai_metadata->>'preview_image_url',
    thumbnail_source = coalesce(thumbnail_source, 'legacy_public_metadata')
where thumbnail_url is null and ai_metadata->>'preview_image_url' ~ '^https?://';
update public.items set search_document = search_document;
commit;
