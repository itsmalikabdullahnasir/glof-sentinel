-- Look up the signed-in user once per query instead of once per row.
alter policy "Admins can read flags" on public.flags
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');
alter policy "Admins can review flags" on public.flags
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');
alter policy "Admins can read pipeline runs" on public.pipeline_runs
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');
