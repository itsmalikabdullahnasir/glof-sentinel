create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

create table public.lakes (
  id bigint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  region text not null,
  lake_type text not null check (
    lake_type in ('ice_dammed', 'proglacial', 'debris_dammed', 'landslide_dammed', 'other_glacial')
  ),
  is_control boolean not null default false,
  seed_point extensions.geometry(Point, 4326) not null,
  max_extent extensions.geometry(Polygon, 4326) not null,
  extent_source text not null,
  created_at timestamptz not null default now()
);
comment on column public.lakes.max_extent is 'Search area for the pipeline, not a measured lake outline.';

create table public.observations (
  id bigint generated always as identity primary key,
  lake_id bigint not null references public.lakes (id),
  acquired_at timestamptz not null,
  source text not null check (source in ('S2', 'S1')),
  scene_id text not null,
  method_version text not null,
  status text not null check (status in ('ok', 'cloudy', 'frozen', 'failed')),
  area_m2 double precision check (area_m2 >= 0),
  uncertainty_m2 double precision check (uncertainty_m2 >= 0),
  visible_pct real check (visible_pct between 0 and 100),
  confidence text check (confidence in ('high', 'medium', 'low')),
  outline_url text,
  quicklook_url text,
  created_at timestamptz not null default now(),
  unique (lake_id, scene_id, method_version),
  unique (id, lake_id),
  -- An area is published only with its uncertainty and confidence, and never for unusable scenes.
  constraint area_matches_status check (
    case when status = 'ok'
      then area_m2 is not null and uncertainty_m2 is not null and confidence is not null
      else area_m2 is null and uncertainty_m2 is null
    end
  )
);
create index observations_lake_time_idx on public.observations (lake_id, acquired_at desc);

create table public.villages (
  id bigint generated always as identity primary key,
  name text not null,
  geom extensions.geometry(Point, 4326) not null,
  osm_id bigint not null unique
);

create table public.lake_villages (
  lake_id bigint not null references public.lakes (id) on delete cascade,
  village_id bigint not null references public.villages (id) on delete cascade,
  distance_km real not null check (distance_km >= 0),
  primary key (lake_id, village_id)
);
create index lake_villages_village_idx on public.lake_villages (village_id);

create table public.flags (
  id bigint generated always as identity primary key,
  lake_id bigint not null references public.lakes (id),
  observation_id bigint not null,
  rule text not null check (rule in ('growth', 'shrinkage', 'new_water')),
  value double precision not null,
  status text not null default 'open' check (status in ('open', 'confirmed', 'dismissed')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (observation_id, rule),
  foreign key (observation_id, lake_id) references public.observations (id, lake_id)
);
create index flags_lake_idx on public.flags (lake_id);
create index flags_observation_lake_idx on public.flags (observation_id, lake_id);

create table public.pipeline_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'ok', 'failed')),
  counts jsonb not null default '{}',
  error text
);
