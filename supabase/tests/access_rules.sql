-- Runs in one transaction and rolls back. Any failed check stops the script.
begin;

create function pg_temp.must_fail(cmd text, label text) returns void language plpgsql as $$
begin
  begin
    execute cmd;
  exception when insufficient_privilege or check_violation or unique_violation
    or foreign_key_violation then
    raise notice 'ok: %', label;
    return;
  end;
  raise exception 'NOT BLOCKED: %', label;
end $$;
create function pg_temp.must_equal(actual bigint, expected bigint, label text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAILED: % (got %, expected %)', label, actual, expected;
  end if;
  raise notice 'ok: %', label;
end $$;

-- The pipeline can write.
set local role service_role;
insert into public.observations
  (lake_id, acquired_at, source, scene_id, method_version, status, area_m2, uncertainty_m2, confidence)
  select id, now(), 'S2', 'TEST', 'test', 'ok', 100, 10, 'high' from public.lakes where slug = 'shisper';
insert into public.flags (lake_id, observation_id, rule, value)
  select lake_id, id, 'growth', 30 from public.observations where scene_id = 'TEST';
insert into public.pipeline_runs default values;

-- Bad data is rejected.
select pg_temp.must_fail($q$insert into public.observations
  (lake_id, acquired_at, source, scene_id, method_version, status, area_m2, uncertainty_m2, confidence)
  select lake_id, now(), 'S2', 'TEST', 'test', 'ok', 1, 1, 'low' from public.observations
  where scene_id = 'TEST'$q$, 'duplicate observation');
select pg_temp.must_fail($q$insert into public.observations
  (lake_id, acquired_at, source, scene_id, method_version, status, area_m2)
  select id, now(), 'S2', 'T2', 'test', 'frozen', 5 from public.lakes limit 1$q$,
  'area on a frozen lake');
select pg_temp.must_fail($q$insert into public.observations
  (lake_id, acquired_at, source, scene_id, method_version, status, area_m2)
  select id, now(), 'S2', 'T3', 'test', 'ok', 5 from public.lakes limit 1$q$,
  'area without uncertainty');
select pg_temp.must_fail($q$insert into public.flags (lake_id, observation_id, rule, value)
  select l.id, o.id, 'shrinkage', 1 from public.lakes l, public.observations o
  where l.slug = 'passu' and o.scene_id = 'TEST'$q$, 'flag on the wrong lake');

-- The public can read lakes and observations, and nothing else.
set local role anon;
select pg_temp.must_equal((select count(*) from public.lakes), 20, 'public reads 20 lakes');
select pg_temp.must_equal((select count(*) from public.observations where scene_id = 'TEST'), 1,
  'public reads observations');
select pg_temp.must_fail('select * from public.flags', 'public reading flags');
select pg_temp.must_fail('select * from public.pipeline_runs', 'public reading runs');
select pg_temp.must_fail('update public.lakes set name = $$x$$', 'public editing lakes');
select pg_temp.must_fail('delete from public.observations', 'public deleting observations');
select pg_temp.must_fail('truncate public.lakes cascade', 'public truncating lakes');
select pg_temp.must_fail('insert into public.villages (name, geom, osm_id) values
  ($$x$$, extensions.st_setsrid(extensions.st_makepoint(74, 36), 4326), 1)', 'public adding villages');

-- A signed-in user who is not an admin sees no flags, even if they edit their own user_metadata.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"00000000-0000-0000-0000-000000000001","user_metadata":{"role":"admin"}}';
select pg_temp.must_equal((select count(*) from public.flags), 0, 'non-admin sees no flags');
select pg_temp.must_equal((select count(*) from public.pipeline_runs), 0, 'non-admin sees no runs');
with u as (update public.flags set status = 'dismissed' returning 1)
  select pg_temp.must_equal((select count(*) from u), 0, 'non-admin cannot review flags');
select pg_temp.must_fail('insert into public.lakes (slug) values ($$x$$)', 'user adding lakes');

-- An admin can review a flag, but only its status, and the reviewer is stamped by the server.
set local request.jwt.claims =
  '{"sub":"00000000-0000-0000-0000-000000000002","app_metadata":{"role":"admin"}}';
select pg_temp.must_equal((select count(*) from public.flags f
  join public.observations o on o.id = f.observation_id where o.scene_id = 'TEST'), 1,
  'admin sees the flag');
update public.flags set status = 'confirmed'
  where observation_id in (select id from public.observations where scene_id = 'TEST');
select pg_temp.must_equal((select count(*) from public.flags
  where reviewed_by = '00000000-0000-0000-0000-000000000002' and reviewed_at is not null), 1,
  'reviewer recorded');
select pg_temp.must_fail('update public.flags set value = 0', 'admin changing flag value');
select pg_temp.must_fail('update public.flags set reviewed_by = null', 'admin forging reviewer');
select pg_temp.must_fail('delete from public.flags', 'admin deleting flags');

rollback;
