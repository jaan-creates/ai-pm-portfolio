begin;

alter table public.items
  add column thumbnail_url text,
  add column thumbnail_source text,
  add column title_source text not null default 'source'
    check (title_source in ('source', 'ai', 'user'));

create or replace function public.refresh_item_search_document()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_document := nullif(trim(concat_ws(E'\n',
    new.user_note,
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
create trigger items_refresh_search_document
before insert or update of title, source_author, user_note, summary_original,
  summary_english, extracted_text, transcript, ocr_text, languages, topics,
  entities, source_domain, intent, canonical_url, search_document
on public.items
for each row execute function public.refresh_item_search_document();

-- Populate search documents for rows that existed before this trigger.
update public.items set search_document = search_document;

create table public.user_invites (
  email text primary key check (email = lower(email)),
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_user_id uuid unique
);
alter table public.user_invites enable row level security;
revoke all on public.user_invites from public, anon, authenticated;

create or replace function public.enforce_user_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite_email text;
begin
  if coalesce(new.raw_app_meta_data->>'provider', '') <> 'google' then
    raise exception 'Sign in with an invited Google account.' using errcode = '42501';
  end if;
  v_invite_email := lower(coalesce(new.email, ''));
  if v_invite_email = '' then
    raise exception 'An invited email address is required.' using errcode = '42501';
  end if;

  update public.user_invites
  set accepted_at = now(), accepted_user_id = new.id
  where email = v_invite_email
    and accepted_at is null;

  if not found then
    raise exception 'This Google account has not been invited.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_user_invite() from public, anon, authenticated;
create trigger enforce_invite_before_auth_user_insert
before insert on auth.users
for each row execute function public.enforce_user_invite();

create index items_owner_fts_idx on public.items using gin (
  to_tsvector('simple', coalesce(search_document, ''))
);

create or replace function public.search_items(
  p_owner_id uuid,
  p_query text default '',
  p_source text[] default null,
  p_status public.item_status[] default null,
  p_content_type public.content_type[] default null,
  p_intent public.item_intent[] default null,
  p_capture_quality public.capture_quality[] default null,
  p_language text[] default null,
  p_date_from timestamptz default null,
  p_date_to timestamptz default null,
  p_limit integer default 60
)
returns table (
  id uuid,
  input_type public.input_type,
  content_type public.content_type,
  intent public.item_intent,
  status public.item_status,
  capture_quality public.capture_quality,
  processing_status public.processing_status,
  original_url text,
  canonical_url text,
  source_domain text,
  source_author text,
  title text,
  title_source text,
  thumbnail_url text,
  thumbnail_source text,
  user_note text,
  summary_english text,
  saved_at timestamptz,
  score real
)
language sql
stable
security definer
set search_path = ''
as $$
  with query_terms as (
    select
      nullif(trim(coalesce(p_query, '')), '') as query_text,
      case when nullif(trim(coalesce(p_query, '')), '') is null then null
        else websearch_to_tsquery('simple', p_query) end as ts_query
  )
  select
    i.id, i.input_type, i.content_type, i.intent, i.status,
    i.capture_quality, i.processing_status, i.original_url,
    i.canonical_url, i.source_domain, i.source_author, i.title,
    i.title_source, i.thumbnail_url, i.thumbnail_source, i.user_note,
    i.summary_english, i.saved_at,
    case when q.query_text is null then 0::real else
      (ts_rank_cd(to_tsvector('simple', coalesce(i.search_document, '')), q.ts_query)
       + greatest(0, extensions.similarity(coalesce(i.search_document, ''), q.query_text)) * 0.25)::real
    end as score
  from public.items i
  cross join query_terms q
  where i.owner_id = p_owner_id
    and i.deleted_at is null
    and (p_status is null or i.status = any(p_status))
    and (p_source is null or i.source_domain = any(p_source))
    and (p_content_type is null or i.content_type = any(p_content_type))
    and (p_intent is null or i.intent = any(p_intent))
    and (p_capture_quality is null or i.capture_quality = any(p_capture_quality))
    and (p_language is null or i.languages && p_language)
    and (p_date_from is null or i.saved_at >= p_date_from)
    and (p_date_to is null or i.saved_at < p_date_to)
    and (
      q.query_text is null
      or to_tsvector('simple', coalesce(i.search_document, '')) @@ q.ts_query
      or extensions.similarity(coalesce(i.search_document, ''), q.query_text) >= 0.08
    )
  order by score desc, i.saved_at desc
  limit greatest(1, least(coalesce(p_limit, 60), 100));
$$;
revoke all on function public.search_items(
  uuid, text, text[], public.item_status[], public.content_type[],
  public.item_intent[], public.capture_quality[], text[], timestamptz,
  timestamptz, integer
) from public, anon, authenticated;
grant execute on function public.search_items(
  uuid, text, text[], public.item_status[], public.content_type[],
  public.item_intent[], public.capture_quality[], text[], timestamptz,
  timestamptz, integer
) to service_role;

create or replace function public.claim_enrichment_jobs(p_limit integer default 10)
returns setof public.jobs
language sql
security definer
set search_path = ''
as $$
  update public.jobs j
  set status = 'running', attempt_count = attempt_count + 1, locked_at = now()
  where j.id in (
    select id from public.jobs
    where status in ('queued', 'retry') and not_before <= now()
      and job_type = 'extract'
    order by created_at
    limit greatest(1, least(coalesce(p_limit, 10), 50))
    for update skip locked
  )
  returning j.*;
$$;
revoke all on function public.claim_enrichment_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_enrichment_jobs(integer) to service_role;

commit;
