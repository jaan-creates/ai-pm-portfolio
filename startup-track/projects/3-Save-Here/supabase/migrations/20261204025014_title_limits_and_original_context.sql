begin;

create or replace function public.compact_saved_title(value text)
returns text language plpgsql immutable set search_path = '' as $$
declare result text;
begin
  if value is null then return null; end if;
  result := array_to_string((regexp_split_to_array(btrim(regexp_replace(value, '[[:space:]]+', ' ', 'g')), ' '))[1:29], ' ');
  if char_length(result) > 240 then
    result := left(result, 240);
    if position(' ' in result) > 0 then result := regexp_replace(result, '[[:space:]]+[^[:space:]]*$', ''); end if;
  end if;
  return result;
end;
$$;

update public.items
set ai_metadata = coalesce(ai_metadata, '{}'::jsonb) || jsonb_build_object('title_before_compaction', title) ||
      case when ai_metadata ? 'original_title' then '{}'::jsonb else jsonb_build_object('original_title', title) end,
    title = public.compact_saved_title(title)
where title is not null and (char_length(title) > 240 or cardinality(regexp_split_to_array(btrim(title), '[[:space:]]+')) > 29);

alter table public.items add constraint items_title_length
check (title is null or (char_length(title) <= 240 and cardinality(regexp_split_to_array(btrim(title), '[[:space:]]+')) <= 29));

create or replace function public.refresh_item_search_document()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.search_document := nullif(trim(concat_ws(E'\n',
    new.user_note, new.ai_metadata->>'preview_description',
    new.ai_metadata->>'original_title', new.ai_metadata->>'source_title', new.ai_metadata->>'title_before_compaction',
    new.ai_metadata->>'suggested_tags', new.title, new.source_author,
    new.source_domain, new.extracted_text, new.transcript, new.ocr_text,
    new.summary_original, new.summary_english, new.intent::text,
    array_to_string(new.languages, ' '), array_to_string(new.topics, ' '),
    new.entities::text, new.canonical_url
  )), '');
  return new;
end;
$$;
update public.items set search_document = search_document;
commit;
