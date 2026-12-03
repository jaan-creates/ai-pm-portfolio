begin;

-- Evaluate auth.uid() once for the statement rather than once for each row.
drop policy if exists items_owner_all on public.items;
create policy items_owner_all on public.items
  for all using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists captures_owner_select on public.captures;
create policy captures_owner_select on public.captures
  for select using (owner_id = (select auth.uid()));

drop policy if exists assets_owner_all on public.assets;
create policy assets_owner_all on public.assets
  for all using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists chunks_owner_select on public.item_chunks;
create policy chunks_owner_select on public.item_chunks
  for select using (owner_id = (select auth.uid()));

drop policy if exists events_owner_select on public.item_events;
create policy events_owner_select on public.item_events
  for select using (owner_id = (select auth.uid()));

drop policy if exists tokens_owner_select on public.device_tokens;
create policy tokens_owner_select on public.device_tokens
  for select using (owner_id = (select auth.uid()));

drop policy if exists jobs_owner_select on public.jobs;
create policy jobs_owner_select on public.jobs
  for select using (owner_id = (select auth.uid()));

drop policy if exists enrichments_owner_select on public.enrichment_runs;
create policy enrichments_owner_select on public.enrichment_runs
  for select using (owner_id = (select auth.uid()));

drop policy if exists search_events_owner_all on public.search_events;
create policy search_events_owner_all on public.search_events
  for all using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists owner_reads_own_storage_objects on storage.objects;
create policy owner_reads_own_storage_objects on storage.objects
  for select to authenticated
  using (
    bucket_id = 'private-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
