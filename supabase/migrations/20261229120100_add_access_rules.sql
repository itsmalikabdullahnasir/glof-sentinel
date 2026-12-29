-- Public data is read-only. Only the pipeline's secret key inserts rows.
-- Admins are users whose app_metadata.role is 'admin'; users cannot edit app_metadata themselves.

alter table public.lakes enable row level security;
alter table public.observations enable row level security;
alter table public.villages enable row level security;
alter table public.lake_villages enable row level security;
alter table public.flags enable row level security;
alter table public.pipeline_runs enable row level security;

revoke all on public.lakes, public.observations, public.villages, public.lake_villages,
  public.flags, public.pipeline_runs from anon, authenticated;

grant select on public.lakes, public.observations, public.villages, public.lake_villages
  to anon, authenticated;
grant select on public.flags, public.pipeline_runs to authenticated;
grant update (status) on public.flags to authenticated;
grant select, insert, update, delete on public.lakes, public.observations, public.villages,
  public.lake_villages, public.flags, public.pipeline_runs to service_role;

create policy "Anyone can read lakes" on public.lakes
  for select to anon, authenticated using (true);
create policy "Anyone can read observations" on public.observations
  for select to anon, authenticated using (true);
create policy "Anyone can read villages" on public.villages
  for select to anon, authenticated using (true);
create policy "Anyone can read lake villages" on public.lake_villages
  for select to anon, authenticated using (true);

create policy "Admins can read flags" on public.flags
  for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy "Admins can review flags" on public.flags
  for update to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy "Admins can read pipeline runs" on public.pipeline_runs
  for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Record who reviewed a flag on the server, so the browser cannot set it.
create function public.stamp_flag_review() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    new.reviewed_by := case when new.status = 'open' then null else auth.uid() end;
    new.reviewed_at := case when new.status = 'open' then null else now() end;
  end if;
  return new;
end;
$$;
revoke execute on function public.stamp_flag_review() from public, anon, authenticated;

create trigger stamp_flag_review before update on public.flags
  for each row execute function public.stamp_flag_review();
